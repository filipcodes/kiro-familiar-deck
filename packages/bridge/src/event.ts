import {
  isNonEmptyString,
  isPermissionInfo,
  isRecord,
  type JsonObject,
  type PermissionInfo,
  type Result,
  type Trigger,
} from "./protocol.ts";

interface EventBase<T extends Trigger> {
  readonly trigger: T;
  readonly sessionId: string;
  readonly cwd: string;
}

interface ToolEvent<T extends Trigger> extends EventBase<T> {
  readonly toolName: string;
  readonly toolInput: JsonObject;
}

export interface PromptEvent extends EventBase<"UserPromptSubmit"> {
  readonly prompt: string;
}

export interface PermissionEvent extends ToolEvent<"PermissionRequest"> {
  readonly permission: PermissionInfo;
}

export interface PostToolEvent extends ToolEvent<"PostToolUse"> {
  readonly toolResponse: string;
}

/** A Hook_Event per Trigger with only the fields the bridge uses, in camelCase. */
export interface HookEventMap {
  readonly SessionStart: EventBase<"SessionStart">;
  readonly UserPromptSubmit: PromptEvent;
  readonly PreToolUse: ToolEvent<"PreToolUse">;
  readonly PermissionRequest: PermissionEvent;
  readonly PostToolUse: PostToolEvent;
  readonly Stop: EventBase<"Stop">;
}

export type HookEventOf<T extends Trigger> = HookEventMap[T];

export type HookEvent = { readonly [T in Trigger]: HookEventOf<T> }[Trigger];

type Check = (value: unknown) => boolean;

interface FieldSpec {
  readonly from: string;
  readonly to: string;
  readonly check: Check;
}

const isString: Check = (value) => typeof value === "string";

const COMMON_FIELDS: readonly FieldSpec[] = [
  { from: "session_id", to: "sessionId", check: isNonEmptyString },
  { from: "cwd", to: "cwd", check: isString },
];

const TOOL_FIELDS: readonly FieldSpec[] = [
  { from: "tool_name", to: "toolName", check: isNonEmptyString },
  { from: "tool_input", to: "toolInput", check: isRecord },
];

const TRIGGER_FIELDS: Readonly<Record<Trigger, readonly FieldSpec[]>> = {
  SessionStart: [],
  UserPromptSubmit: [{ from: "prompt", to: "prompt", check: isString }],
  PreToolUse: TOOL_FIELDS,
  PermissionRequest: [
    ...TOOL_FIELDS,
    { from: "permission", to: "permission", check: isPermissionInfo },
  ],
  PostToolUse: [...TOOL_FIELDS, { from: "tool_response", to: "toolResponse", check: isString }],
  Stop: [],
};

const DECODER = new TextDecoder("utf-8", { fatal: true });

function fail(error: string): { readonly ok: false; readonly error: string } {
  return { ok: false, error };
}

/** Parses stdin bytes as a Hook_Event of `trigger`; unknown extra fields are ignored. */
export function parseHookEvent<T extends Trigger>(
  bytes: Uint8Array,
  trigger: T,
): Result<HookEventOf<T>> {
  const json = decodeJson(bytes);
  if (!json.ok) return json;
  return toHookEvent(json.value, trigger);
}

function decodeJson(bytes: Uint8Array): Result<unknown> {
  let text: string;
  try {
    text = DECODER.decode(bytes);
  } catch {
    return fail("invalid UTF-8");
  }
  if (text.trim() === "") return fail("empty input");
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return fail("invalid JSON");
  }
}

function toHookEvent<T extends Trigger>(value: unknown, trigger: T): Result<HookEventOf<T>> {
  if (!isRecord(value)) return fail("not a JSON object");
  if (value["hook_event_name"] !== trigger) return fail(`hook_event_name is not ${trigger}`);
  const fields = [...COMMON_FIELDS, ...TRIGGER_FIELDS[trigger]];
  const bad = fields.find((field) => !field.check(value[field.from]));
  if (bad !== undefined) return fail(`invalid field: ${bad.from}`);
  const entries = fields.map((field) => [field.to, value[field.from]] as const);
  const event: JsonObject = Object.fromEntries([["trigger", trigger], ...entries]);
  return { ok: true, value: event as unknown as HookEventOf<T> };
}
