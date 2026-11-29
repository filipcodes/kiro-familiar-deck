/** The sentence pair that the Engineering_Section excludes and `decisions.md` must no longer hold. */
export const SENTENCE_PAIR =
  "These may later move into a separate steering file. Do not create that file unless asked.";

export const ADDED_RULES_HEADING = "## Added rules";

const HEADING_LINE = /^#{1,2}\s/u;
const BULLET_LINE = /^\s*-\s/u;
const FRONT_MATTER_ENTRY = /^([\w-]+):(.*)$/u;
const FILE_LINK = /#\[\[file:([^\]\n]+)\]\]/gu;
const SPIKE_REFERENCE = /kiroween[/\\]+spike/iu;
const COMMAND_SEPARATOR = /&&|\|\||[;|\n]/u;
const VITEST_COMMAND = /(?:^|[\s"'`(])vitest(?=$|[\s"'`)])/u;
const RUN_FLAG = /(?:^|\s)--run(?=$|[\s"'`)])/u;

function lines(text: string): string[] {
  return text.split(/\r?\n/u);
}

/** Lines under the `## <title>` heading up to the next `#` or `##` heading; `null` without that heading. */
export function sectionLines(markdown: string, title: string): string[] | null {
  const all = lines(markdown);
  const start = all.indexOf(`## ${title}`);
  if (start === -1) {
    return null;
  }
  const rest = all.slice(start + 1);
  const end = rest.findIndex((line) => HEADING_LINE.test(line));
  return end === -1 ? rest : rest.slice(0, end);
}

export interface EngineeringSection {
  /** Heading and every non-blank line of the section except the sentence pair. */
  lines: string[];
  /** The rule bullets, word for word, in order. */
  bullets: string[];
}

/** The Engineering_Section of a `decisions.md` text, without the sentence pair; `null` if absent. */
export function engineeringSection(decisionsMd: string): EngineeringSection | null {
  const body = sectionLines(decisionsMd, "Engineering rules");
  if (body === null) {
    return null;
  }
  const kept = body.filter((line) => line.trim() !== "" && line.trim() !== SENTENCE_PAIR);
  return {
    lines: ["## Engineering rules", ...kept],
    bullets: kept.filter((line) => BULLET_LINE.test(line)),
  };
}

/** Rule bullets of a steering file in order, skipping bullets under `## Added rules`. */
export function bulletsOutsideAddedRules(markdown: string): string[] {
  const bullets: string[] = [];
  let inAddedRules = false;
  for (const line of lines(markdown)) {
    if (HEADING_LINE.test(line)) {
      inAddedRules = line.trimEnd() === ADDED_RULES_HEADING;
    } else if (!inAddedRules && BULLET_LINE.test(line)) {
      bullets.push(line);
    }
  }
  return bullets;
}

/** Baseline bullets with each Approved_Amendment replaced by its approved text. */
export function applyAmendments(
  bullets: readonly string[],
  amendments: ReadonlyMap<string, string>,
): string[] {
  return bullets.map((bullet) => amendments.get(bullet) ?? bullet);
}

export interface EngineeringFileBullets {
  name: string;
  bullets: readonly string[];
}

export interface CompareOptions {
  /** Engineering_Section bullets after the Approved_Amendments. */
  expected: readonly string[];
  files: readonly EngineeringFileBullets[];
}

function fileProblems(
  file: EngineeringFileBullets,
  context: { index: ReadonlyMap<string, number>; counts: Map<string, number> },
): string[] {
  const problems: string[] = [];
  let last = -1;
  for (const bullet of file.bullets) {
    const position = context.index.get(bullet);
    if (position === undefined) {
      problems.push(
        `${file.name}: not a baseline bullet and not under ${ADDED_RULES_HEADING}: ${bullet}`,
      );
      continue;
    }
    context.counts.set(bullet, (context.counts.get(bullet) ?? 0) + 1);
    if (position < last) {
      problems.push(`${file.name}: out of baseline order: ${bullet}`);
    }
    last = Math.max(last, position);
  }
  return problems;
}

/** Differing lines between the expected bullets and the Engineering_File bullets; empty when they match. */
export function compareEngineeringBullets(options: CompareOptions): string[] {
  const index = new Map(options.expected.map((bullet, position) => [bullet, position]));
  const counts = new Map<string, number>();
  const problems = options.files.flatMap((file) => fileProblems(file, { index, counts }));
  for (const bullet of options.expected) {
    const count = counts.get(bullet) ?? 0;
    if (count === 0) {
      problems.push(`missing from the Engineering_Files: ${bullet}`);
    } else if (count > 1) {
      problems.push(`appears ${String(count)} times in the Engineering_Files: ${bullet}`);
    }
  }
  return problems;
}

function unquote(value: string): string {
  const quoted = /^(["'])(.*)\1$/u.exec(value);
  return quoted?.[2] ?? value;
}

/** `key: value` pairs of a leading `---` front matter block, values unquoted; empty when absent. */
export function frontMatter(markdown: string): Map<string, string> {
  const all = lines(markdown);
  const entries = new Map<string, string>();
  if (all[0] !== "---") {
    return entries;
  }
  for (const line of all.slice(1)) {
    if (line.trimEnd() === "---") {
      return entries;
    }
    const match = FRONT_MATTER_ENTRY.exec(line);
    if (match?.[1] !== undefined) {
      entries.set(match[1], unquote((match[2] ?? "").trim()));
    }
  }
  return new Map();
}

/** Targets of every `#[[file:<target>]]` link in a text, in order. */
export function fileLinkTargets(text: string): string[] {
  return [...text.matchAll(FILE_LINK)].map((match) => (match[1] ?? "").trim());
}

/** True when a text names the Spike_Directory, with either path separator and in any case. */
export function referencesSpikeDirectory(text: string): boolean {
  return SPIKE_REFERENCE.test(text);
}

/** Each command in a script, workflow or hook text that runs Vitest without `--run`. */
export function vitestWithoutRun(text: string): string[] {
  return text
    .split(COMMAND_SEPARATOR)
    .map((command) => command.trim())
    .filter((command) => VITEST_COMMAND.test(command) && !RUN_FLAG.test(command));
}

/** The `scripts` values of a `package.json` text; empty when it has none or does not parse. */
export function packageScripts(packageJson: string): string[] {
  try {
    const parsed: unknown = JSON.parse(packageJson);
    if (typeof parsed !== "object" || parsed === null || !("scripts" in parsed)) {
      return [];
    }
    const scripts: unknown = parsed.scripts;
    if (typeof scripts !== "object" || scripts === null) {
      return [];
    }
    return Object.values(scripts).filter((value): value is string => typeof value === "string");
  } catch {
    return [];
  }
}
