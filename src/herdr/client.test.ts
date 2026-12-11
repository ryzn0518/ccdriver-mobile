import { expect, it, vi } from "vitest";
import { HerdrController } from "./controller.ts";
import {
  HerdrClient,
  normalizeHerdrOrigin,
  type HerdrFetch,
} from "./client.ts";

it.each([
  ["http://100.90.214.15:8787", true],
  ["http://100.64.0.1", true],
  ["http://100.127.255.255", true],
  ["http://100.128.0.1", false],
  ["http://100.90.attacker.com", false],
  ["http://100.63.0.1", false],
  ["http://example.com", false],
  ["https://agent.example.com", true],
  ["https://user:secret@example.com", false],
  ["http://100.90.214.15/api", false],
])(
  "limits plain HTTP to the overlay and local addresses: %s",
  (address, allowed) => {
    if (allowed) expect(normalizeHerdrOrigin(address)).toBe(address);
    else expect(() => normalizeHerdrOrigin(address)).toThrow();
  },
);

it.each(["timeout", "caller"] as const)(
  "distinguishes %s cancellation and clears the deadline",
  async (source) => {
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
        { origin: "http://100.90.214.15:8787", token: "device-token" },
        fetcher,
      );
      const controller = new AbortController();
      const result = client
        .agents(controller.signal)
        .catch((error: unknown) => error);
      if (source === "timeout") await vi.advanceTimersByTimeAsync(15_000);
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
    loseReply: false,
    failSave: false,
    gateway: "gateway-1",
  };
  const fetcher: HerdrFetch = async (url, init) => {
    if (url.endsWith("/prompt")) {
      state.submissions++;
      if (state.loseReply) throw new Error("Lost reply");
      return {
        ok: true,
        status: 200,
        url,
        json: async () => ({ submitted: true }),
      };
    }
    expect(init.headers.Authorization).toBe("Bearer device-token");
    return {
      ok: true,
      status: 200,
      url,
      json: async () =>
        url.includes("/output?")
          ? { text: "输出" }
          : {
              protocol: "t3-herdr-v1",
              gateway_id: state.gateway,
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
    "http://100.90.214.15:8787",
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

it("does not send terminal input if the pending marker cannot be saved", async () => {
  const test = fixture();
  const controller = new HerdrController(test.ports);
  await controller.connect(
    "http://100.90.214.15:8787",
    "device-token",
    new AbortController().signal,
  );
  test.state.failSave = true;
  expect(await controller.send("检查进度", new AbortController().signal)).toBe(
    false,
  );
  expect(test.state.submissions).toBe(0);
});
