import {
  ANSWERED_MATCH_TTL_MS,
  ARM_DELAY_MS,
  permissionText,
  validatePermissionRequest,
  type Decision,
  type PermissionRequestMessage,
  type Result,
} from "./protocol.ts";

export type Outcome = Decision | "withdrawn" | "expired";
export type PressAction = "approve" | "deny";

export interface DeckPress {
  readonly requestId: string;
  readonly action: PressAction;
}

export interface MatchTarget {
  readonly sessionId: string;
  readonly matchKey: string;
}

/** What the deck shows for a session: the head of its queue, with the permission text unchanged. */
export interface DisplayedRequest {
  readonly requestId: string;
  readonly sessionId: string;
  readonly toolName: string;
  readonly capability: string;
  readonly text: string;
  readonly since: number;
  readonly waiting: number;
}

export interface Submission {
  readonly outcome: Promise<Outcome>;
}

export interface BrokerOptions {
  readonly onListenerError?: (error: unknown) => void;
}

interface AnsweredMatch {
  readonly sessionId: string;
  readonly matchKey: string;
  readonly until: number;
}

interface Entry {
  readonly request: PermissionRequestMessage;
  readonly settle: (outcome: Outcome) => void;
}

interface Queue {
  entries: Entry[];
  since: number;
}

interface Removal {
  readonly index: number;
  readonly now: number;
}

function reportListenerError(error: unknown): void {
  console.error("familiar-deck: a deck listener failed:", error);
}

/** Holds Pending_Requests per session in arrival order and turns Deck_Presses into decisions. */
export class PermissionBroker {
  readonly #queues = new Map<string, Queue>();
  readonly #listeners = new Set<() => void>();
  readonly #onListenerError: (error: unknown) => void;
  #answered: AnsweredMatch[] = [];

  constructor(options: BrokerOptions = {}) {
    this.#onListenerError = options.onListenerError ?? reportListenerError;
  }

  submit(request: unknown, now: number): Result<Submission> {
    const checked = validatePermissionRequest(request);
    if (!checked.ok) return checked;
    const valid = checked.value;
    if (this.#isPending(valid.requestId)) return { ok: false, error: "duplicate requestId" };
    const { promise, resolve } = Promise.withResolvers<Outcome>();
    if (valid.expiresAt <= now) {
      this.#remember(valid, now);
      resolve("expired");
      return { ok: true, value: { outcome: promise } };
    }
    const queue = this.#queues.get(valid.sessionId) ?? { entries: [], since: now };
    queue.entries.push({ request: valid, settle: resolve });
    this.#queues.set(valid.sessionId, queue);
    this.#emit();
    return { ok: true, value: { outcome: promise } };
  }

  displayed(sessionId: string): DisplayedRequest | undefined {
    const queue = this.#queues.get(sessionId);
    const head = queue?.entries[0];
    if (queue === undefined || head === undefined) return undefined;
    const { requestId, toolName, permission } = head.request;
    const { capability } = permission;
    return {
      requestId,
      sessionId,
      toolName,
      capability,
      text: permissionText(permission),
      since: queue.since,
      waiting: queue.entries.length,
    };
  }

  /** Number of Pending_Requests across all sessions, for the deck's waiting count. */
  totalWaiting(): number {
    let total = 0;
    for (const queue of this.#queues.values()) total += queue.entries.length;
    return total;
  }

  /** Counts only for the displayed head of its session, after the Arm_Delay and before expiry. */
  press(press: DeckPress, now: number): boolean {
    const found = this.#findHead(press.requestId);
    if (found === undefined) return false;
    const [sessionId, queue] = found;
    const head = queue.entries[0];
    if (head === undefined || now - queue.since < ARM_DELAY_MS) return false;
    if (head.request.expiresAt <= now) return false;
    const decision: Decision = press.action === "approve" ? "allow" : "deny";
    this.#take(queue, { index: 0, now });
    this.#remember(head.request, now);
    head.settle(decision);
    this.#prune(sessionId, queue);
    this.#emit();
    return true;
  }

  /** A PostToolUse first consumes an answered call with this Match_Key, else withdraws the oldest pending one. */
  withdrawByMatch(target: MatchTarget, now: number): boolean {
    if (this.#consumeAnswered(target, now)) return false;
    const queue = this.#queues.get(target.sessionId);
    if (queue === undefined) return false;
    const index = queue.entries.findIndex((entry) => entry.request.matchKey === target.matchKey);
    const entry = this.#take(queue, { index, now });
    if (entry === undefined) return false;
    entry.settle("withdrawn");
    this.#prune(target.sessionId, queue);
    this.#emit();
    return true;
  }

  tick(now: number): void {
    this.#forgetStale(now);
    let changed = false;
    for (const [sessionId, queue] of this.#queues) {
      changed = this.#expire(queue, now) || changed;
      this.#prune(sessionId, queue);
    }
    if (changed) this.#emit();
  }

  onChange(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #isPending(requestId: string): boolean {
    for (const queue of this.#queues.values()) {
      if (queue.entries.some((entry) => entry.request.requestId === requestId)) return true;
    }
    return false;
  }

  #findHead(requestId: string): [string, Queue] | undefined {
    return [...this.#queues].find(([, queue]) => queue.entries[0]?.request.requestId === requestId);
  }

  #take(queue: Queue, removal: Removal): Entry | undefined {
    if (removal.index < 0) return undefined;
    const [entry] = queue.entries.splice(removal.index, 1);
    if (removal.index === 0) queue.since = removal.now;
    return entry;
  }

  #expire(queue: Queue, now: number): boolean {
    const expired = queue.entries.filter((entry) => entry.request.expiresAt <= now);
    if (expired.length === 0) return false;
    if (expired[0] === queue.entries[0]) queue.since = now;
    queue.entries = queue.entries.filter((entry) => entry.request.expiresAt > now);
    for (const entry of expired) {
      this.#remember(entry.request, now);
      entry.settle("expired");
    }
    return true;
  }

  #prune(sessionId: string, queue: Queue): void {
    if (queue.entries.length === 0) this.#queues.delete(sessionId);
  }

  #remember(request: PermissionRequestMessage, now: number): void {
    const { sessionId, matchKey } = request;
    this.#answered.push({ sessionId, matchKey, until: now + ANSWERED_MATCH_TTL_MS });
  }

  #consumeAnswered(target: MatchTarget, now: number): boolean {
    this.#forgetStale(now);
    const index = this.#answered.findIndex(
      (match) => match.sessionId === target.sessionId && match.matchKey === target.matchKey,
    );
    if (index === -1) return false;
    this.#answered.splice(index, 1);
    return true;
  }

  #forgetStale(now: number): void {
    this.#answered = this.#answered.filter((match) => match.until > now);
  }

  #emit(): void {
    for (const listener of this.#listeners) this.#notify(listener);
  }

  #notify(listener: () => void): void {
    try {
      listener();
    } catch (error) {
      this.#report(error);
    }
  }

  #report(error: unknown): void {
    try {
      this.#onListenerError(error);
    } catch {
      // Reporting must never break the broker's callers.
    }
  }
}
