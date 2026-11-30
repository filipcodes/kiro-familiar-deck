import { describe, expect, it } from "vitest";
import { decideGuard } from "./guard.ts";

function decide(toolName: string, toolInput: unknown): ReturnType<typeof decideGuard> {
  return decideGuard({ toolName, toolInput, gitignoreIgnoresKiro: () => false });
}

describe("decideGuard", () => {
  it.each(["/repo/.env", "/repo/.env.local", "/repo/certs/key.pem", "C:\\keys\\id.key"])(
    "denies writing %s",
    async (path) => {
      expect((await decide("fs_write", { path, text: "x" })).allow).toBe(false);
    },
  );

  it("allows a normal file and a call without a path", async () => {
    expect(await decide("fs_write", { path: "/repo/src/index.ts", text: "x" })).toEqual({
      allow: true,
    });
    expect(await decide("fs_write", { text: "x" })).toEqual({ allow: true });
  });

  it("denies a .gitignore edit by a tool other than fs_write", async () => {
    const input = { path: "/repo/.gitignore", oldStr: "a", newStr: "b" };
    expect((await decide("str_replace", input)).allow).toBe(false);
  });

  it("denies an fs_write .gitignore whose body hides .kiro", async () => {
    const decision = await decideGuard({
      toolName: "fs_write",
      toolInput: { path: "/repo/.gitignore", text: ".kiro/\n" },
      gitignoreIgnoresKiro: () => true,
    });
    expect(decision.allow).toBe(false);
  });
});
