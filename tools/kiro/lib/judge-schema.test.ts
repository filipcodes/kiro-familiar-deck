import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { JUDGE_SCHEMA_PATH, renderJudgeSchema } from "./judge-schema.ts";

describe("docs/kiro/judge/schema.json", () => {
  it("is byte for byte the Prettier-formatted schema generated from JudgeResultSchema", async () => {
    const committed = await readFile(JUDGE_SCHEMA_PATH, "utf8");
    expect(committed, "run `pnpm generate:judge-schema` and commit the result").toBe(
      await renderJudgeSchema(),
    );
  });

  it("requires one 0 to 10 score per judging criterion and a report", async () => {
    const schema = JSON.parse(await renderJudgeSchema()) as {
      $schema: string;
      required: string[];
      properties: { scores: { required: string[]; properties: Record<string, object> } };
    };
    expect(schema.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
    expect(schema.required).toEqual(["model", "scope", "scores", "report"]);
    expect(schema.properties.scores.required).toEqual([
      "potential_impact",
      "technological_implementation",
      "design",
      "innovation_idea",
      "presentation",
    ]);
    expect(schema.properties.scores.properties["design"]).toMatchObject({
      type: "number",
      minimum: 0,
      maximum: 10,
      description: "Design (20% of the score), 0 to 10 points.",
    });
  });
});
