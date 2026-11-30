/** The guard's verdict on one write tool call. */
export type GuardDecision = { allow: true } | { allow: false; reason: string };

export interface GuardInput {
  readonly toolName: string;
  /** The tool's complete argument object, untrusted. */
  readonly toolInput: unknown;
  /** True when the given `.gitignore` body would hide `.kiro/`. */
  readonly gitignoreIgnoresKiro: (body: string) => boolean | Promise<boolean>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function inputField(input: unknown, name: string): unknown {
  return isRecord(input) && Object.hasOwn(input, name) ? input[name] : undefined;
}

/** The last path segment, split at `/` and `\`, lower-cased. */
function baseName(target: string): string {
  return (target.split(/[\\/]/u).at(-1) ?? "").toLowerCase();
}

function isSecretFile(name: string): boolean {
  return name.startsWith(".env") || name.endsWith(".pem") || name.endsWith(".key");
}

async function decideGitignore(input: GuardInput): Promise<GuardDecision> {
  const text = inputField(input.toolInput, "text");
  if (input.toolName !== "fs_write" || typeof text !== "string") {
    const reason = `${input.toolName} edits .gitignore and its result cannot be checked; use fs_write with the full text`;
    return { allow: false, reason };
  }
  if (await input.gitignoreIgnoresKiro(text)) {
    return { allow: false, reason: "the new .gitignore would hide .kiro/ from git" };
  }
  return { allow: true };
}

/** Denies writes to secret files and `.gitignore` changes that hide `.kiro/`; allows the rest. */
export async function decideGuard(input: GuardInput): Promise<GuardDecision> {
  const target = inputField(input.toolInput, "path");
  if (typeof target !== "string") {
    return { allow: true };
  }
  const name = baseName(target);
  if (isSecretFile(name)) {
    return { allow: false, reason: `writing secret file ${name} is blocked` };
  }
  if (name === ".gitignore") {
    return decideGitignore(input);
  }
  return { allow: true };
}
