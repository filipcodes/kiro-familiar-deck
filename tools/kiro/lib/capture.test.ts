import { mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  captureFileName,
  captureRecord,
  isInsideRepo,
  parseTrigger,
  serializeRecord,
  UNKNOWN_TRIGGER,
} from "./capture.ts";

interface Tree {
  base: string;
  repo: string;
}

let tree: Tree;

beforeAll(async () => {
  const base = await realpath(await mkdtemp(path.join(tmpdir(), "kfd-capture-")));
  const repo = path.join(base, "repo");
  await mkdir(path.join(repo, "sub"), { recursive: true });
  await mkdir(path.join(base, "demo"));
  await mkdir(path.join(base, "repo2"));
  await symlink(path.join(repo, "sub"), path.join(base, "link-in"));
  await symlink(path.join(base, "demo"), path.join(repo, "link-out"));
  tree = { base, repo };
});

afterAll(async () => {
  await rm(tree.base, { recursive: true, force: true });
});

describe("isInsideRepo", () => {
  it("is true for the repo root, a subdirectory and a missing path below it", () => {
    expect(isInsideRepo(tree.repo, tree.repo)).toBe(true);
    expect(isInsideRepo(path.join(tree.repo, "sub"), tree.repo)).toBe(true);
    expect(isInsideRepo(path.join(tree.repo, "sub", "gone", ".capture"), tree.repo)).toBe(true);
  });

  it("resolves `..` and symlinks to real paths", () => {
    expect(isInsideRepo(path.join(tree.base, "demo", "..", "repo"), tree.repo)).toBe(true);
    expect(isInsideRepo(path.join(tree.base, "link-in"), tree.repo)).toBe(true);
    expect(isInsideRepo(path.join(tree.repo, "link-out"), tree.repo)).toBe(false);
    expect(isInsideRepo(path.join(tree.repo, "..", "demo"), tree.repo)).toBe(false);
  });

  it("is false for a sibling whose name starts with the repo name and for a parent", () => {
    expect(isInsideRepo(path.join(tree.base, "repo2"), tree.repo)).toBe(false);
    expect(isInsideRepo(tree.base, tree.repo)).toBe(false);
  });

  it("fails closed on empty, relative and NUL paths", () => {
    expect(isInsideRepo("", tree.repo)).toBe(true);
    expect(isInsideRepo("demo", tree.repo)).toBe(true);
    expect(isInsideRepo(`${tree.base}/demo\0`, tree.repo)).toBe(true);
  });
});

describe("captureRecord", () => {
  const now = new Date("2026-11-29T12:34:56.789Z");

  it("keeps the exact bytes, also invalid UTF-8, through base64", () => {
    const bytes = Uint8Array.from([0x7b, 0xff, 0x00, 0xc3, 0x28, 0x0a]);
    const record = captureRecord({ trigger: "PostFileSave", bytes, now });
    expect(record).toEqual({
      trigger: "PostFileSave",
      ts: "2026-11-29T12:34:56.789Z",
      stdin_base64: Buffer.from(bytes).toString("base64"),
      truncated: false,
    });
    const parsed = JSON.parse(serializeRecord(record)) as { stdin_base64: string };
    expect(Buffer.from(parsed.stdin_base64, "base64").equals(Buffer.from(bytes))).toBe(true);
  });

  it("marks a truncated read with its cut", () => {
    const record = captureRecord({
      trigger: "Stop",
      bytes: new Uint8Array(),
      now,
      cut: "byte cap",
    });
    expect(record).toMatchObject({ truncated: true, cut: "byte cap", stdin_base64: "" });
  });
});

describe("parseTrigger and captureFileName", () => {
  it("accepts trigger names and labels missing or unsafe ones as unknown", () => {
    expect(parseTrigger("PreToolUse")).toEqual({ trigger: "PreToolUse", problem: null });
    expect(parseTrigger(undefined)).toMatchObject({ trigger: UNKNOWN_TRIGGER });
    expect(parseTrigger("../x")).toMatchObject({ trigger: UNKNOWN_TRIGGER });
    expect(parseTrigger("../x").problem).toContain('"../x"');
  });

  it("builds a file name without colons or path separators", () => {
    const now = new Date("2026-11-29T12:34:56.789Z");
    const record = captureRecord({ trigger: "../evil", bytes: new Uint8Array(), now });
    expect(captureFileName(record, "ab/12")).toBe("2026-11-29T12-34-56.789Z-unknown-ab12.json");
    const good = captureRecord({ trigger: "PostToolUse", bytes: new Uint8Array(), now });
    expect(captureFileName(good, "0f")).toBe("2026-11-29T12-34-56.789Z-PostToolUse-0f.json");
  });
});
