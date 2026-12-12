// @effect-diagnostics nodeBuiltinImport:off - Standalone Node gateway and its socket integration tests run outside the application Effect runtime.
import * as NodeCrypto from "node:crypto";
import * as NodeHttp from "node:http";
import * as NodeNet from "node:net";
import * as Schema from "effect/Schema";
import {
  HerdrAgent,
  HerdrPrompt,
  HerdrKeys,
  HerdrAnswer,
} from "../../src/herdr/contracts.ts";

import { readDialog } from "../../src/herdr/dialog.ts";

const CoreTerminal = Schema.Struct({
  address: Schema.String,
  created_ms: Schema.Number,
  pid: Schema.optionalKey(Schema.NullOr(Schema.Number)),
  foreground: Schema.optionalKey(
    Schema.NullOr(Schema.Struct({ pid: Schema.Number })),
  ),
  state: Schema.String,
  turn: Schema.optionalKey(Schema.Number),
  status_ms: Schema.optionalKey(Schema.NullOr(Schema.Number)),
  status: Schema.optionalKey(
    Schema.NullOr(
      Schema.Struct({
        state: Schema.String,
        app: Schema.optionalKey(Schema.String),
      }),
    ),
  ),
  name: Schema.optionalKey(Schema.NullOr(Schema.String)),
  title: Schema.optionalKey(Schema.String),
  labels: Schema.Record(Schema.String, Schema.String),
});
const decodeTerminal = Schema.decodeUnknownSync(CoreTerminal);
const decodeAgents = Schema.decodeUnknownSync(
  Schema.Struct({
    terminals: Schema.Array(CoreTerminal),
    machines: Schema.Array(
      Schema.Struct({
        name: Schema.String,
        state: Schema.String,
        why: Schema.optionalKey(Schema.NullOr(Schema.String)),
      }),
    ),
  }),
);
const decodeRead = Schema.decodeUnknownSync(
  Schema.Struct({ text: Schema.String }),
);
const decodePrompt = Schema.decodeUnknownSync(HerdrPrompt);
const decodeKeys = Schema.decodeUnknownSync(HerdrKeys);
const decodeAnswer = Schema.decodeUnknownSync(HerdrAnswer);
const decodeSubmitted = Schema.decodeUnknownSync(
  Schema.Struct({ turn: Schema.Number }),
);
const decodeReply = Schema.decodeUnknownSync(
  Schema.Struct({
    jsonrpc: Schema.Literal("2.0"),
    id: Schema.String,
    result: Schema.optionalKey(Schema.Unknown),
    error: Schema.optionalKey(
      Schema.Struct({ code: Schema.Number, message: Schema.String }),
    ),
  }),
);

// @effect-diagnostics-next-line extendsNativeError:off - This standalone Promise API does not use an Effect failure channel.
class GatewayError extends Error {
  readonly notSubmitted: boolean;
  readonly status: number;
  constructor(status: number, message: string, notSubmitted = true) {
    super(message);
    this.status = status;
    this.notSubmitted = notSubmitted;
  }
}

export function isHerdrPrivateAddress(host: string) {
  const parts = host.split(".").map(Number);
  return (
    host === "127.0.0.1" ||
    (NodeNet.isIP(host) === 4 &&
      parts.length === 4 &&
      parts.every(
        (part) => Number.isInteger(part) && part >= 0 && part <= 255,
      ) &&
      parts[0] === 100 &&
      parts[1]! >= 64 &&
      parts[1]! <= 127)
  );
}

function projectTerminal(
  terminal: typeof CoreTerminal.Type,
): HerdrAgent | undefined {
  const status = terminal.status;
  if (terminal.state !== "live") return;
  const state = status?.state;
  return {
    pane_id: terminal.address,
    terminal_id: NodeCrypto.createHash("sha256")
      .update(
        JSON.stringify([
          terminal.address,
          terminal.created_ms,
          terminal.pid,
          terminal.foreground?.pid,
          status?.app,
        ]),
      )
      .digest("hex"),
    agent: status?.app || null,
    name: terminal.name ?? terminal.labels.where ?? null,
    title: terminal.title || null,
    agent_status:
      state === "error"
        ? "blocked"
        : state === "idle" ||
            state === "working" ||
            state === "blocked" ||
            state === "done"
          ? state
          : "unknown",
  };
}

export function callHerdr(
  socketPath: string,
  method: string,
  params: object,
  timeoutMs = 10_000,
) {
  return new Promise<unknown>((resolve, reject) => {
    const id = NodeCrypto.randomUUID();
    const socket = NodeNet.createConnection(socketPath);
    let buffer = "";
    const fail = (error: Error) => {
      socket.destroy();
      reject(error);
    };
    socket.setEncoding("utf8");
    socket.setTimeout(timeoutMs, () =>
      fail(
        new GatewayError(504, "herdr 响应超时，操作结果可能未确认。", false),
      ),
    );
    socket.on("error", () =>
      fail(
        new GatewayError(
          502,
          "无法连接 herdr，请先在电脑上启动 herdr。",
          false,
        ),
      ),
    );
    socket.on("end", () =>
      fail(
        new GatewayError(502, "herdr 连接已关闭，操作结果可能未确认。", false),
      ),
    );
    socket.on("connect", () =>
      socket.write(
        `${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`,
      ),
    );
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      if (Buffer.byteLength(buffer) > 1_048_576) {
        fail(new GatewayError(502, "herdr 返回内容过大。", false));
        return;
      }
      const newline = buffer.indexOf("\n");
      if (newline === -1) return;
      try {
        const reply = decodeReply(JSON.parse(buffer.slice(0, newline)));
        if (reply.id !== id) throw new Error("Mismatched response");
        socket.destroy();
        if (reply.error)
          reject(new GatewayError(409, reply.error.message, false));
        else resolve(reply.result);
      } catch {
        fail(new GatewayError(502, "herdr 返回的数据不兼容。", false));
      }
    });
  });
}

async function readBody<T>(
  request: NodeHttp.IncomingMessage,
  decode: (value: unknown) => T,
) {
  let length = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    const bytes = Buffer.from(chunk);
    length += bytes.length;
    if (length > 32_768) throw new GatewayError(413, "消息过长。");
    chunks.push(bytes);
  }
  try {
    return decode(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } catch {
    throw new GatewayError(400, "请求格式不正确。");
  }
}

export function createHerdrGateway(options: {
  socketPath: string;
  token: string;
}) {
  if (options.token.length < 32)
    throw new Error("访问令牌至少需要 32 个字符。");
  const expected = Buffer.from(`Bearer ${options.token}`);
  const gatewayID = NodeCrypto.randomUUID();
  const operations = new Map<
    string,
    { payload: string; result: Promise<{ submitted: boolean }> }
  >();
  const consumedDialogs = new Set<string>();
  const snapshot = async () => {
    const result = decodeAgents(
      await callHerdr(options.socketPath, "terminal.list", {}),
    );
    return {
      machines: result.machines.map((machine) => ({
        ...machine,
        why: machine.why ?? null,
      })),
      agents: result.terminals.flatMap((terminal) => {
        const agent = projectTerminal(terminal);
        return agent ? [agent] : [];
      }),
    };
  };
  const findAgent = async (pane: string, terminal: string) => {
    const core = decodeTerminal(
      await callHerdr(options.socketPath, "terminal.get", { terminal: pane }),
    );
    const agent = projectTerminal(core);
    if (!agent || agent.terminal_id !== terminal) {
      throw new GatewayError(409, "这个 Agent 已变化，请重新选择。");
    }
    return {
      ...agent,
      turn: core.turn ?? 0,
      status_ms: core.status_ms ?? null,
    };
  };
  const interactive = (
    agent: Awaited<ReturnType<typeof findAgent>>,
    text: string,
  ) => {
    if (agent.agent_status !== "blocked") return null;
    const parsed = readDialog(agent.agent, text);
    if (!parsed) return null;
    const id = NodeCrypto.createHash("sha256")
      .update(
        JSON.stringify([
          agent.terminal_id,
          agent.turn,
          agent.status_ms,
          parsed.signature,
          parsed.options,
        ]),
      )
      .digest("hex");
    return {
      parsed,
      wire: {
        id,
        family: parsed.family,
        question: parsed.question,
        subject: parsed.subject,
        options: parsed.options.map(({ id, label, description }) => ({
          id,
          label,
          ...(description ? { description } : {}),
        })),
      },
    };
  };
  return NodeHttp.createServer(async (request, response) => {
    const send = (status: number, value: object) => {
      response.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      response.end(JSON.stringify(value));
    };
    try {
      const authorization = Buffer.from(request.headers.authorization ?? "");
      if (
        authorization.length !== expected.length ||
        !NodeCrypto.timingSafeEqual(authorization, expected)
      ) {
        throw new GatewayError(401, "访问令牌不正确。");
      }
      const url = new URL(request.url ?? "/", "http://localhost");
      if (request.method === "GET" && url.pathname === "/api/herdr/agents") {
        send(200, {
          protocol: "t3-herdr-v1",
          capabilities: [
            "terminal-input-v1",
            "touch-dialog-v1",
            "terminal-history-v1",
          ],
          gateway_id: gatewayID,
          ...(await snapshot()),
        });
      } else if (
        request.method === "GET" &&
        url.pathname === "/api/herdr/output"
      ) {
        const historyLines = Number(
          url.searchParams.get("history_lines") ?? "0",
        );
        if (
          !Number.isInteger(historyLines) ||
          historyLines < 0 ||
          historyLines > 1000
        )
          throw new GatewayError(400, "历史行数应为 0 到 1000。");
        const pane = url.searchParams.get("pane_id") ?? "";
        const agent = await findAgent(
          pane,
          url.searchParams.get("terminal_id") ?? "",
        );
        const result = decodeRead(
          await callHerdr(
            options.socketPath,
            "terminal.read",
            { terminal: pane, lines: historyLines },
            historyLines ? 8_000 : 15_000,
          ),
        );
        const dialog =
          historyLines === 0 ? interactive(agent, result.text) : null;
        send(200, {
          text: result.text,
          ...(dialog ? { dialog: dialog.wire } : {}),
        });
      } else if (
        request.method === "POST" &&
        [
          "/api/herdr/prompt",
          "/api/herdr/input",
          "/api/herdr/keys",
          "/api/herdr/answer",
        ].includes(url.pathname)
      ) {
        const body =
          url.pathname === "/api/herdr/answer"
            ? await readBody(request, decodeAnswer)
            : url.pathname === "/api/herdr/keys"
              ? await readBody(request, decodeKeys)
              : await readBody(request, decodePrompt);
        if (body.gateway_id !== gatewayID)
          throw new GatewayError(409, "网关已重启，请刷新后再操作。");
        if (
          !/^[\w:-]{1,100}$/.test(body.request_id) ||
          ("dialog_id" in body
            ? !/^[a-f0-9]{64}$/.test(body.dialog_id) ||
              !/^[0-9]{1,2}$/.test(body.option_id)
            : "keys" in body
              ? body.keys.length < 1 || body.keys.length > 32
              : !body.text.trim() || body.text.length > 8_000)
        ) {
          throw new GatewayError(400, "消息、按键或请求编号不正确。");
        }
        const payload = JSON.stringify({ path: url.pathname, body });
        const existing = operations.get(body.request_id);
        if (existing && existing.payload !== payload)
          throw new GatewayError(409, "请求编号已用于另一项操作。");
        let operation = existing;
        if (!operation) {
          if (operations.size >= 1_000)
            throw new GatewayError(
              503,
              "本次网关已达到操作上限，请重启后重新连接。",
            );
          // Retain failures too: a lost reply must never replay a confirmation key.
          const result = (async () => {
            const agent = await findAgent(body.pane_id, body.terminal_id);
            if ("dialog_id" in body) {
              const result = decodeRead(
                await callHerdr(options.socketPath, "terminal.read", {
                  terminal: body.pane_id,
                  lines: 0,
                }),
              );
              const current = await findAgent(body.pane_id, body.terminal_id);
              const dialog = interactive(current, result.text);
              const option = dialog?.parsed.options.find(
                (o) => o.id === body.option_id,
              );
              if (
                !dialog ||
                dialog.wire.id !== body.dialog_id ||
                !option ||
                consumedDialogs.has(body.dialog_id)
              )
                throw new GatewayError(
                  409,
                  "提示已变化或已处理，请查看最新选项后再点。",
                );
              // Reserve before writing: a second device or an uncertain reply must not commit it twice.
              consumedDialogs.add(body.dialog_id);
              decodeSubmitted(
                await callHerdr(
                  options.socketPath,
                  "terminal.keys",
                  { terminal: body.pane_id, keys: option.keys },
                  15_000,
                ),
              );
            } else if ("keys" in body) {
              decodeSubmitted(
                await callHerdr(
                  options.socketPath,
                  "terminal.keys",
                  { terminal: body.pane_id, keys: body.keys },
                  15_000,
                ),
              );
            } else {
              const interactive = url.pathname === "/api/herdr/input";
              if (
                !interactive &&
                agent.agent_status !== "idle" &&
                agent.agent_status !== "done"
              )
                throw new GatewayError(
                  409,
                  "Agent 尚未就绪，请使用终端按键处理当前选择。",
                );
              decodeSubmitted(
                await callHerdr(
                  options.socketPath,
                  "terminal.send",
                  {
                    terminal: body.pane_id,
                    text: body.text,
                    ...(interactive && agent.agent_status === "blocked"
                      ? { force: true }
                      : {}),
                    ...(agent.agent_status === "idle" ? { if: "idle" } : {}),
                  },
                  75_000,
                ),
              );
            }
            return { submitted: true };
          })();
          operation = { payload, result };
          operations.set(body.request_id, operation);
        }
        send(200, await operation.result);
      } else {
        throw new GatewayError(404, "接口不存在。");
      }
    } catch (error) {
      send(error instanceof GatewayError ? error.status : 502, {
        ...(error instanceof GatewayError && error.notSubmitted
          ? { submitted: false }
          : {}),
        error:
          error instanceof GatewayError
            ? error.message
            : "herdr 返回的数据不兼容。",
      });
    }
  });
}
