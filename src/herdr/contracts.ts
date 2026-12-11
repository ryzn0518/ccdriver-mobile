import * as Schema from "effect/Schema";

export const HerdrAgent = Schema.Struct({
  pane_id: Schema.String,
  terminal_id: Schema.String,
  agent: Schema.NullOr(Schema.String),
  name: Schema.NullOr(Schema.String),
  title: Schema.NullOr(Schema.String),
  agent_status: Schema.Literals([
    "idle",
    "working",
    "blocked",
    "done",
    "unknown",
  ]),
});
export type HerdrAgent = typeof HerdrAgent.Type;

export const HerdrMachine = Schema.Struct({
  name: Schema.String,
  state: Schema.String,
  why: Schema.NullOr(Schema.String),
});

export const HerdrSnapshot = Schema.Struct({
  protocol: Schema.Literal("t3-herdr-v1"),
  gateway_id: Schema.String,
  agents: Schema.Array(HerdrAgent),
  machines: Schema.optionalKey(Schema.Array(HerdrMachine)),
  capabilities: Schema.optionalKey(Schema.Array(Schema.String)),
});
export type HerdrSnapshot = typeof HerdrSnapshot.Type;

export const HerdrDialog = Schema.Struct({
  id: Schema.String,
  family: Schema.Literals(["permission", "select", "trust", "plan"]),
  question: Schema.String,
  subject: Schema.String,
  options: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      label: Schema.String,
      description: Schema.optionalKey(Schema.String),
    }),
  ),
});
export type HerdrDialog = typeof HerdrDialog.Type;
export const HerdrOutput = Schema.Struct({
  text: Schema.String,
  dialog: Schema.optionalKey(HerdrDialog),
});
export const HerdrAnswer = Schema.Struct({
  gateway_id: Schema.String,
  request_id: Schema.String,
  pane_id: Schema.String,
  terminal_id: Schema.String,
  dialog_id: Schema.String,
  option_id: Schema.String,
});
export type HerdrAnswer = typeof HerdrAnswer.Type;

export const HerdrPrompt = Schema.Struct({
  gateway_id: Schema.String,
  request_id: Schema.String,
  pane_id: Schema.String,
  terminal_id: Schema.String,
  text: Schema.String,
});
export type HerdrPrompt = typeof HerdrPrompt.Type;

export const HerdrKey = Schema.Literals([
  "up",
  "down",
  "left",
  "right",
  "enter",
  "esc",
  "tab",
  "space",
  "backspace",
  "ctrl+c",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "y",
  "n",
]);
export type HerdrKey = typeof HerdrKey.Type;
export const HerdrKeys = Schema.Struct({
  gateway_id: Schema.String,
  request_id: Schema.String,
  pane_id: Schema.String,
  terminal_id: Schema.String,
  keys: Schema.Array(HerdrKey),
});
export type HerdrKeys = typeof HerdrKeys.Type;

export const HerdrPromptReceipt = Schema.Struct({ submitted: Schema.Boolean });

export const HerdrConnection = Schema.Struct({
  origin: Schema.String,
  token: Schema.String,
});
export type HerdrConnection = typeof HerdrConnection.Type;
