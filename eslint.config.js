import eslintComments from "@eslint-community/eslint-plugin-eslint-comments/configs";
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import { createNodeResolver, importX } from "eslint-plugin-import-x";
import sonarjs from "eslint-plugin-sonarjs";
import unicorn from "eslint-plugin-unicorn";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";
import { localPlugin } from "./tools/kiro/eslint-rules/index.ts";

// Code_Quality_Rules and the Comment_Rule: no directive comment may switch these off.
const PROTECTED_RULES = [
  "complexity",
  "max-depth",
  "max-lines-per-function",
  "max-nested-callbacks",
  "max-statements",
  "no-nested-ternary",
  "@typescript-eslint/max-params",
  "@typescript-eslint/ban-ts-comment",
  "sonarjs/cognitive-complexity",
  "local/one-line-comments",
  "@eslint-community/eslint-comments/*",
];

export default defineConfig(
  globalIgnores([
    "**/node_modules/",
    "**/dist/",
    "**/build/",
    "**/coverage/",
    ".kiroween/",
    "preliminary-research/",
    "semantic-review/",
    // Boundary fixtures contain deliberate violations; the boundary checker tests own them.
    "tools/kiro/fixtures/",
  ]),
  { linterOptions: { reportUnusedDisableDirectives: "error", reportUnusedInlineConfigs: "error" } },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  sonarjs.configs.recommended,
  unicorn.configs.unopinionated,
  eslintComments.recommended,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    plugins: { "import-x": importX, local: localPlugin },
    settings: { "import-x/resolver-next": [createNodeResolver()] },
    rules: {
      "local/one-line-comments": "error",
      complexity: ["error", { max: 10 }],
      "max-depth": ["error", { max: 3 }],
      "max-lines-per-function": [
        "error",
        { max: 50, skipBlankLines: true, skipComments: true, IIFEs: true },
      ],
      "max-nested-callbacks": ["error", { max: 3 }],
      "max-statements": ["error", { max: 15 }],
      "no-nested-ternary": "error",
      "sonarjs/no-nested-conditional": "off", // no-nested-ternary is the one nested-ternary rule
      "unicorn/prefer-ternary": "off", // it rewrites guard clauses into ternaries, the style we limit
      "max-params": "off",
      "@typescript-eslint/max-params": ["error", { max: 2 }],
      "sonarjs/cognitive-complexity": ["error", 10],
      "unicorn/consistent-function-scoping": "error",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-check": false,
          "ts-expect-error": "allow-with-description",
          "ts-ignore": true,
          "ts-nocheck": true,
          minimumDescriptionLength: 10,
        },
      ],
      "@eslint-community/eslint-comments/no-unlimited-disable": "error",
      "@eslint-community/eslint-comments/disable-enable-pair": ["error", { allowWholeFile: false }],
      "@eslint-community/eslint-comments/require-description": "error",
      "@eslint-community/eslint-comments/no-restricted-disable": ["error", ...PROTECTED_RULES],
      "@eslint-community/eslint-comments/no-use": [
        "error",
        { allow: ["eslint-disable-next-line", "eslint-disable-line"] },
      ],
      "import-x/first": "error",
      "import-x/newline-after-import": "error",
      "import-x/no-cycle": "error",
      "import-x/no-duplicates": "error",
      "import-x/no-extraneous-dependencies": "error",
      "import-x/no-mutable-exports": "error",
      "import-x/no-self-import": "error",
      "import-x/no-useless-path-segments": "error",
    },
  },
  { files: ["**/*.js", "**/*.mjs", "**/*.cjs"], extends: [tseslint.configs.disableTypeChecked] },
  {
    // Editor feedback only: check-boundary.ts is authoritative and owns relative paths that leave a package.
    files: ["packages/**"],
    rules: {
      "no-restricted-imports": "off",
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^@kiro-familiar-deck/tools-kiro(?:/|$)",
              caseSensitive: false,
              message: "Product code must not import dev tooling from tools/.",
            },
            {
              regex: String.raw`(?:^|[\\/])(?:\.|%2e)kiro(?:[\\/]|$)`,
              caseSensitive: false,
              message: "Product code must not import from .kiro/.",
            },
          ],
        },
      ],
    },
  },
  prettier,
);
