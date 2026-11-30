import { fc, test } from "@fast-check/vitest";
import { describe, expect, it } from "vitest";
import {
  ALLOW_OUTPUT,
  DENY_OUTPUT,
  isPermissionInfo,
  isStatusTrigger,
  permissionText,
  validateDecisionAnswer,
  validateDiscovery,
  validatePermissionRequest,
  validateStatusEvent,
} from "./protocol.ts";

const REQUEST_ID = "0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e";
const MATCH_KEY = "a".repeat(64);

const PERMISSION_REQUEST = {
  version: 1,
  requestId: REQUEST_ID,
  sessionId: "sess_fixture",
  cwd: "/workspace",
  toolName: "execute_bash",
  toolInput: { command: "cat hello.txt", run_in_background: false },
  permission: { capability: "shell", resource: "cat hello.txt", command: "cat hello.txt" },
  matchKey: MATCH_KEY,
  expiresAt: 1_796_100_000_000,
};

const STATUS_EVENT = {
  version: 1,
  sessionId: "sess_fixture",
  trigger: "PostToolUse",
  toolName: "execute_bash",
  matchKey: MATCH_KEY,
  exitCode: -1,
};

const DISCOVERY = { version: 1, port: 51_234, token: "A".repeat(43), pid: 4321 };

const VALIDATORS = [
  validatePermissionRequest,
  validateStatusEvent,
  validateDecisionAnswer,
  validateDiscovery,
];

describe("decision outputs", () => {
  it("match the verified Kiro decision JSON", () => {
    expect(JSON.parse(ALLOW_OUTPUT)).toStrictEqual({
      hookSpecificOutput: { decision: { behavior: "allow" } },
    });
    expect(JSON.parse(DENY_OUTPUT)).toStrictEqual({
      hookSpecificOutput: { decision: { behavior: "deny" } },
    });
  });
});

describe("validatePermissionRequest", () => {
  it("accepts a valid request and keeps it unchanged", () => {
    expect(validatePermissionRequest(PERMISSION_REQUEST)).toStrictEqual({
      ok: true,
      value: PERMISSION_REQUEST,
    });
  });

  it.each([
    ["version", 2],
    ["requestId", "not-a-uuid"],
    ["sessionId", ""],
    ["toolName", 7],
    ["toolInput", []],
    ["permission", { capability: "shell" }],
    ["matchKey", "A".repeat(64)],
    ["expiresAt", 0],
  ])("rejects a bad %s", (field, value) => {
    expect(validatePermissionRequest({ ...PERMISSION_REQUEST, [field]: value })).toStrictEqual({
      ok: false,
      error: `invalid field: ${field}`,
    });
  });
});

describe("validateStatusEvent", () => {
  it("accepts a full and a minimal status event", () => {
    expect(validateStatusEvent(STATUS_EVENT).ok).toBe(true);
    expect(validateStatusEvent({ version: 1, sessionId: "s", trigger: "Stop" }).ok).toBe(true);
  });

  it("rejects PermissionRequest as a status trigger and a fractional exit code", () => {
    expect(validateStatusEvent({ ...STATUS_EVENT, trigger: "PermissionRequest" }).ok).toBe(false);
    expect(validateStatusEvent({ ...STATUS_EVENT, exitCode: 1.5 }).ok).toBe(false);
  });
});

describe("validateDecisionAnswer and validateDiscovery", () => {
  it("accept only allow or deny with a UUID request id", () => {
    expect(validateDecisionAnswer({ requestId: REQUEST_ID, decision: "allow" }).ok).toBe(true);
    expect(validateDecisionAnswer({ requestId: REQUEST_ID, decision: "deny" }).ok).toBe(true);
    expect(validateDecisionAnswer({ requestId: REQUEST_ID, decision: "Allow" }).ok).toBe(false);
    expect(validateDecisionAnswer({ requestId: "x", decision: "allow" }).ok).toBe(false);
  });

  it("checks the port range and the token shape", () => {
    expect(validateDiscovery(DISCOVERY).ok).toBe(true);
    expect(validateDiscovery({ ...DISCOVERY, port: 65_536 }).ok).toBe(false);
    expect(validateDiscovery({ ...DISCOVERY, token: "short" }).ok).toBe(false);
  });
});

describe("permissions", () => {
  it("need a capability and a command or resource text", () => {
    expect(isPermissionInfo({ capability: "shell", command: "ls" })).toBe(true);
    expect(isPermissionInfo({ capability: "fs_read", resource: "a.txt" })).toBe(true);
    expect(isPermissionInfo({ capability: "shell" })).toBe(false);
    expect(isPermissionInfo({ capability: "", command: "ls" })).toBe(false);
    expect(isPermissionInfo({ capability: "shell", command: 1 })).toBe(false);
    expect(isPermissionInfo({ capability: "shell", command: "" })).toBe(false);
    expect(isPermissionInfo({ capability: "shell", command: " \n", resource: "\t" })).toBe(false);
  });

  it("show a non-blank command, else the resource", () => {
    expect(permissionText({ capability: "shell", command: "ls -la", resource: "x" })).toBe(
      "ls -la",
    );
    expect(permissionText({ capability: "fs_read", resource: "a.txt" })).toBe("a.txt");
    expect(permissionText({ capability: "shell", command: " ", resource: "ls" })).toBe("ls");
  });

  it("never treat PermissionRequest as a status trigger", () => {
    expect(isStatusTrigger("PermissionRequest")).toBe(false);
    expect(isStatusTrigger("PostToolUse")).toBe(true);
  });
});

describe("validators on arbitrary input", () => {
  test.prop([fc.anything()])("never throw and return a result", (value) => {
    for (const validate of VALIDATORS) {
      expect(typeof validate(value).ok).toBe("boolean");
    }
  });

  it("survive a throwing getter", () => {
    const hostile = Object.defineProperty({}, "version", {
      enumerable: true,
      get: () => {
        throw new Error("boom");
      },
    });
    expect(validateDiscovery(hostile)).toStrictEqual({ ok: false, error: "unreadable value" });
  });
});
