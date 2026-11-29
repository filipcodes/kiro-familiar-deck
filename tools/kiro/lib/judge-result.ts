import * as z from "zod";
import { errorMessage, oneLine } from "./diagnostic.ts";

/** Public Kiroween 2026 rules; section 6 "Judges & Criteria" defines the Stage Two criteria. */
export const KIROWEEN_RULES_URL = "https://kiroween.devpost.com/rules";

/** Most points the rules give each criterion. */
export const MAX_CRITERION_POINTS = 10;

function criterion(name: string): z.ZodNumber {
  return z
    .number()
    .min(0)
    .max(MAX_CRITERION_POINTS)
    .describe(`${name} (20% of the score), 0 to ${String(MAX_CRITERION_POINTS)} points.`);
}

/** Judge_Result: the output of one Judge_Agent run (Requirement 20.8). */
export const JudgeResultSchema = z
  .strictObject({
    model: z
      .string()
      .min(1)
      .describe("Model id of the Judge_Agent run, as listed in tools/kiro/judge-models.json."),
    scope: z
      .string()
      .regex(/^(?:repository|packages\/[a-z0-9][a-z0-9-]*)$/u)
      .describe("What was judged: the whole repository, or one package as packages/<name>."),
    scores: z
      .strictObject({
        potential_impact: criterion("Potential Impact"),
        technological_implementation: criterion("Technological Implementation"),
        design: criterion("Design"),
        innovation_idea: criterion("Innovation/Idea"),
        presentation: criterion("Presentation"),
      })
      .describe("One score per Kiroween 2026 judging criterion; the five are equally weighted."),
    report: z
      .string()
      .min(1)
      .describe(
        "Markdown report that justifies each score and lists what to fix before submission.",
      ),
  })
  .meta({
    title: "Judge_Result",
    description: `Output of one Judge_Agent run: one score per Kiroween 2026 Stage Two judging criterion plus a markdown report. Criteria, names and points follow section 6 "Judges & Criteria" of the public rules at ${KIROWEEN_RULES_URL} (checked 2026-11-29). Generated from tools/kiro/lib/judge-result.ts; do not edit by hand.`,
  });

export type JudgeResult = z.infer<typeof JudgeResultSchema>;

export type ParseJudgeResult = { ok: true; value: JudgeResult } | { ok: false; error: string };

function formatIssue(issue: z.core.$ZodIssue): string {
  const where = issue.path.length > 0 ? issue.path.map(String).join(".") : "(root)";
  return `${where}: ${issue.message}`;
}

/** Validates an untrusted value as a Judge_Result; never throws. */
export function parseJudgeResult(value: unknown): ParseJudgeResult {
  try {
    const result = JudgeResultSchema.safeParse(value);
    if (result.success) {
      return { ok: true, value: result.data };
    }
    return { ok: false, error: oneLine(result.error.issues.map(formatIssue).join("; ")) };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

/** The Judge_Result JSON Schema (draft 2020-12), generated from JudgeResultSchema. */
export function judgeResultJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(JudgeResultSchema, { target: "draft-2020-12" });
}
