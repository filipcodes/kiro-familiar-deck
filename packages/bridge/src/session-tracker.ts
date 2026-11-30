import { IDLE_TIMEOUT_MS, SESSION_EXPIRY_MS, type Trigger } from "./protocol.ts";

export type ActivityState = "idle" | "listening" | "working" | "needs-you" | "done" | "sleeping";

export interface SessionActivity {
  readonly sessionId: string;
  readonly trigger: Trigger;
}

export interface SessionView {
  readonly sessionId: string;
  readonly familiarId: number;
  readonly state: ActivityState;
  readonly lastEventAt: number;
}

interface SessionEntry {
  readonly familiarId: number;
  state: ActivityState;
  lastEventAt: number;
}

/** Requirement 9.5: a session's state follows its latest event. */
const STATE_BY_TRIGGER: Readonly<Record<Trigger, ActivityState>> = {
  SessionStart: "idle",
  UserPromptSubmit: "listening",
  PreToolUse: "working",
  PermissionRequest: "needs-you",
  PostToolUse: "working",
  Stop: "done",
};

/** Maps each live Kiro session to one Familiar and its activity state. */
export class SessionTracker {
  readonly #sessions = new Map<string, SessionEntry>();
  #nextFamiliarId = 1;

  record(activity: SessionActivity, now: number): void {
    const state = STATE_BY_TRIGGER[activity.trigger];
    const entry = this.#sessions.get(activity.sessionId);
    if (entry === undefined) {
      const familiarId = this.#nextFamiliarId;
      this.#nextFamiliarId += 1;
      this.#sessions.set(activity.sessionId, { familiarId, state, lastEventAt: now });
      return;
    }
    entry.state = state;
    entry.lastEventAt = now;
  }

  get(sessionId: string): SessionView | undefined {
    const entry = this.#sessions.get(sessionId);
    return entry === undefined ? undefined : { sessionId, ...entry };
  }

  sessions(): SessionView[] {
    return [...this.#sessions].map(([sessionId, entry]) => ({ sessionId, ...entry }));
  }

  /** Marks sessions idle for IDLE_TIMEOUT_MS as sleeping and removes those idle for SESSION_EXPIRY_MS. */
  tick(now: number): void {
    for (const [sessionId, entry] of this.#sessions) {
      const quiet = now - entry.lastEventAt;
      if (quiet >= SESSION_EXPIRY_MS) this.#sessions.delete(sessionId);
      else if (quiet >= IDLE_TIMEOUT_MS) entry.state = "sleeping";
    }
  }
}
