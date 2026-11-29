import path from "node:path";
import { greet } from "./greet.ts";
export { Key } from "./key.tsx";
export type { Theme } from "../../shared/src/theme.ts";

// URL paths and URLs are not filesystem paths, even when they mention tools/ or .kiro/.
export const routes = ["/", "/configure", "/api/session"];
export const site = "https://example.com/tools/kiro/.kiro/";
export const deepLink = `streamdeck://plugins/message/familiar`;
export const join = (...parts: string[]): string => path.join(...parts);
export const hello = greet("familiar");
