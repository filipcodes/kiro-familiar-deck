import type { ESLint } from "eslint";
import { oneLineComments } from "./one-line-comments.ts";

/** Local ESLint plugin for this repo's own rules, registered as `local` in `eslint.config.js`. */
export const localPlugin: ESLint.Plugin = {
  meta: { name: "local" },
  rules: { "one-line-comments": oneLineComments },
};
