import { describe, expect, it } from "vitest";
import { parseExitCode } from "./exit-code.ts";
import { loadFixture } from "./test-helpers/fixtures.ts";

describe("parseExitCode", () => {
  it("reads the exit code from the captured execute_bash PostToolUse fixture", () => {
    const response = loadFixture("post-tool-use-execute-bash.json").event["tool_response"];
    expect(typeof response === "string" && parseExitCode(response)).toBe(0);
  });

  it.each([
    ["Output:\nhello\n\nExit Code: 0", 0],
    ["Output:\n\nCommand timed out after 120000ms\n\nExit Code: -1", -1],
    ["Output:\nExit Code: 3 was printed\n\nExit Code: 1", 1],
    ["Output:\n\n\nExit Code: 127", 127],
    ["Wrote /workspace/hello.txt", null],
    ["Exit Code: ", null],
    ["Exit Code: 99999999999999999999", null],
  ])("reads %j as %s", (response, expected) => {
    expect(parseExitCode(response)).toBe(expected);
  });
});
