// @effect-diagnostics nodeBuiltinImport:off globalFetch:off - Standalone Node gateway and its socket integration tests run outside the application Effect runtime.
import * as NodeFSP from "node:fs/promises";
import * as NodeNet from "node:net";
import * as NodePath from "node:path";
import { expect, it } from "vitest";
import { createHerdrGateway } from "./herdrGateway.ts";

async function fixture() {
  const stack = new AsyncDisposableStack();
  try {
    const directory = await NodeFSP.mkdtemp("/tmp/t3-herdr-");
    stack.defer(() => NodeFSP.rm(directory, { recursive: true, force: true }));
    const socketPath = NodePath.join(directory, "herdr.sock");
    const state = {
      prompts: 0,
      loseReply: false,
      terminal: 17,
      status: "idle",
      malformedRead: false,
      coreError: false,
    };
    const socket = NodeNet.createServer((connection) => {
      let buffer = "";
      connection.on("data", (chunk) => {
        buffer += chunk.toString();
        if (!buffer.includes("\n")) return;
        const request = JSON.parse(buffer) as {
          id: string;
          jsonrpc?: string;
          method: string;
          params: Record<string, unknown>;
        };
        if (request.jsonrpc !== "2.0") {
          connection.end(
            `${JSON.stringify({ jsonrpc: "2.0", id: request.id, error: { code: -32600, message: "Invalid JSON-RPC request" } })}\n`,
          );
          return;
        }
        const terminal = {
          address: "t1",
          created_ms: 123,
          pid: 12,
          foreground: { pid: state.terminal },
          state: "live",
          status: { app: "codex", state: state.status },
          title: "当前开发会话",
          labels: { where: "t3code / 1" },
        };
        let result: object;
        if (request.method === "terminal.list") {
          result = {
            terminals: [
              terminal,
              { ...terminal, address: "t2", status: null },
              { ...terminal, address: "remote/t9" },
            ],
            machines: [
              { name: "remote", state: "connected" },
              {
                name: "offline",
                state: "unreachable",
                why: "SSH disconnected",
              },
            ],
          };
        } else if (request.method === "terminal.get") {
          result = {
            ...terminal,
            address: request.params.terminal,
            ...(request.params.terminal === "t2" ? { status: null } : {}),
          };
        } else if (request.method === "terminal.read") {
          expect(["t1", "t2", "remote/t9"]).toContain(request.params.terminal);
          expect(request.params.lines).toBe(0);
          result = {
            text: state.malformedRead ? null : "中文输出",
            complete: true,
            how: "screen",
          };
        } else if (request.method === "terminal.send") {
          expect(request.params.terminal).toBe("t1");
          expect(request.params.force).toBeUndefined();
          expect(request.params.if).toBe(
            state.status === "idle" ? "idle" : undefined,
          );
          if (state.coreError) {
            connection.end(
              `${JSON.stringify({ jsonrpc: "2.0", id: request.id, error: { code: -32000, message: "Agent is blocked", data: { kind: "blocked" } } })}\n`,
            );
            return;
          }
          state.prompts++;
          if (state.loseReply) {
            connection.end();
            return;
          }
          result = { turn: 1, status: state.status, started: true };
        } else {
          connection.end(
            `${JSON.stringify({ jsonrpc: "2.0", id: request.id, error: { code: -32601, message: "Method not found" } })}\n`,
          );
          return;
        }
        const reply = Buffer.from(
          `${JSON.stringify({ jsonrpc: "2.0", id: request.id, result })}\n`,
        );
        connection.write(reply.subarray(0, reply.length - 3));
        connection.write(reply.subarray(reply.length - 3));
      });
    });
    await new Promise<void>((resolve, reject) => {
      socket.once("error", reject);
      socket.listen(socketPath, resolve);
    });
    stack.use(socket);
    const token = "test-token-".repeat(4);
    const gateway = createHerdrGateway({ socketPath, token });
    await new Promise<void>((resolve, reject) => {
      gateway.once("error", reject);
      gateway.listen(0, "127.0.0.1", resolve);
    });
    stack.use(gateway);
    const address = gateway.address();
    if (!address || typeof address === "string")
      throw new Error("Missing port");
    const call = (path: string, body?: object, authenticated = true) =>
      fetch(`http://127.0.0.1:${address.port}${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          ...(authenticated ? { Authorization: `Bearer ${token}` } : {}),
          "Content-Type": "application/json",
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    const snapshot = (await (await call("/api/herdr/agents")).json()) as {
      gateway_id: string;
      agents?: { terminal_id: string }[];
    };
    const prompt = {
      gateway_id: snapshot.gateway_id,
      request_id: "request-1",
      pane_id: "t1",
      terminal_id: snapshot.agents?.[0]?.terminal_id ?? "missing-terminal",
      text: "检查进度",
    };
    return {
      state,
      call,
      prompt,
      [Symbol.asyncDispose]: () => stack.disposeAsync(),
    };
  } catch (error) {
    await stack.disposeAsync();
    throw error;
  }
}

it("authenticates access and projects live Herdr Core agents and terminal output", async () => {
  await using test = await fixture();
  expect((await test.call("/api/herdr/agents", undefined, false)).status).toBe(
    401,
  );
  const snapshot = await (await test.call("/api/herdr/agents")).json();
  expect(snapshot).toMatchObject({
    machines: [
      { name: "remote", state: "connected", why: null },
      { name: "offline", state: "unreachable", why: "SSH disconnected" },
    ],
    agents: [
      {
        pane_id: "t1",
        terminal_id: expect.any(String),
        agent_status: "idle",
        agent: "codex",
        name: "t3code / 1",
        title: "当前开发会话",
      },
      { pane_id: "t2", agent: null, agent_status: "unknown" },
      { pane_id: "remote/t9", agent: "codex" },
    ],
  });
  for (const terminal of snapshot.agents) {
    expect(
      await (
        await test.call(
          `/api/herdr/output?${new URLSearchParams({ pane_id: terminal.pane_id, terminal_id: terminal.terminal_id })}`,
        )
      ).json(),
    ).toEqual({ text: "中文输出" });
  }
  expect(
    await (
      await test.call(
        `/api/herdr/output?pane_id=t1&terminal_id=${test.prompt.terminal_id}`,
      )
    ).json(),
  ).toEqual({ text: "中文输出" });
  test.state.malformedRead = true;
  expect(
    (
      await test.call(
        `/api/herdr/output?pane_id=t1&terminal_id=${test.prompt.terminal_id}`,
      )
    ).status,
  ).toBe(502);
  expect((await test.call("/api/herdr/server.stop", {})).status).toBe(404);
});

it("deduplicates concurrent prompts and never replays an uncertain socket submission", async () => {
  await using test = await fixture();
  const replies = await Promise.all([
    test.call("/api/herdr/prompt", test.prompt),
    test.call("/api/herdr/prompt", test.prompt),
  ]);
  expect(replies.map((reply) => reply.status)).toEqual([200, 200]);
  expect(test.state.prompts).toBe(1);
  expect(
    (
      await test.call("/api/herdr/prompt", {
        ...test.prompt,
        text: "另一条消息",
      })
    ).status,
  ).toBe(409);
  test.state.loseReply = true;
  const uncertain = { ...test.prompt, request_id: "request-2" };
  expect((await test.call("/api/herdr/prompt", uncertain)).status).toBe(502);
  expect((await test.call("/api/herdr/prompt", uncertain)).status).toBe(502);
  expect(test.state.prompts).toBe(2);
  test.state.loseReply = false;
  test.state.status = "done";
  expect(
    (
      await test.call("/api/herdr/prompt", {
        ...test.prompt,
        request_id: "request-3",
      })
    ).status,
  ).toBe(200);
  test.state.coreError = true;
  expect(
    (
      await test.call("/api/herdr/prompt", {
        ...test.prompt,
        request_id: "request-4",
      })
    ).status,
  ).toBe(409);
  expect(test.state.prompts).toBe(3);
});

it("rejects restarted gateways, replaced terminals and blocked agents before sending input", async () => {
  await using test = await fixture();
  expect(
    (
      await test.call("/api/herdr/prompt", {
        ...test.prompt,
        gateway_id: "old-gateway",
      })
    ).status,
  ).toBe(409);
  test.state.terminal = 18;
  expect((await test.call("/api/herdr/prompt", test.prompt)).status).toBe(409);
  test.state.terminal = 17;
  test.state.status = "blocked";
  expect(
    (
      await test.call("/api/herdr/prompt", {
        ...test.prompt,
        request_id: "request-2",
      })
    ).status,
  ).toBe(409);
  expect(test.state.prompts).toBe(0);
});
