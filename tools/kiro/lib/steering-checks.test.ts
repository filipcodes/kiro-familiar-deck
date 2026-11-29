import { describe, expect, it } from "vitest";
import {
  applyAmendments,
  bulletsOutsideAddedRules,
  compareEngineeringBullets,
  engineeringSection,
  fileLinkTargets,
  frontMatter,
  packageScripts,
  referencesSpikeDirectory,
  SENTENCE_PAIR,
  vitestWithoutRun,
} from "./steering-checks.ts";

// Built from parts so this file holds no literal link or Spike_Directory path for the repo scans.
const LINK_OPEN = ["#", "[[file:"].join("");
const SPIKE_PATH = ["", "kiroween", "spike", "run1"].join("/");

const DECISIONS = [
  "# Project decisions",
  "",
  "## Engineering rules",
  "",
  SENTENCE_PAIR,
  "",
  "- Rule A.",
  "- Rule B.",
  "",
  "## Later",
  "",
  "- Not a rule.",
].join("\n");

describe("engineeringSection", () => {
  it("returns the section bullets and lines without the sentence pair", () => {
    expect(engineeringSection(DECISIONS)).toEqual({
      lines: ["## Engineering rules", "- Rule A.", "- Rule B."],
      bullets: ["- Rule A.", "- Rule B."],
    });
  });

  it("returns null when the section is missing", () => {
    expect(engineeringSection("# Project decisions\n")).toBeNull();
  });
});

describe("bulletsOutsideAddedRules", () => {
  it("skips bullets under ## Added rules, including its ### subsections", () => {
    const markdown =
      "# T\n\n- One.\n\n## Added rules\n\n- Extra.\n\n### Sub\n\n- Extra 2.\n\n## Next\n\n- Two.\n";
    expect(bulletsOutsideAddedRules(markdown)).toEqual(["- One.", "- Two."]);
  });
});

describe("compareEngineeringBullets", () => {
  const expected = applyAmendments(["- A.", "- B.", "- C."], new Map([["- B.", "- B approved."]]));

  it("accepts each bullet once, in order, split across files", () => {
    const files = [
      { name: "x.md", bullets: ["- A.", "- C."] },
      { name: "y.md", bullets: ["- B approved."] },
    ];
    expect(compareEngineeringBullets({ expected, files })).toEqual([]);
  });

  it("reports missing, duplicate, reordered and unknown bullets", () => {
    const files = [
      { name: "x.md", bullets: ["- C.", "- A.", "- B."] },
      { name: "y.md", bullets: ["- C."] },
    ];
    expect(compareEngineeringBullets({ expected, files })).toEqual([
      "x.md: out of baseline order: - A.",
      "x.md: not a baseline bullet and not under ## Added rules: - B.",
      "missing from the Engineering_Files: - B approved.",
      "appears 2 times in the Engineering_Files: - C.",
    ]);
  });
});

describe("frontMatter", () => {
  it("reads unquoted values from a closed block", () => {
    const markdown =
      '---\ninclusion: fileMatch\nfileMatchPattern: "packages/website/**"\n---\n# T\n';
    expect(Object.fromEntries(frontMatter(markdown))).toEqual({
      inclusion: "fileMatch",
      fileMatchPattern: "packages/website/**",
    });
  });

  it("is empty without a block or with an unclosed one", () => {
    expect(frontMatter("# T\ninclusion: always\n").size).toBe(0);
    expect(frontMatter("---\ninclusion: always\n").size).toBe(0);
  });
});

describe("repository scan helpers", () => {
  it("extracts file link targets", () => {
    const text = `see ${LINK_OPEN}docs/a.md]] and ${LINK_OPEN} b/c.md ]]`;
    expect(fileLinkTargets(text)).toEqual(["docs/a.md", "b/c.md"]);
  });

  it("detects Spike_Directory references with either separator and any case", () => {
    expect(referencesSpikeDirectory(`read ${SPIKE_PATH}/x.log`)).toBe(true);
    expect(referencesSpikeDirectory(SPIKE_PATH.replaceAll("/", "\\").toUpperCase())).toBe(true);
    expect(referencesSpikeDirectory("kiroween rules and a spike test")).toBe(false);
  });

  it("flags Vitest commands without --run", () => {
    expect(vitestWithoutRun("vitest --run && pnpm exec vitest --watch; npx vitest")).toEqual([
      "pnpm exec vitest --watch",
      "npx vitest",
    ]);
    expect(vitestWithoutRun('"test": "vitest --run --coverage"')).toEqual([]);
    expect(vitestWithoutRun("import { it } from '@fast-check/vitest'; vitest.config.ts")).toEqual(
      [],
    );
  });

  it("reads package.json script values", () => {
    expect(packageScripts('{"scripts":{"test":"vitest --run","n":1}}')).toEqual(["vitest --run"]);
    expect(packageScripts("not json")).toEqual([]);
    expect(packageScripts('{"name":"x"}')).toEqual([]);
  });
});
