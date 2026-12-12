import { expect, it, vi } from "vitest";
import { HerdrController } from "./controller.ts";
import {
  HerdrClient,
  normalizeHerdrOrigin,
  type HerdrFetch,
} from "./client.ts";

it.each([
  ["http://100.80.10.20:8787", true],
  ["http://100.64.0.1", true],
  ["http://100.127.255.255", true],
  ["http://100.128.0.1", false],
  ["http://100.90.attacker.com", false],
  ["http://100.63.0.1", false],
  ["http://example.com", false],
  ["https://agent.example.com", true],
  ["https://user:secret@example.com", false],
  ["http://100.80.10.20/api", false],
])(
  "limits plain HTTP to the overlay and local addresses: %s",
  (address, allowed) => {
    if (allowed) expect(normalizeHerdrOrigin(address)).toBe(address);
    else expect(() => normalizeHerdrOrigin(address)).toThrow();
  },
);

it.each([
  ["timeout", false],
  ["caller", false],
  ["timeout", true],
] as const)(
  "distinguishes %s cancellation and clears the deadline (write: %s)",
  async (source, write) => {
    vi.useFakeTimers();
    try {
      const cancellation = new Error("Fetch request has been canceled");
      const fetcher: HerdrFetch = (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          if (signal.aborted) reject(cancellation);
          else
            signal.addEventListener("abort", () => reject(cancellation), {
              once: true,
            });
        });
      const client = new HerdrClient(
        { origin: "http://100.80.10.20:8787", token: "device-token" },
        fetcher,
      );
      const controller = new AbortController();
      const result = (
        write
          ? client.prompt(
              {
                gateway_id: "g",
                request_id: "r",
                pane_id: "t1",
                terminal_id: "terminal",
                text: "hello",
              },
              controller.signal,
            )
          : client.agents(controller.signal)
      ).catch((error: unknown) => error);
      if (write) {
        await vi.advanceTimersByTimeAsync(15_000);
        expect(vi.getTimerCount()).toBe(1);
      }
      if (source === "timeout")
        await vi.advanceTimersByTimeAsync(write ? 75_000 : 15_000);
      else controller.abort();
      if (source === "timeout") {
        expect(await result).toMatchObject({
          name: "TimeoutError",
          cause: cancellation,
        });
      } else {
        expect(await result).toBe(cancellation);
      }
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  },
);

function storage() {
  const values = new Map<string, string>();
  return {
    values,
    read: async (key: string) => values.get(key) ?? null,
    write: async (key: string, value: string) => {
      values.set(key, value);
    },
    remove: async (key: string) => {
      values.delete(key);
    },
  };
}

function fixture() {
  const agent = {
    pane_id: "w1:p1",
    terminal_id: "terminal-1",
    agent: "codex",
    name: null,
    title: null,
    agent_status: "idle",
  };
  const secrets = storage();
  const data = storage();
  const state = {
    submissions: 0,
    screen: "输出",
    older: "",
    beforeHistory: async () => {},
    loseReply: false,
    failSave: false,
    gateway: "gateway-1",
    supportsInput: true,
    refuse: false,
    dialog: {
      id: "dialog-a",
      family: "permission",
      question: "Proceed?",
      subject: "echo test",
      options: [
        { id: "0", label: "Yes" },
        { id: "1", label: "No" },
      ],
    } as import("./contracts.ts").HerdrDialog | null,
  };
  const fetcher: HerdrFetch = async (url, init) => {
    if (
      ["/prompt", "/input", "/keys", "/answer"].some((path) =>
        url.endsWith(path),
      )
    ) {
      state.submissions++;
      if (state.loseReply) throw new Error("Lost reply");
      if (state.refuse)
        return {
          ok: false,
          status: 409,
          url,
          json: async () => ({ error: "Terminal changed", submitted: false }),
        };
      return {
        ok: true,
        status: 200,
        url,
        json: async () => ({ submitted: true }),
      };
    }
    expect(init.headers.Authorization).toBe("Bearer device-token");
    const history = new URL(url).searchParams.has("history_lines");
    if (history) await state.beforeHistory();
    return {
      ok: true,
      status: 200,
      url,
      json: async () =>
        url.includes("/output?")
          ? {
              text: (history ? state.older : "") + state.screen,
              ...(state.dialog ? { dialog: state.dialog } : {}),
            }
          : {
              protocol: "t3-herdr-v1",
              gateway_id: state.gateway,
              ...(state.supportsInput
                ? {
                    capabilities: [
                      "terminal-input-v1",
                      "touch-dialog-v1",
                      "terminal-history-v1",
                    ],
                  }
                : {}),
              agents: [agent],
            },
    };
  };
  const ports = {
    fetch: fetcher,
    secrets,
    data: {
      ...data,
      write: async (key: string, value: string) => {
        if (state.failSave) throw new Error("Full disk");
        await data.write(key, value);
      },
    },
    newID: () => "request-1",
  };
  return { ports, state };
}

it("retains an uncertain submission across restart without automatically resending it", async () => {
  const test = fixture();
  const first = new HerdrController(test.ports);
  await first.connect(
    "http://100.80.10.20:8787",
    "device-token",
    new AbortController().signal,
  );
  test.state.loseReply = true;
  expect(await first.send("检查进度", new AbortController().signal)).toBe(
    false,
  );
  const restarted = new HerdrController(test.ports);
  await restarted.load();
  await restarted.sync(new AbortController().signal);
  expect(restarted.getSnapshot().pending).toBe(true);
  expect(await restarted.send("检查进度", new AbortController().signal)).toBe(
    false,
  );
  expect(test.state.submissions).toBe(1);
  await restarted.acknowledge();
  expect(restarted.getSnapshot().pending).toBe(false);
  expect(test.state.submissions).toBe(1);
});

it("requires a fresh screen between manual key actions and never replays uncertain keys", async () => {
  const test = fixture();
  const controller = new HerdrController(test.ports);
  await controller.connect(
    "http://100.80.10.20:8787",
    "device-token",
    new AbortController().signal,
  );
  await controller.sync(new AbortController().signal);
  expect(await controller.keys(["down"], new AbortController().signal)).toBe(
    true,
  );
  expect(await controller.keys(["enter"], new AbortController().signal)).toBe(
    false,
  );
  expect(test.state.submissions).toBe(1);
  await controller.sync(new AbortController().signal);
  expect(await controller.keys(["enter"], new AbortController().signal)).toBe(
    true,
  );
  await controller.sync(new AbortController().signal);
  test.state.loseReply = true;
  expect(await controller.keys(["esc"], new AbortController().signal)).toBe(
    false,
  );
  const restored = new HerdrController(test.ports);
  await restored.load();
  await restored.sync(new AbortController().signal);
  expect(restored.getSnapshot().pending).toBe(true);
  expect(await restored.keys(["enter"], new AbortController().signal)).toBe(
    false,
  );
  expect(test.state.submissions).toBe(3);
});

it("clears a pending marker after an explicit non-delivery and rejects unsupported terminal input locally", async () => {
  const test = fixture();
  const controller = new HerdrController(test.ports);
  await controller.connect(
    "http://100.80.10.20:8787",
    "device-token",
    new AbortController().signal,
  );
  test.state.refuse = true;
  expect(await controller.send("hello", new AbortController().signal)).toBe(
    false,
  );
  expect(controller.getSnapshot().pending).toBe(false);
  test.state.supportsInput = false;
  await controller.sync(new AbortController().signal);
  expect(await controller.keys(["enter"], new AbortController().signal)).toBe(
    false,
  );
  expect(controller.getSnapshot().error).toMatch(/更新网关/);
  expect(test.state.submissions).toBe(1);
});

it("does not send terminal input if the pending marker cannot be saved", async () => {
  const test = fixture();
  const controller = new HerdrController(test.ports);
  await controller.connect(
    "http://100.80.10.20:8787",
    "device-token",
    new AbortController().signal,
  );
  test.state.failSave = true;
  expect(await controller.send("检查进度", new AbortController().signal)).toBe(
    false,
  );
  expect(test.state.submissions).toBe(0);
});

it("answers only the currently displayed dialog and clears it when switching sessions", async () => {
  const test = fixture();
  const controller = new HerdrController(test.ports);
  await controller.connect(
    "http://100.80.10.20:8787",
    "device-token",
    new AbortController().signal,
  );
  await controller.sync(new AbortController().signal);
  expect(
    await controller.answer("old-dialog", "0", new AbortController().signal),
  ).toBe(false);
  expect(
    await controller.answer(
      "dialog-a",
      "missing",
      new AbortController().signal,
    ),
  ).toBe(false);
  expect(test.state.submissions).toBe(0);
  expect(
    await controller.answer("dialog-a", "1", new AbortController().signal),
  ).toBe(true);
  expect(
    await controller.answer("dialog-a", "1", new AbortController().signal),
  ).toBe(false);
  await controller.sync(new AbortController().signal);
  controller.select(null);
  expect(controller.getSnapshot().dialog).toBeNull();
  expect(
    await controller.answer("dialog-a", "1", new AbortController().signal),
  ).toBe(false);
  expect(test.state.submissions).toBe(1);
});

it("keeps history read-only, polls live output and requires a fresh screen before resuming input", async () => {
  const test = fixture();
  const c = new HerdrController(test.ports);
  const signal = new AbortController().signal;
  await c.connect("http://100.80.10.20:8787", "device-token", signal);
  await c.sync(signal);
  expect(await c.readHistory(200, signal)).toBe(true);
  expect(c.getSnapshot().history).toBe("输出");
  test.state.screen = "进度已更新";
  await c.sync(signal);
  expect(c.getSnapshot()).toMatchObject({
    history: "输出",
    output: "进度已更新",
    historyChanged: true,
    inputReady: false,
  });
  expect(await c.answer("dialog-a", "1", signal)).toBe(false);
  expect(await c.keys(["enter"], signal)).toBe(false);
  expect(await c.send("do work", signal)).toBe(false);
  expect(test.state.submissions).toBe(0);
  c.returnToLive();
  expect(await c.keys(["enter"], signal)).toBe(false);
  await c.sync(signal);
  expect(await c.keys(["enter"], signal)).toBe(true);
});

async function activeSession() {
  const test = fixture();
  const c = new HerdrController(test.ports);
  const signal = new AbortController().signal;
  await c.connect("http://100.80.10.20:8787", "device-token", signal);
  await c.sync(signal);
  return { c, signal, state: test.state };
}

it("warms scrollback once without replacing the live dialog or locking input", async () => {
  const { c, signal, state } = await activeSession();
  state.older = "one\ntwo\n";
  state.dialog = null;
  await c.prefetchHistory(signal);
  expect(c.getSnapshot()).toMatchObject({
    context: state.older,
    history: null,
    output: "输出",
    inputReady: true,
    dialog: { id: "dialog-a" },
  });
  c.holdOutput();
  expect(c.getSnapshot().history).toBe("one\ntwo\n输出");
  state.older = "zero\none\ntwo\n";
  await c.readHistory(500, signal);
  expect(c.getSnapshot().history).toBe("zero\none\ntwo\n输出");
  state.screen = "new frame";
  await c.sync(signal);
  expect(c.getSnapshot().history).toBe("zero\none\ntwo\n输出");
  c.returnToLive();
  expect(c.getSnapshot()).toMatchObject({
    output: state.screen,
    history: null,
    context: "",
    historyChanged: false,
  });
});

it("keeps late history responses out of live output and other sessions", async () => {
  const { c, signal, state } = await activeSession();
  const wait = Promise.withResolvers<void>();
  state.older = "older\n";
  state.beforeHistory = () => wait.promise;
  const read = c.readHistory(200, signal);
  c.returnToLive();
  const warm = c.prefetchHistory(signal);
  c.select(null);
  wait.resolve();
  expect(await read).toBe(false);
  await warm;
  expect(c.getSnapshot()).toMatchObject({
    selected: null,
    history: null,
    context: "",
    loadingHistory: false,
  });
});

it("keeps live polling independent of errors and unalignable captures", async () => {
  const { c, signal, state } = await activeSession();
  state.beforeHistory = async () => {
    throw new Error("timeout");
  };
  await c.prefetchHistory(signal);
  expect(c.getSnapshot()).toMatchObject({
    phase: "ready",
    inputReady: true,
    error: null,
  });
  expect(await c.readHistory(200, signal)).toBe(false);
  expect(c.getSnapshot().historyError).toMatch(/重试/);
  state.beforeHistory = async () => {};
  state.screen = "different terminal screen";
  expect(await c.readHistory(200, signal)).toBe(false);
  await c.sync(signal);
  expect(c.getSnapshot()).toMatchObject({
    history: "输出",
    output: state.screen,
    phase: "ready",
    busy: false,
    loadingHistory: false,
  });
  c.returnToLive();
  expect(c.getSnapshot().historyError).toBeNull();
});

it("discards old scrollback on gateway replacement even for a reused terminal id", async () => {
  const { c, signal, state } = await activeSession();
  state.older = "older\n";
  await c.prefetchHistory(signal);
  c.holdOutput();
  state.gateway = "replacement";
  await c.sync(signal);
  expect(c.getSnapshot()).toMatchObject({
    history: null,
    context: "",
    historyLines: 0,
  });
});
