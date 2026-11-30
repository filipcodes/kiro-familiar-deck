import { describe, expect, it, vi } from "vitest";
import { PermissionBroker, type Outcome } from "./broker.ts";
import { ANSWERED_MATCH_TTL_MS, ARM_DELAY_MS, type PermissionRequestMessage } from "./protocol.ts";

const NOW = 1_000_000;
const MATCH_KEY = "a".repeat(64);

function request(
  id: number,
  overrides: Partial<PermissionRequestMessage> = {},
): PermissionRequestMessage {
  const requestId = `00000000-0000-4000-8000-${id.toString(16).padStart(12, "0")}`;
  return {
    version: 1,
    requestId,
    sessionId: "sess_fixture",
    cwd: "/workspace",
    toolName: "execute_bash",
    toolInput: { command: "cat hello.txt" },
    permission: { capability: "shell", resource: "cat hello.txt", command: "cat hello.txt" },
    matchKey: MATCH_KEY,
    expiresAt: NOW + 59_000,
    ...overrides,
  };
}

function submitted(broker: PermissionBroker, message: PermissionRequestMessage) {
  const result = broker.submit(message, NOW);
  if (!result.ok) throw new Error(result.error);
  return result.value.outcome;
}

describe("PermissionBroker.submit and displayed", () => {
  it("shows the head of the session with the permission text unchanged", () => {
    const broker = new PermissionBroker();
    void submitted(broker, request(1));
    expect(broker.displayed("sess_fixture")).toStrictEqual({
      requestId: request(1).requestId,
      sessionId: "sess_fixture",
      toolName: "execute_bash",
      capability: "shell",
      text: "cat hello.txt",
      since: NOW,
      waiting: 1,
    });
    expect(broker.displayed("sess_other")).toBeUndefined();
  });

  it("counts the requests waiting per session and in total", () => {
    const broker = new PermissionBroker();
    for (const id of [1, 2, 3]) void submitted(broker, request(id));
    void submitted(broker, request(4, { sessionId: "sess_other" }));
    expect(broker.displayed("sess_fixture")?.waiting).toBe(3);
    expect(broker.displayed("sess_other")?.waiting).toBe(1);
    expect(broker.totalWaiting()).toBe(4);
  });

  it("rejects a request with no text to show and shows the resource when the command is blank", () => {
    const broker = new PermissionBroker();
    const blank = { capability: "shell", command: "  " };
    expect(broker.submit({ ...request(1), permission: blank }, NOW).ok).toBe(false);
    void submitted(broker, request(2, { permission: { ...blank, resource: "cat a.txt" } }));
    expect(broker.displayed("sess_fixture")?.text).toBe("cat a.txt");
  });

  it("rejects an invalid request and a duplicate pending requestId", () => {
    const broker = new PermissionBroker();
    expect(broker.submit({ ...request(1), permission: { capability: "shell" } }, NOW).ok).toBe(
      false,
    );
    void submitted(broker, request(1));
    expect(broker.submit(request(1), NOW)).toStrictEqual({
      ok: false,
      error: "duplicate requestId",
    });
  });

  it("expires a request that is already past its expiry time", async () => {
    const broker = new PermissionBroker();
    await expect(submitted(broker, request(1, { expiresAt: NOW }))).resolves.toBe("expired");
    expect(broker.displayed("sess_fixture")).toBeUndefined();
  });
});

describe("PermissionBroker.press", () => {
  it("ignores a press before the Arm_Delay and counts it after", async () => {
    const broker = new PermissionBroker();
    const outcome = submitted(broker, request(1));
    const press = { requestId: request(1).requestId, action: "approve" } as const;
    expect(broker.press(press, NOW + ARM_DELAY_MS - 1)).toBe(false);
    expect(broker.press(press, NOW + ARM_DELAY_MS)).toBe(true);
    await expect(outcome).resolves.toBe("allow");
    expect(broker.press(press, NOW + ARM_DELAY_MS)).toBe(false);
  });

  it("denies on a deny press and ignores presses on a request that is not displayed", async () => {
    const broker = new PermissionBroker();
    const first = submitted(broker, request(1));
    const second = submitted(broker, request(2));
    const later = NOW + ARM_DELAY_MS;
    expect(broker.press({ requestId: request(2).requestId, action: "approve" }, later)).toBe(false);
    expect(broker.press({ requestId: request(1).requestId, action: "deny" }, later)).toBe(true);
    await expect(first).resolves.toBe("deny");
    expect(broker.displayed("sess_fixture")?.since).toBe(later);
    expect(broker.press({ requestId: request(2).requestId, action: "approve" }, later)).toBe(false);
    expect(
      broker.press({ requestId: request(2).requestId, action: "approve" }, later + ARM_DELAY_MS),
    ).toBe(true);
    await expect(second).resolves.toBe("allow");
  });

  it("ignores a press after the expiry time", () => {
    const broker = new PermissionBroker();
    void submitted(broker, request(1, { expiresAt: NOW + ARM_DELAY_MS }));
    expect(
      broker.press({ requestId: request(1).requestId, action: "approve" }, NOW + ARM_DELAY_MS),
    ).toBe(false);
  });
});

describe("PermissionBroker withdrawal and expiry", () => {
  it("withdraws the oldest request with the same session and Match_Key", async () => {
    const broker = new PermissionBroker();
    const outcomes: Promise<Outcome>[] = [1, 2].map((id) => submitted(broker, request(id)));
    const match = { sessionId: "sess_fixture", matchKey: MATCH_KEY };
    expect(broker.withdrawByMatch({ ...match, sessionId: "sess_other" }, NOW)).toBe(false);
    expect(broker.withdrawByMatch(match, NOW)).toBe(true);
    await expect(outcomes[0]).resolves.toBe("withdrawn");
    expect(broker.displayed("sess_fixture")?.requestId).toBe(request(2).requestId);
  });

  it("expires requests on tick", async () => {
    const broker = new PermissionBroker();
    const outcome = submitted(broker, request(1, { expiresAt: NOW + 10 }));
    broker.tick(NOW + 9);
    expect(broker.displayed("sess_fixture")).toBeDefined();
    broker.tick(NOW + 10);
    await expect(outcome).resolves.toBe("expired");
    expect(broker.displayed("sess_fixture")).toBeUndefined();
  });
});

describe("PermissionBroker answered calls", () => {
  it("lets the PostToolUse of an answered call leave an identical pending call on the deck", async () => {
    const broker = new PermissionBroker();
    const first = submitted(broker, request(1));
    const second = submitted(broker, request(2));
    const match = { sessionId: "sess_fixture", matchKey: MATCH_KEY };
    const later = NOW + ARM_DELAY_MS;
    expect(broker.press({ requestId: request(1).requestId, action: "approve" }, later)).toBe(true);
    await expect(first).resolves.toBe("allow");
    expect(broker.withdrawByMatch(match, later + 1)).toBe(false);
    expect(broker.displayed("sess_fixture")?.requestId).toBe(request(2).requestId);
    expect(broker.withdrawByMatch(match, later + 2)).toBe(true);
    await expect(second).resolves.toBe("withdrawn");
  });

  it("forgets an answered call after its TTL", () => {
    const broker = new PermissionBroker();
    void submitted(broker, request(1));
    broker.press({ requestId: request(1).requestId, action: "deny" }, NOW + ARM_DELAY_MS);
    const pending = broker.submit(request(2, { expiresAt: NOW + 3_600_000 }), NOW + ARM_DELAY_MS);
    expect(pending.ok).toBe(true);
    const match = { sessionId: "sess_fixture", matchKey: MATCH_KEY };
    expect(broker.withdrawByMatch(match, NOW + ARM_DELAY_MS + ANSWERED_MATCH_TTL_MS)).toBe(true);
  });
});

describe("PermissionBroker listeners", () => {
  it("notifies listeners on every change until they unsubscribe", () => {
    const broker = new PermissionBroker();
    const listener = vi.fn<() => void>();
    const unsubscribe = broker.onChange(listener);
    void submitted(broker, request(1));
    broker.press({ requestId: request(1).requestId, action: "deny" }, NOW + ARM_DELAY_MS);
    broker.tick(NOW + ARM_DELAY_MS);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    void submitted(broker, request(2));
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("catches and reports a throwing listener, and still notifies the others", async () => {
    const onListenerError = vi.fn<(error: unknown) => void>(() => {
      throw new Error("reporter failed too");
    });
    const broker = new PermissionBroker({ onListenerError });
    const healthy = vi.fn<() => void>();
    broker.onChange(() => {
      throw new Error("render failed");
    });
    broker.onChange(healthy);
    const outcome = submitted(broker, request(1));
    expect(onListenerError).toHaveBeenCalledTimes(1);
    expect(healthy).toHaveBeenCalledTimes(1);
    expect(broker.press({ requestId: request(1).requestId, action: "deny" }, NOW + 500)).toBe(true);
    await expect(outcome).resolves.toBe("deny");
  });
});
