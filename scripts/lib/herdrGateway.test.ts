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
      output: "中文输出",
      turn: 1,
      malformedRead: false,
      coreError: false,
      keys: [] as { terminal: string; keys: string[] }[],
      interactiveInputs: 0,
      readHistory: [] as number[],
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
          turn: state.turn,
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
          state.readHistory.push(request.params.lines as number);
          result = {
            text: state.malformedRead
              ? null
              : (Number(request.params.lines) > 0 ? "历史记录\n" : "") +
                state.output,
            complete: true,
            how: "screen",
          };
        } else if (request.method === "terminal.send") {
          expect(["t1", "t2", "remote/t9"]).toContain(request.params.terminal);
          if (request.params.force === true) {
            expect(state.status).toBe("blocked");
            state.interactiveInputs++;
          } else {
            expect(request.params.force).toBeUndefined();
            expect(request.params.if).toBe(
              request.params.terminal !== "t2" && state.status === "idle"
                ? "idle"
                : undefined,
            );
          }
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
        } else if (request.method === "terminal.keys") {
          state.keys.push(
            request.params as { terminal: string; keys: string[] },
          );
          if (state.loseReply) {
            connection.end();
            return;
          }
          result = { turn: 1, status: state.status };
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

it("delivers manual dialog keys and interactive text to the selected local or remote terminal", async () => {
  await using test = await fixture();
  test.state.status = "blocked";
  const snapshot = await (await test.call("/api/herdr/agents")).json();
  expect(snapshot.capabilities).toContain("terminal-input-v1");
  const remote = snapshot.agents.find(
    (agent: { pane_id: string }) => agent.pane_id === "remote/t9",
  );
  const request = {
    gateway_id: snapshot.gateway_id,
    request_id: "key-1",
    pane_id: remote.pane_id,
    terminal_id: remote.terminal_id,
    keys: ["down"],
  };
  expect((await test.call("/api/herdr/keys", request)).status).toBe(200);
  expect(
    (
      await test.call("/api/herdr/keys", {
        ...request,
        request_id: "key-2",
        keys: ["enter"],
      })
    ).status,
  ).toBe(200);
  expect(test.state.keys).toEqual([
    { terminal: "remote/t9", keys: ["down"] },
    { terminal: "remote/t9", keys: ["enter"] },
  ]);
  expect((await test.call("/api/herdr/prompt", test.prompt)).status).toBe(409);
  expect(
    (
      await test.call("/api/herdr/input", {
        ...test.prompt,
        request_id: "answer-1",
        text: "yes",
      })
    ).status,
  ).toBe(200);
  expect(test.state.interactiveInputs).toBe(1);
  const shell = snapshot.agents.find(
    (agent: { pane_id: string }) => agent.pane_id === "t2",
  );
  expect(
    (
      await test.call("/api/herdr/input", {
        ...test.prompt,
        request_id: "shell-1",
        pane_id: shell.pane_id,
        terminal_id: shell.terminal_id,
        text: "echo hello",
      })
    ).status,
  ).toBe(200);
});

it("deduplicates dialog keys and refuses stale recipients before delivering any key", async () => {
  await using test = await fixture();
  const request = { ...test.prompt, keys: ["enter"] };
  expect((await test.call("/api/herdr/keys", request, false)).status).toBe(401);
  expect(
    (await test.call("/api/herdr/keys", { ...request, gateway_id: "old" }))
      .status,
  ).toBe(409);
  test.state.terminal++;
  const stale = await test.call("/api/herdr/keys", request);
  expect(stale.status).toBe(409);
  expect(await stale.json()).toMatchObject({ submitted: false });
  expect(test.state.keys).toEqual([]);
  test.state.terminal--;
  const valid = { ...request, request_id: "valid-1" };
  const replies = await Promise.all([
    test.call("/api/herdr/keys", valid),
    test.call("/api/herdr/keys", valid),
  ]);
  expect(replies.map((reply) => reply.status)).toEqual([200, 200]);
  expect(test.state.keys).toHaveLength(1);
  expect(
    (await test.call("/api/herdr/keys", { ...valid, keys: ["esc"] })).status,
  ).toBe(409);
  expect(
    (
      await test.call("/api/herdr/keys", {
        ...valid,
        request_id: "invalid",
        keys: ["invalid-key"],
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await test.call("/api/herdr/keys", {
        ...valid,
        request_id: "empty",
        keys: [],
      })
    ).status,
  ).toBe(400);
  test.state.loseReply = true;
  const uncertain = { ...request, request_id: "lost-1" };
  expect((await test.call("/api/herdr/keys", uncertain)).status).toBe(502);
  expect((await test.call("/api/herdr/keys", uncertain)).status).toBe(502);
  expect(test.state.keys).toHaveLength(2);
});

it("binds a touch answer to the freshly read prompt, deduplicates taps, and preserves remote addresses", async () => {
  await using test = await fixture();
  test.state.status = "blocked";
  test.state.output = await NodeFSP.readFile(
    new URL(
      "../../src/herdr/fixtures/codex--approval-exec.txt",
      import.meta.url,
    ),
    "utf8",
  );
  const agents = (await (await test.call("/api/herdr/agents")).json()).agents;
  const remote = agents.find(
    (a: { pane_id: string }) => a.pane_id === "remote/t9",
  );
  const output = async () =>
    await (
      await test.call(
        `/api/herdr/output?${new URLSearchParams({ pane_id: remote.pane_id, terminal_id: remote.terminal_id })}`,
      )
    ).json();
  const shown = await output();
  expect(shown.dialog.options.map((o: { label: string }) => o.label)).toEqual([
    "Yes, proceed",
    "No, and tell Codex what to do differently",
  ]);
  const answer = {
    ...test.prompt,
    pane_id: remote.pane_id,
    terminal_id: remote.terminal_id,
    dialog_id: shown.dialog.id,
    option_id: shown.dialog.options[1].id,
  };
  test.state.output = test.state.output.replaceAll(
    "touch /tmp/collie-codex-probe.txt",
    "touch /tmp/a-different-file.txt",
  );
  const stale = await test.call("/api/herdr/answer", answer);
  expect(stale.status).toBe(409);
  expect(await stale.json()).toMatchObject({ submitted: false });
  expect(test.state.keys).toEqual([]);
  test.state.output = test.state.output.replaceAll(
    "touch /tmp/a-different-file.txt",
    "touch /tmp/collie-codex-probe.txt",
  );
  const fresh = { ...answer, request_id: "touch-answer-2" };
  const replies = await Promise.all([
    test.call("/api/herdr/answer", fresh),
    test.call("/api/herdr/answer", fresh),
  ]);
  expect(replies.map((r) => r.status)).toEqual([200, 200]);
  expect(test.state.keys).toEqual([{ terminal: "remote/t9", keys: ["3"] }]);
  expect(
    (
      await test.call("/api/herdr/answer", {
        ...fresh,
        request_id: "double-tap",
      })
    ).status,
  ).toBe(409);
  test.state.turn++;
  const next = await output();
  expect(next.dialog.id).not.toBe(shown.dialog.id);
  test.state.loseReply = true;
  const uncertain = {
    ...fresh,
    request_id: "lost-touch-reply",
    dialog_id: next.dialog.id,
  };
  expect((await test.call("/api/herdr/answer", uncertain)).status).toBe(502);
  expect((await test.call("/api/herdr/answer", uncertain)).status).toBe(502);
  expect(test.state.keys).toHaveLength(2);
});

it("reads bounded history on demand and never exposes actionable dialogs from a history snapshot", async () => {
  await using test = await fixture();
  test.state.status = "blocked";
  test.state.output = await NodeFSP.readFile(
    new URL(
      "../../src/herdr/fixtures/codex--approval-exec.txt",
      import.meta.url,
    ),
    "utf8",
  );
  const query = new URLSearchParams({
    pane_id: test.prompt.pane_id,
    terminal_id: test.prompt.terminal_id,
    history_lines: "200",
  });
  const response = await test.call(`/api/herdr/output?${query}`);
  expect(response.status).toBe(200);
  const output = await response.json();
  expect(output.text.startsWith("历史记录\n")).toBe(true);
  expect(output.dialog).toBeUndefined();
  expect(test.state.readHistory).toEqual([200]);
  for (const value of ["-1", "1001", "abc"]) {
    query.set("history_lines", value);
    expect((await test.call(`/api/herdr/output?${query}`)).status).toBe(400);
  }
  expect(test.state.keys).toEqual([]);
});
