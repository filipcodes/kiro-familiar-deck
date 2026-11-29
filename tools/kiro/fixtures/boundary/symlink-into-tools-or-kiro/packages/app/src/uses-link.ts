// The test links src/devtools to tools/kiro at runtime; this import text alone looks package-internal.
import { x } from "./devtools/lib/x.ts";

export const y = x;
