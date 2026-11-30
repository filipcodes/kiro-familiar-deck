// Feature: hook-bridge, Properties 1, 2, 8, 9, 12 and 13: model-based tests of the Permission_Broker. **Validates: Requirements 6.1 to 6.5, 7.3, 8.1, 8.2, 8.4**
import { fc, test } from "@fast-check/vitest";
import type { AsyncCommand } from "fast-check";
import { describe, expect } from "vitest";
import { PermissionBroker, type Outcome, type PressAction } from "./broker.ts";
import { ANSWERED_MATCH_TTL_MS, ARM_DELAY_MS, type PermissionRequestMessage } from "./protocol.ts";

const START = 1_000_000;
const SESSIONS = ["sess_a", "sess_b"] as const;
const MATCH_KEYS = ["a".repeat(64), "b".repeat(64)] as const;
const UNKNOWN_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff";

interface ModelRequest {
  readonly id: string;
  readonly order: number;
  readonly sessionId: string;
  readonly matchKey: string;
  readonly expiresAt: number;
}

interface AnsweredMatch {
  readonly sessionId: string;
  readonly matchKey: string;
  readonly until: number;
}

interface Model {
  now: number;
  answered: AnsweredMatch[];
  readonly submitted: ModelRequest[];
  readonly queues: Map<string, ModelRequest[]>;
  readonly since: Map<string, number>;
  readonly settled: Map<string, Outcome>;
  readonly armedApprovals: Set<string>;
  readonly lastShown: Map<string, number>;
}

type Invariant = (model: Model, real: Real) => void;

interface Real {
  readonly broker: PermissionBroker;
  readonly outcomes: Map<string, Outcome[]>;
  readonly invariant: Invariant;
}

type BrokerCommand = AsyncCommand<Model, Real>;

interface SubmitInput {
  readonly sessionId: string;
  readonly matchKey: string;
  readonly ttl: number;
}

interface PressInput {
  readonly target: number;
  readonly action: PressAction;
}

function idFor(order: number): string {
  return `00000000-0000-4000-8000-${order.toString(16).padStart(12, "0")}`;
}

function messageFor(request: ModelRequest): PermissionRequestMessage {
  const command = `echo ${String(request.order)}`;
  return {
    version: 1,
    requestId: request.id,
    sessionId: request.sessionId,
    cwd: "/workspace",
    toolName: "execute_bash",
    toolInput: { command },
    permission: { capability: "shell", command },
    matchKey: request.matchKey,
    expiresAt: request.expiresAt,
  };
}

async function flush(): Promise<void> {
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
}

function modelHead(model: Model, sessionId: string): ModelRequest | undefined {
  return model.queues.get(sessionId)?.[0];
}

function isPending(model: Model, request: ModelRequest): boolean {
  return model.queues.get(request.sessionId)?.includes(request) === true;
}

function modelRemove(model: Model, removal: { request: ModelRequest; outcome: Outcome }): void {
  const queue = model.queues.get(removal.request.sessionId) ?? [];
  const index = queue.indexOf(removal.request);
  if (index === 0) model.since.set(removal.request.sessionId, model.now);
  queue.splice(index, 1);
  model.settled.set(removal.request.id, removal.outcome);
}

function modelRemember(model: Model, request: ModelRequest): void {
  const { sessionId, matchKey } = request;
  model.answered.push({ sessionId, matchKey, until: model.now + ANSWERED_MATCH_TTL_MS });
}

function modelForgetStale(model: Model): void {
  model.answered = model.answered.filter((match) => match.until > model.now);
}

function modelSubmit(model: Model, request: ModelRequest): void {
  model.submitted.push(request);
  if (request.expiresAt <= model.now) {
    modelRemember(model, request);
    model.settled.set(request.id, "expired");
    return;
  }
  const queue = model.queues.get(request.sessionId) ?? [];
  if (queue.length === 0) model.since.set(request.sessionId, model.now);
  queue.push(request);
  model.queues.set(request.sessionId, queue);
}

function modelCounts(model: Model, request: ModelRequest): boolean {
  const since = model.since.get(request.sessionId) ?? Infinity;
  if (modelHead(model, request.sessionId) !== request) return false;
  return model.now - since >= ARM_DELAY_MS && request.expiresAt > model.now;
}

function expectSameDisplay(model: Model, real: Real): void {
  let total = 0;
  for (const sessionId of SESSIONS) {
    const head = modelHead(model, sessionId);
    const shown = real.broker.displayed(sessionId);
    const waiting = model.queues.get(sessionId)?.length ?? 0;
    total += waiting;
    expect(shown?.requestId).toBe(head?.id);
    if (head !== undefined) expect(shown?.since).toBe(model.since.get(sessionId));
    if (head !== undefined) expect(shown?.waiting).toBe(waiting);
  }
  expect(real.broker.totalWaiting()).toBe(total);
}

async function verify(model: Model, real: Real): Promise<void> {
  await flush();
  expectSameDisplay(model, real);
  real.invariant(model, real);
}

class SubmitCommand implements BrokerCommand {
  readonly #input: SubmitInput;

  constructor(input: SubmitInput) {
    this.#input = input;
  }

  check(): boolean {
    return true;
  }

  async run(model: Model, real: Real): Promise<void> {
    const order = model.submitted.length;
    const expiresAt = Math.max(1, model.now + this.#input.ttl);
    const request = { ...this.#input, id: idFor(order), order, expiresAt };
    const result = real.broker.submit(messageFor(request), model.now);
    if (!result.ok) throw new Error(result.error);
    const recorded: Outcome[] = [];
    real.outcomes.set(request.id, recorded);
    void result.value.outcome.then((outcome) => {
      recorded.push(outcome);
    });
    modelSubmit(model, request);
    await verify(model, real);
  }

  toString(): string {
    const { sessionId, matchKey, ttl } = this.#input;
    return `submit(${sessionId}, key ${matchKey.slice(0, 1)}, ttl ${String(ttl)})`;
  }
}

class PressCommand implements BrokerCommand {
  readonly #input: PressInput;

  constructor(input: PressInput) {
    this.#input = input;
  }

  check(): boolean {
    return true;
  }

  async run(model: Model, real: Real): Promise<void> {
    const { target, action } = this.#input;
    const request = model.submitted[target];
    const counted = request !== undefined && modelCounts(model, request);
    const requestId = request?.id ?? UNKNOWN_ID;
    expect(real.broker.press({ requestId, action }, model.now)).toBe(counted);
    if (counted && action === "approve") model.armedApprovals.add(request.id);
    if (counted) modelRemember(model, request);
    if (counted) modelRemove(model, { request, outcome: action === "approve" ? "allow" : "deny" });
    await verify(model, real);
  }

  toString(): string {
    return `press(#${String(this.#input.target)}, ${this.#input.action})`;
  }
}

class WithdrawCommand implements BrokerCommand {
  readonly #input: Omit<SubmitInput, "ttl">;

  constructor(input: Omit<SubmitInput, "ttl">) {
    this.#input = input;
  }

  check(): boolean {
    return true;
  }

  async run(model: Model, real: Real): Promise<void> {
    const { sessionId, matchKey } = this.#input;
    modelForgetStale(model);
    const answered = model.answered.findIndex(
      (match) => match.sessionId === sessionId && match.matchKey === matchKey,
    );
    const queue = model.queues.get(sessionId) ?? [];
    const target =
      answered === -1 ? queue.find((request) => request.matchKey === matchKey) : undefined;
    expect(real.broker.withdrawByMatch({ sessionId, matchKey }, model.now)).toBe(
      target !== undefined,
    );
    if (answered !== -1) model.answered.splice(answered, 1);
    if (target !== undefined) modelRemove(model, { request: target, outcome: "withdrawn" });
    await verify(model, real);
  }

  toString(): string {
    return `withdraw(${this.#input.sessionId}, key ${this.#input.matchKey.slice(0, 1)})`;
  }
}

class TickCommand implements BrokerCommand {
  check(): boolean {
    return true;
  }

  async run(model: Model, real: Real): Promise<void> {
    real.broker.tick(model.now);
    modelForgetStale(model);
    const expired = model.submitted.filter(
      (request) => isPending(model, request) && request.expiresAt <= model.now,
    );
    for (const request of expired) {
      modelRemember(model, request);
      modelRemove(model, { request, outcome: "expired" });
    }
    await verify(model, real);
  }

  toString(): string {
    return "tick";
  }
}

class AdvanceCommand implements BrokerCommand {
  readonly #ms: number;

  constructor(ms: number) {
    this.#ms = ms;
  }

  check(): boolean {
    return true;
  }

  run(model: Model): Promise<void> {
    model.now += this.#ms;
    return Promise.resolve();
  }

  toString(): string {
    return `advance(${String(this.#ms)})`;
  }
}

const sessionArb = fc.constantFrom(...SESSIONS);
const matchKeyArb = fc.constantFrom(...MATCH_KEYS);

const COMMAND_ARBS: fc.Arbitrary<BrokerCommand>[] = [
  fc
    .record({
      sessionId: sessionArb,
      matchKey: matchKeyArb,
      ttl: fc.integer({ min: -200, max: 3000 }),
    })
    .map((input) => new SubmitCommand(input)),
  fc
    .record({ target: fc.nat(8), action: fc.constantFrom<PressAction>("approve", "deny") })
    .map((input) => new PressCommand(input)),
  fc
    .record({ sessionId: sessionArb, matchKey: matchKeyArb })
    .map((input) => new WithdrawCommand(input)),
  fc.constant(new TickCommand()),
  fc.integer({ min: 1, max: 600 }).map((ms) => new AdvanceCommand(ms)),
  fc.constant(new AdvanceCommand(ANSWERED_MATCH_TTL_MS)),
];

const commandsArb = fc.commands(COMMAND_ARBS, { maxCommands: 40 });

function newModel(): Model {
  return {
    now: START,
    answered: [],
    submitted: [],
    queues: new Map(),
    since: new Map(),
    settled: new Map(),
    armedApprovals: new Set(),
    lastShown: new Map(),
  };
}

function runBroker(invariant: Invariant) {
  const setup = () => ({
    model: newModel(),
    real: { broker: new PermissionBroker(), outcomes: new Map<string, Outcome[]>(), invariant },
  });
  return async (commands: Iterable<BrokerCommand>): Promise<void> => {
    await fc.asyncModelRun(setup, commands);
  };
}

function recordedAllows(real: Real): string[] {
  return [...real.outcomes].filter(([, list]) => list.includes("allow")).map(([id]) => id);
}

const allowOnlyAfterArmedApprove: Invariant = (model, real) => {
  expect(new Set(recordedAllows(real))).toStrictEqual(model.armedApprovals);
};

const decidedAtMostOnce: Invariant = (model, real) => {
  for (const request of model.submitted) {
    const settled = model.settled.get(request.id);
    expect(real.outcomes.get(request.id)).toStrictEqual(settled === undefined ? [] : [settled]);
    if (settled === "allow" || settled === "deny") {
      expect(
        real.broker.press({ requestId: request.id, action: "approve" }, model.now + ARM_DELAY_MS),
      ).toBe(false);
    }
  }
};

const goneNeverReturns: Invariant = (model, real) => {
  const shown = new Set(SESSIONS.map((sessionId) => real.broker.displayed(sessionId)?.requestId));
  for (const request of model.submitted) {
    const settled = model.settled.get(request.id);
    if (settled !== "withdrawn" && settled !== "expired") continue;
    expect(shown.has(request.id)).toBe(false);
    expect(
      real.broker.press({ requestId: request.id, action: "approve" }, model.now + ARM_DELAY_MS),
    ).toBe(false);
    expect(real.outcomes.get(request.id)).toStrictEqual([settled]);
  }
};

const displayFollowsArrival: Invariant = (model, real) => {
  for (const sessionId of SESSIONS) {
    const shownId = real.broker.displayed(sessionId)?.requestId;
    const shown = model.submitted.find((request) => request.id === shownId);
    if (shown === undefined) continue;
    const earlier = model.submitted.filter(
      (request) => request.sessionId === sessionId && request.order < shown.order,
    );
    expect(earlier.filter((request) => isPending(model, request))).toStrictEqual([]);
    expect(shown.order).toBeGreaterThanOrEqual(model.lastShown.get(sessionId) ?? 0);
    model.lastShown.set(sessionId, shown.order);
  }
};

function withdrawnIds(entries: Iterable<readonly [string, Outcome | readonly Outcome[]]>) {
  const ids = new Set<string>();
  for (const [id, outcome] of entries) {
    const withdrawn =
      typeof outcome === "string" ? outcome === "withdrawn" : outcome.includes("withdrawn");
    if (withdrawn) ids.add(id);
  }
  return ids;
}

const waitingCountsMatch: Invariant = (model, real) => {
  let pending = 0;
  for (const queue of model.queues.values()) pending += queue.length;
  expect(real.broker.totalWaiting()).toBe(pending);
};

const answeredMatchesMirrored: Invariant = (model, real) => {
  expect(withdrawnIds(real.outcomes)).toStrictEqual(withdrawnIds(model.settled));
};

describe("Permission_Broker model-based properties", () => {
  test.prop([commandsArb])(
    "Feature: hook-bridge, Property 1: Allow only for the displayed request after an approve press",
    runBroker(allowOnlyAfterArmedApprove),
  );

  test.prop([commandsArb])(
    "Feature: hook-bridge, Property 2: At most one decision per request",
    runBroker(decidedAtMostOnce),
  );

  test.prop([commandsArb])(
    "Feature: hook-bridge, Property 8: Withdrawn and expired requests never come back",
    runBroker(goneNeverReturns),
  );

  test.prop([commandsArb])(
    "Feature: hook-bridge, Property 9: Display order is arrival order",
    runBroker(displayFollowsArrival),
  );

  test.prop([commandsArb])(
    "Feature: hook-bridge, Property 12: Waiting counts match the pending requests",
    runBroker(waitingCountsMatch),
  );

  test.prop([commandsArb])(
    "Feature: hook-bridge, Property 13: An answered call's PostToolUse never withdraws another call",
    runBroker(answeredMatchesMirrored),
  );
});
