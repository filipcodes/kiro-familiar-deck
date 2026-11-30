import { fc, test } from "@fast-check/vitest";
import { describe, expect, it } from "vitest";
import { IDLE_TIMEOUT_MS, SESSION_EXPIRY_MS, TRIGGERS, type Trigger } from "./protocol.ts";
import { SessionTracker, type ActivityState } from "./session-tracker.ts";

const NOW = 1_000_000;
const SESSIONS = ["sess_a", "sess_b", "sess_c"] as const;
const UNSEEN = -1;

type Step =
  | { readonly kind: "event"; readonly sessionId: string; readonly trigger: Trigger }
  | { readonly kind: "advance"; readonly ms: number }
  | { readonly kind: "tick" };

type TimedStep = Step & { readonly now: number };

interface ModelSession {
  readonly familiarId: number;
  readonly state: ActivityState;
  readonly lastEventAt: number;
}

interface TrackerModel {
  readonly tracker: SessionTracker;
  readonly live: Map<string, ModelSession>;
}

const EXPECTED_STATE: Readonly<Record<Trigger, ActivityState>> = {
  SessionStart: "idle",
  UserPromptSubmit: "listening",
  PreToolUse: "working",
  PermissionRequest: "needs-you",
  PostToolUse: "working",
  Stop: "done",
};

const stepArb: fc.Arbitrary<Step> = fc.oneof(
  fc.record({
    kind: fc.constant("event" as const),
    sessionId: fc.constantFrom(...SESSIONS),
    trigger: fc.constantFrom(...TRIGGERS),
  }),
  fc.record({
    kind: fc.constant("advance" as const),
    ms: fc.integer({ min: 1, max: SESSION_EXPIRY_MS }),
  }),
  fc.record({ kind: fc.constant("tick" as const) }),
);

function applyStep(tracker: SessionTracker, step: TimedStep): void {
  if (step.kind === "event") tracker.record(step, step.now);
  if (step.kind === "tick") tracker.tick(step.now);
}

function tickModel(live: Map<string, ModelSession>, now: number): void {
  for (const [sessionId, session] of live) {
    const quiet = now - session.lastEventAt;
    if (quiet >= SESSION_EXPIRY_MS) live.delete(sessionId);
    else if (quiet >= IDLE_TIMEOUT_MS) live.set(sessionId, { ...session, state: "sleeping" });
  }
}

function updateModel(model: TrackerModel, step: TimedStep): void {
  const { tracker, live } = model;
  if (step.kind === "tick") tickModel(live, step.now);
  if (step.kind !== "event") return;
  const known = live.get(step.sessionId)?.familiarId;
  const familiarId = known ?? tracker.get(step.sessionId)?.familiarId ?? UNSEEN;
  const state = EXPECTED_STATE[step.trigger];
  live.set(step.sessionId, { familiarId, state, lastEventAt: step.now });
}

function byName(left: string, right: string): number {
  return left.localeCompare(right);
}

function expectOneFamiliarEach(model: TrackerModel): void {
  const views = model.tracker.sessions();
  const liveIds = [...model.live.keys()].toSorted(byName);
  expect(views.map((view) => view.sessionId).toSorted(byName)).toStrictEqual(liveIds);
  expect(new Set(views.map((view) => view.familiarId)).size).toBe(views.length);
  for (const view of views) {
    expect(view).toStrictEqual({ sessionId: view.sessionId, ...model.live.get(view.sessionId) });
  }
}

describe("SessionTracker", () => {
  test.prop([fc.array(stepArb, { maxLength: 60 })])(
    "Feature: hook-bridge, Property 10: One familiar per session",
    (steps) => {
      const model: TrackerModel = { tracker: new SessionTracker(), live: new Map() };
      let now = NOW;
      for (const step of steps) {
        if (step.kind === "advance") now += step.ms;
        applyStep(model.tracker, { ...step, now });
        updateModel(model, { ...step, now });
        expectOneFamiliarEach(model);
      }
    },
  );
});

describe("SessionTracker examples", () => {
  it.each<[Trigger, ActivityState]>([
    ["SessionStart", "idle"],
    ["UserPromptSubmit", "listening"],
    ["PreToolUse", "working"],
    ["PermissionRequest", "needs-you"],
    ["PostToolUse", "working"],
    ["Stop", "done"],
  ])("sets the state from the latest %s event to %s", (trigger, state) => {
    const tracker = new SessionTracker();
    tracker.record({ sessionId: "sess_a", trigger: "Stop" }, NOW);
    tracker.record({ sessionId: "sess_a", trigger }, NOW + 1);
    expect(tracker.get("sess_a")).toStrictEqual({
      sessionId: "sess_a",
      familiarId: 1,
      state,
      lastEventAt: NOW + 1,
    });
  });

  it("reports a quiet session as sleeping and removes it after the expiry timeout", () => {
    const tracker = new SessionTracker();
    tracker.record({ sessionId: "sess_a", trigger: "Stop" }, NOW);
    tracker.tick(NOW + IDLE_TIMEOUT_MS - 1);
    expect(tracker.get("sess_a")?.state).toBe("done");
    tracker.tick(NOW + IDLE_TIMEOUT_MS);
    expect(tracker.get("sess_a")?.state).toBe("sleeping");
    tracker.record({ sessionId: "sess_a", trigger: "PreToolUse" }, NOW + IDLE_TIMEOUT_MS);
    expect(tracker.get("sess_a")?.state).toBe("working");
    tracker.tick(NOW + IDLE_TIMEOUT_MS + SESSION_EXPIRY_MS);
    expect(tracker.get("sess_a")).toBeUndefined();
    expect(tracker.sessions()).toStrictEqual([]);
  });

  it("gives a different familiar to each session", () => {
    const tracker = new SessionTracker();
    tracker.record({ sessionId: "sess_a", trigger: "SessionStart" }, NOW);
    tracker.record({ sessionId: "sess_b", trigger: "SessionStart" }, NOW);
    tracker.record({ sessionId: "sess_a", trigger: "Stop" }, NOW);
    expect(tracker.sessions().map((view) => view.familiarId)).toStrictEqual([1, 2]);
  });
});
