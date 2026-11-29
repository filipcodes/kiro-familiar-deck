import { writeFile } from "node:fs/promises";
import { errorMessage } from "./lib/diagnostic.ts";
import { JUDGE_SCHEMA_PATH, renderJudgeSchema } from "./lib/judge-schema.ts";

try {
  await writeFile(JUDGE_SCHEMA_PATH, await renderJudgeSchema(), "utf8");
  process.stdout.write(`Wrote ${JUDGE_SCHEMA_PATH}\n`);
} catch (error) {
  process.stderr.write(`generate-judge-schema: ${errorMessage(error)}\n`);
  process.exitCode = 1;
}
