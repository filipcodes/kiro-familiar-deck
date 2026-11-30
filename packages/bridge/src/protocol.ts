export const PROTOCOL_VERSION = 1;

export const STDIN_CAP_BYTES = 1024 * 1024;
export const STDIN_READ_DEADLINE_MS = 2000;
export const DECK_DEADLINE_MS = 60_000;
export const EXPIRY_MARGIN_MS = 1000;
export const ARM_DELAY_MS = 400;
export const STATUS_SEND_TIMEOUT_MS = 500;
export const HOOK_TIMEOUT_S = 5;
export const MAX_BODY_BYTES = 2 * 1024 * 1024;
export const IDLE_TIMEOUT_MS = 120_000;
export const SESSION_EXPIRY_MS = 3_600_000;
export const ANSWERED_MATCH_TTL_MS = 1_800_000;

/** Exact stdout that allows the held tool call (decisions.md, verified 2026-11-28). */
export const ALLOW_OUTPUT = '{"hookSpecificOutput":{"decision":{"behavior":"allow"}}}';

/** Exact stdout that denies the held tool call (decisions.md, verified 2026-11-28). */
export const DENY_OUTPUT = '{"hookSpecificOutput":{"decision":{"behavior":"deny"}}}';

export const TRIGGERS = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PermissionRequest",
  "PostToolUse",
  "Stop",
] as const;

export type Trigger = (typeof TRIGGERS)[number];
export type StatusTrigger = Exclude<Trigger, "PermissionRequest">;
export type Decision = "allow" | "deny";
export type JsonObject = Readonly<Record<string, unknown>>;

/** The `permission` object of a PermissionRequest; extra keys are kept as Kiro sent them. */
export interface PermissionInfo {
  readonly capability: string;
  readonly command?: string;
  readonly resource?: string;
  readonly [key: string]: unknown;
}

export interface PermissionRequestMessage {
  readonly version: typeof PROTOCOL_VERSION;
  readonly requestId: string;
  readonly sessionId: string;
  readonly cwd: string;
  readonly toolName: string;
  readonly toolInput: JsonObject;
  readonly permission: PermissionInfo;
  readonly matchKey: string;
  readonly expiresAt: number;
}

export interface StatusEvent {
  readonly version: typeof PROTOCOL_VERSION;
  readonly sessionId: string;
  readonly trigger: StatusTrigger;
  readonly toolName?: string;
  readonly matchKey?: string;
  readonly exitCode?: number;
}

export interface DecisionAnswer {
  readonly requestId: string;
  readonly decision: Decision;
}

export interface DiscoveryInfo {
  readonly version: typeof PROTOCOL_VERSION;
  readonly port: number;
  readonly token: string;
  readonly pid: number;
}

export type Result<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

type Check = (value: unknown) => boolean;

const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/u;
const MATCH_KEY_PATTERN = /^[\da-f]{64}$/u;
const TOKEN_PATTERN = /^[\w-]{43}$/u;
const MAX_PORT = 65_535;

export function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

export function isTrigger(value: unknown): value is Trigger {
  return TRIGGERS.some((trigger) => trigger === value);
}

export function isStatusTrigger(value: unknown): value is StatusTrigger {
  return value !== "PermissionRequest" && isTrigger(value);
}

/** A permission is only shown when it has a capability and a non-blank command or resource text. */
export function isPermissionInfo(value: unknown): value is PermissionInfo {
  if (!isRecord(value) || !isNonEmptyString(value["capability"])) return false;
  const { command, resource } = value;
  if (!isOptional(command, isString) || !isOptional(resource, isString)) return false;
  return isShownText(command) || isShownText(resource);
}

/** The text the deck shows for a permission: a non-blank command, else the resource, unchanged. */
export function permissionText(permission: PermissionInfo): string {
  const { command, resource = "" } = permission;
  if (isShownText(command)) return command;
  return resource;
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isShownText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isOptional(value: unknown, check: Check): boolean {
  return value === undefined || check(value);
}

function matches(pattern: RegExp): Check {
  return (value) => typeof value === "string" && pattern.test(value);
}

function isIntegerIn(min: number, max: number): Check {
  return (value) => Number.isSafeInteger(value) && Number(value) >= min && Number(value) <= max;
}

const isVersion: Check = (value) => value === PROTOCOL_VERSION;
const isPositiveInteger = isIntegerIn(1, Number.MAX_SAFE_INTEGER);

const PERMISSION_REQUEST_CHECKS: Readonly<Record<string, Check>> = {
  version: isVersion,
  requestId: matches(UUID_PATTERN),
  sessionId: isNonEmptyString,
  cwd: isString,
  toolName: isNonEmptyString,
  toolInput: isRecord,
  permission: isPermissionInfo,
  matchKey: matches(MATCH_KEY_PATTERN),
  expiresAt: isPositiveInteger,
};

const STATUS_EVENT_CHECKS: Readonly<Record<string, Check>> = {
  version: isVersion,
  sessionId: isNonEmptyString,
  trigger: isStatusTrigger,
  toolName: (value) => isOptional(value, isNonEmptyString),
  matchKey: (value) => isOptional(value, matches(MATCH_KEY_PATTERN)),
  exitCode: (value) => isOptional(value, Number.isSafeInteger),
};

const DECISION_ANSWER_CHECKS: Readonly<Record<string, Check>> = {
  requestId: matches(UUID_PATTERN),
  decision: (value) => value === "allow" || value === "deny",
};

const DISCOVERY_CHECKS: Readonly<Record<string, Check>> = {
  version: isVersion,
  port: isIntegerIn(1, MAX_PORT),
  token: matches(TOKEN_PATTERN),
  pid: isPositiveInteger,
};

function firstBadField(record: JsonObject, checks: Readonly<Record<string, Check>>) {
  return Object.keys(checks).find((name) => checks[name]?.(record[name]) !== true);
}

function validateWith<T>(value: unknown, checks: Readonly<Record<string, Check>>): Result<T> {
  try {
    if (!isRecord(value)) return { ok: false, error: "not a JSON object" };
    const bad = firstBadField(value, checks);
    if (bad !== undefined) return { ok: false, error: `invalid field: ${bad}` };
    return { ok: true, value: value as T };
  } catch {
    return { ok: false, error: "unreadable value" };
  }
}

export function validatePermissionRequest(value: unknown): Result<PermissionRequestMessage> {
  return validateWith(value, PERMISSION_REQUEST_CHECKS);
}

export function validateStatusEvent(value: unknown): Result<StatusEvent> {
  return validateWith(value, STATUS_EVENT_CHECKS);
}

export function validateDecisionAnswer(value: unknown): Result<DecisionAnswer> {
  return validateWith(value, DECISION_ANSWER_CHECKS);
}

export function validateDiscovery(value: unknown): Result<DiscoveryInfo> {
  return validateWith(value, DISCOVERY_CHECKS);
}
