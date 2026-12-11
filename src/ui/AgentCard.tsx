import { Pressable, StyleSheet, Text, View } from "react-native";
import type { HerdrAgent } from "../herdr/contracts.ts";
import { agentForApp, machineOf, titleOf } from "../herdr/presentation.ts";
import { colors } from "./theme.ts";
import { statusTitles } from "./StatusBoard.tsx";

export function AgentCard({
  agent,
  pinned,
  onPin,
  onOpen,
  disabled,
}: {
  agent: HerdrAgent;
  pinned: boolean;
  onPin(): void;
  onOpen(): void;
  disabled: boolean;
}) {
  return (
    <View
      style={[styles.row, agent.agent_status === "blocked" && styles.attention]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${titleOf(agent)}，${statusTitles[agent.agent_status]}，${machineOf(agent)}`}
        disabled={disabled}
        onPress={onOpen}
        style={({ pressed }) => [styles.body, pressed && styles.pressed]}
      >
        <View style={styles.titleRow}>
          <View
            style={[
              styles.dot,
              { backgroundColor: colors[agent.agent_status] },
            ]}
          />
          <Text numberOfLines={1} style={styles.title}>
            {titleOf(agent)}
          </Text>
        </View>
        {agent.title && agent.title !== titleOf(agent) ? (
          <Text numberOfLines={2} style={styles.subtitle}>
            {agent.title}
          </Text>
        ) : null}
        <Text style={styles.meta}>
          {machineOf(agent)} ·{" "}
          {agent.agent ? agentForApp(agent.agent) : "Shell"} · {agent.pane_id}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          pinned ? `取消置顶 ${titleOf(agent)}` : `置顶 ${titleOf(agent)}`
        }
        accessibilityState={{ selected: pinned, disabled }}
        disabled={disabled}
        onPress={onPin}
        style={({ pressed }) => [styles.pin, pressed && styles.pressed]}
      >
        <Text style={[styles.star, pinned && { color: colors.accent }]}>
          {pinned ? "★" : "☆"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
    borderRadius: 8,
  },
  attention: { backgroundColor: "#e7b77e0c" },
  body: { flex: 1, paddingVertical: 16, paddingLeft: 4, gap: 8 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: {
    flex: 1,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: "600",
    color: colors.ink,
  },
  subtitle: { fontSize: 14, lineHeight: 21, color: colors.secondary },
  meta: { fontSize: 12, lineHeight: 18, color: colors.muted },
  dot: { width: 6, height: 6, borderRadius: 3 },
  pin: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  star: { color: colors.muted, fontSize: 22 },
  pressed: { opacity: 0.65 },
});
