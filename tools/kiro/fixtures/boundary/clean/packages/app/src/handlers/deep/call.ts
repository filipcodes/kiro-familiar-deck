// A package-internal `src/tools/` folder: this import stays inside packages/app.
import { list } from "../../tools/list.ts";

export const names = list();
