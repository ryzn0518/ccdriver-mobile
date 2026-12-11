// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - Standalone Node gateway and its socket integration tests run outside the application Effect runtime.
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";
import {
  createHerdrGateway,
  isHerdrPrivateAddress,
} from "./lib/herdrGateway.ts";

const { values } = NodeUtil.parseArgs({
  options: {
    bind: { type: "string" },
    port: { type: "string", default: "8787" },
    socket: { type: "string" },
    "token-file": { type: "string", default: ".ccdriver/herdr-access-token" },
    help: { type: "boolean", short: "h" },
  },
});

if (values.help) {
  console.log(
    "node scripts/herdr-gateway.ts --bind <NetBird IP> [--port 8787] [--socket <Herdr Core socket>] [--token-file <path>]",
  );
} else {
  const host = values.bind;
  const port = Number(values.port);
  if (!host || !isHerdrPrivateAddress(host))
    throw new Error("--bind 必须是 NetBird IPv4 地址或 127.0.0.1。");
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("端口不正确。");
  const tokenPath = NodePath.resolve(values["token-file"]);
  await NodeFSP.mkdir(NodePath.dirname(tokenPath), {
    recursive: true,
    mode: 0o700,
  });
  let token: string;
  try {
    token = (await NodeFSP.readFile(tokenPath, "utf8")).trim();
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT"))
      throw error;
    token = NodeCrypto.randomBytes(32).toString("hex");
    await NodeFSP.writeFile(tokenPath, `${token}\n`, {
      mode: 0o600,
      flag: "wx",
    });
  }
  const socketPath =
    values.socket ??
    process.env.HC_SOCKET ??
    NodePath.join(
      process.env.XDG_STATE_HOME ??
        NodePath.join(NodeOS.homedir(), ".local/state"),
      "herdr-core",
      process.env.HC_SESSION ?? "default",
      `${process.env.HC_SESSION ?? "default"}.sock`,
    );
  const server = createHerdrGateway({ token, socketPath });
  server.on("error", (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log(`herdr 网关：http://${host}:${port}`);
    console.log(`访问令牌保存在：${tokenPath}`);
    console.log(`herdr socket：${socketPath}`);
    console.log(`PID：${process.pid}`);
  });
  process.on("SIGTERM", () => server.close());
  process.on("SIGINT", () => server.close());
}
