// `node tools/kiro/check-boundary.ts [root] [--repo-name <name>]`: exit 1 on violations, 0 clean, 2 bad usage.
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { checkBoundary, formatViolation, REPO_NAME } from "./lib/boundary.ts";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

interface CliArgs {
  readonly root: string;
  readonly repoName: string;
}

type ParsedCli = { readonly args: CliArgs } | { readonly error: string };

/** Parsed arguments, or a usage error message. */
function parseCli(argv: readonly string[]): ParsedCli {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: { "repo-name": { type: "string" } },
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  const { positionals, values } = parsed;
  if (positionals.length > 1) {
    return { error: "expected at most one root directory" };
  }
  const repoName = values["repo-name"] ?? REPO_NAME;
  if (repoName === "") {
    return { error: "--repo-name must not be empty" };
  }
  return { args: { root: path.resolve(positionals[0] ?? repoRoot), repoName } };
}

function main(): number {
  const parsed = parseCli(process.argv.slice(2));
  if ("error" in parsed) {
    process.stderr.write(`check-boundary: ${parsed.error}\n`);
    return 2;
  }
  const { root, repoName } = parsed.args;
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    process.stderr.write(`check-boundary: not a directory: ${root}\n`);
    return 2;
  }
  const violations = checkBoundary(root, { repoName });
  if (violations.length === 0) {
    return 0;
  }
  process.stdout.write(`${violations.map((v) => formatViolation(v)).join("\n")}\n`);
  return 1;
}

process.exitCode = main();
