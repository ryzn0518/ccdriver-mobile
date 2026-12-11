import * as Schema from "effect/Schema";
import {
  HerdrConnection,
  type HerdrAgent,
  type HerdrSnapshot,
  type HerdrKey,
  type HerdrDialog,
} from "./contracts.ts";
import { HerdrClient, HerdrRequestError, type HerdrFetch } from "./client.ts";

interface Storage {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

interface State {
  connection: HerdrConnection | null;
  snapshot: HerdrSnapshot | null;
  selected: HerdrAgent | null;
  output: string;
  dialog: HerdrDialog | null;
  inputReady: boolean;
  pending: boolean;
  busy: boolean;
  phase: "loading" | "unpaired" | "ready" | "offline";
  error: string | null;
}

const connectionKey = "herdr.connection.v1";
const decodeConnection = Schema.decodeUnknownSync(HerdrConnection);
const pendingKey = (origin: string) => `herdr.pending.v1.${origin}`;
const initialState: State = {
  connection: null,
  snapshot: null,
  selected: null,
  output: "",
  dialog: null,
  inputReady: false,
  pending: false,
  busy: false,
  phase: "loading",
  error: null,
};

export class HerdrController {
  private state = initialState;
  private readonly listeners = new Set<() => void>();
  private generation = 0;
  private syncing = false;
  private readonly ports: {
    fetch: HerdrFetch;
    secrets: Storage;
    data: Storage;
    newID(): string;
  };
  constructor(ports: HerdrController["ports"]) {
    this.ports = ports;
  }
  readonly getSnapshot = () => this.state;
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private update(patch: Partial<State>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  private fail(error: unknown) {
    this.update({
      error:
        error instanceof Error
          ? error.message
          : "暂时无法连接，请检查 NetBird。",
    });
  }
  async load() {
    const generation = this.generation;
    try {
      const raw = await this.ports.secrets.read(connectionKey);
      if (generation !== this.generation) return;
      if (!raw) {
        this.update({ phase: "unpaired" });
        return;
      }
      const connection = new HerdrClient(
        decodeConnection(JSON.parse(raw)),
        this.ports.fetch,
      ).connection;
      const pending = Boolean(
        await this.ports.data.read(pendingKey(connection.origin)),
      );
      if (generation === this.generation)
        this.update({ connection, pending, phase: "offline" });
    } catch (error) {
      if (generation === this.generation) {
        this.update({ phase: "unpaired" });
        this.fail(error);
      }
    }
  }
  async connect(origin: string, token: string, signal: AbortSignal) {
    if (this.state.busy) return;
    const generation = ++this.generation;
    this.update({ busy: true, error: null });
    try {
      const client = new HerdrClient(
        { origin, token: token.trim() },
        this.ports.fetch,
      );
      const snapshot = await client.agents(signal);
      if (signal.aborted || generation !== this.generation) return;
      await this.ports.secrets.write(
        connectionKey,
        JSON.stringify(client.connection),
      );
      const pending = Boolean(
        await this.ports.data.read(pendingKey(client.connection.origin)),
      );
      if (generation === this.generation)
        this.update({
          connection: client.connection,
          snapshot,
          pending,
          selected: snapshot.agents[0] ?? null,
          output: "",
          dialog: null,
          phase: "ready",
        });
    } catch (error) {
      if (generation === this.generation && !signal.aborted) this.fail(error);
    } finally {
      if (generation === this.generation) this.update({ busy: false });
    }
  }
  select(agent: HerdrAgent | null) {
    if (this.state.busy) return;
    ++this.generation;
    this.update({
      selected: agent,
      output: "",
      dialog: null,
      inputReady: false,
      error: null,
    });
  }
  async sync(signal: AbortSignal) {
    const { connection } = this.state;
    if (!connection || this.syncing || this.state.busy || signal.aborted)
      return;
    this.syncing = true;
    const generation = this.generation;
    const current = () => generation === this.generation && !signal.aborted;
    try {
      const client = new HerdrClient(connection, this.ports.fetch);
      const snapshot = await client.agents(signal);
      if (!current()) return;
      const previous = this.state.selected;
      const selected = previous
        ? (snapshot.agents.find(
            (agent) =>
              agent.pane_id === previous.pane_id &&
              agent.terminal_id === previous.terminal_id,
          ) ?? null)
        : null;
      this.update({
        snapshot,
        selected,
        error: null,
        phase: "ready",
        ...(!selected ? { output: "", dialog: null, inputReady: false } : {}),
      });
      if (selected) {
        const output = await client.output(selected, signal);
        if (current())
          this.update({
            output: output.text,
            dialog: output.dialog ?? null,
            inputReady: true,
          });
      }
    } catch (error) {
      if (current()) {
        this.update({ phase: "offline", inputReady: false });
        this.fail(error);
      }
    } finally {
      this.syncing = false;
    }
  }
  async send(text: string, signal: AbortSignal) {
    return this.perform({ kind: "prompt", text }, signal);
  }
  async input(text: string, signal: AbortSignal) {
    return this.perform({ kind: "input", text }, signal);
  }
  async keys(keys: readonly HerdrKey[], signal: AbortSignal) {
    return this.perform({ kind: "keys", keys }, signal);
  }
  async answer(dialogID: string, optionID: string, signal: AbortSignal) {
    if (
      this.state.dialog?.id !== dialogID ||
      !this.state.dialog.options.some((o) => o.id === optionID)
    )
      return false;
    return this.perform({ kind: "answer", dialogID, optionID }, signal);
  }
  private async perform(
    action:
      | { kind: "prompt" | "input"; text: string }
      | { kind: "keys"; keys: readonly HerdrKey[] }
      | { kind: "answer"; dialogID: string; optionID: string },
    signal: AbortSignal,
  ) {
    const { connection, snapshot, selected, pending, busy, phase } = this.state;
    if (
      !connection ||
      !snapshot ||
      !selected ||
      pending ||
      busy ||
      phase !== "ready" ||
      ("text" in action && !action.text.trim()) ||
      (action.kind !== "prompt" && !this.state.inputReady)
    )
      return false;
    if (
      action.kind !== "prompt" &&
      !snapshot.capabilities?.includes(
        action.kind === "answer" ? "touch-dialog-v1" : "terminal-input-v1",
      )
    ) {
      this.update({ error: "电脑端网关还不支持终端输入，请更新网关后刷新。" });
      return false;
    }
    const generation = ++this.generation;
    this.update({ busy: true, inputReady: false, error: null });
    try {
      const requestID = this.ports.newID();
      await this.ports.data.write(pendingKey(connection.origin), requestID);
      if (generation !== this.generation || signal.aborted) return false;
      this.update({ pending: true });
      const client = new HerdrClient(connection, this.ports.fetch);
      const target = {
        gateway_id: snapshot.gateway_id,
        request_id: requestID,
        pane_id: selected.pane_id,
        terminal_id: selected.terminal_id,
      };
      const receipt =
        action.kind === "answer"
          ? await client.answer(
              {
                ...target,
                dialog_id: action.dialogID,
                option_id: action.optionID,
              },
              signal,
            )
          : action.kind === "keys"
            ? await client.keys({ ...target, keys: action.keys }, signal)
            : action.kind === "input"
              ? await client.input({ ...target, text: action.text }, signal)
              : await client.prompt(
                  { ...target, text: action.text.trim() },
                  signal,
                );
      if (!receipt.submitted) throw new Error("发送结果尚未确认，请核对输出。");
      await this.ports.data.remove(pendingKey(connection.origin));
      if (generation !== this.generation) return false;
      this.update({ pending: false });
      return true;
    } catch (error) {
      if (
        generation === this.generation &&
        error instanceof HerdrRequestError &&
        error.notSubmitted
      ) {
        try {
          await this.ports.data.remove(pendingKey(connection.origin));
          this.update({ pending: false });
        } catch (storageError) {
          this.fail(storageError);
          return false;
        }
      }
      if (generation === this.generation) this.fail(error);
      return false;
    } finally {
      if (generation === this.generation) this.update({ busy: false });
    }
  }
  async acknowledge() {
    if (!this.state.connection || this.state.busy) return;
    const generation = this.generation;
    this.update({ busy: true });
    try {
      await this.ports.data.remove(pendingKey(this.state.connection.origin));
      if (generation === this.generation)
        this.update({ pending: false, error: null });
    } catch (error) {
      if (generation === this.generation) this.fail(error);
    } finally {
      if (generation === this.generation) this.update({ busy: false });
    }
  }
  async disconnect() {
    if (this.state.busy) return;
    const generation = ++this.generation;
    this.update({ busy: true });
    try {
      await this.ports.secrets.remove(connectionKey);
      if (generation === this.generation)
        this.update({ ...initialState, phase: "unpaired" });
    } catch (error) {
      if (generation === this.generation) this.fail(error);
    } finally {
      if (generation === this.generation) this.update({ busy: false });
    }
  }
}
