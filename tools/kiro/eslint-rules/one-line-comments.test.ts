import { RuleTester } from "eslint";
import { describe, it } from "vitest";
import { oneLineComments } from "./one-line-comments.ts";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: "latest", sourceType: "module" },
});

const block = { messageId: "multiLineBlock" } as const;
const consecutive = { messageId: "consecutiveLineComments" } as const;

ruleTester.run("one-line-comments", oneLineComments, {
  valid: [
    { name: "one-line line comment", code: "// Explains the next line.\nconst a = 1;" },
    { name: "one-line JSDoc block", code: "/** Adds one. */\nfunction inc(n) { return n + 1; }" },
    { name: "one-line block inside code", code: "call(/* inline */ 1);" },
    {
      name: "trailing comments on adjacent code lines",
      code: "const a = 1; // first\nconst b = 2; // second",
    },
    {
      name: "trailing comments on adjacent object properties",
      code: "const o = {\n  a: 1, // first\n  b: 2, // second\n};",
    },
    {
      name: "line comments separated by a blank line",
      code: "// first\n\n// second\nconst a = 1;",
    },
    {
      name: "line comments separated by code",
      code: "// first\nconst a = 1;\n// second\nconst b = 2;",
    },
    {
      name: "trailing comment followed by a comment-only line",
      code: "const a = 1; // trailing\n// own line\nconst b = 2;",
    },
    {
      name: "comment-only line followed by a trailing comment",
      code: "// own line\nconst a = 1; // trailing",
    },
    {
      name: "eslint directive with description",
      code: "// eslint-disable-next-line no-console -- demo output\nconsole.log(1);",
    },
  ],
  invalid: [
    {
      name: "multi-line JSDoc block",
      code: "/**\n * Adds one.\n */\nfunction inc(n) { return n + 1; }",
      errors: [block],
    },
    {
      name: "multi-line plain block",
      code: "/* first\n   second */\nconst a = 1;",
      errors: [block],
    },
    {
      name: "two-line // comment",
      code: "// first line\n// second line\nconst a = 1;",
      errors: [{ ...consecutive, line: 2, column: 1 }],
    },
    {
      name: "three-line // comment reports each continuation line",
      code: "// one\n// two\n// three\nconst a = 1;",
      errors: [
        { ...consecutive, line: 2 },
        { ...consecutive, line: 3 },
      ],
    },
    {
      name: "comment pair inside an object literal",
      code: "const o = {\n  // first\n  // second\n  a: 1,\n};",
      errors: [{ ...consecutive, line: 3, column: 3 }],
    },
    {
      name: "multi-line block inside an object literal",
      code: "const o = {\n  /* first\n     second */\n  a: 1,\n};",
      errors: [{ ...block, line: 2, column: 3 }],
    },
    {
      name: "indented comment pair inside a function",
      code: "function f() {\n  // first\n  // second\n  return 1;\n}",
      errors: [{ ...consecutive, line: 3 }],
    },
  ],
});
