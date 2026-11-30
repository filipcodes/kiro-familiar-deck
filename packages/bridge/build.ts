import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const PACKAGE_DIR = fileURLToPath(new URL(".", import.meta.url));
const BIN_DIR = new URL("src/bin/", import.meta.url);

function binEntryPoints(): string[] {
  if (!existsSync(BIN_DIR)) return [];
  return readdirSync(BIN_DIR)
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .map((name) => `src/bin/${name}`);
}

const entryPoints = binEntryPoints();

if (entryPoints.length === 0) {
  console.log("No entry points in src/bin yet; nothing to build.");
} else {
  await build({
    absWorkingDir: PACKAGE_DIR,
    entryPoints,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    outdir: "dist",
    entryNames: "familiar-deck-[name]",
    outExtension: { ".js": ".mjs" },
    legalComments: "none",
    logLevel: "info",
  });
}
