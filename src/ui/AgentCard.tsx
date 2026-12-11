import { Pressable, StyleSheet, Text, View } from "react-native";
import type { HerdrAgent } from "../herdr/contracts.ts";
import { agentForApp, machineOf, titleOf } from "../herdr/presentation.ts";
import { themedStyles } from "./AppTheme.tsx";
import {
  terminalPalette,
  readableColor,
  type SessionAppearance,
} from "../appearance.ts";
import { statusTitles } from "./StatusBoard.tsx";

export function AgentCard({
  agent,
  pinned,
  onPin,
  onOpen,
  disabled,
  appearance,
}: {
  agent: HerdrAgent;
  pinned: boolean;
  onPin(): void;
  onOpen(): void;
  disabled: boolean;
  appearance?: SessionAppearance;
}) {
  const { colors, scheme, styles } = useStyles();
  const palette = appearance ? terminalPalette(scheme, appearance) : null;
  return (
    <View
      style={[
        styles.row,
        agent.agent_status === "blocked" && styles.attention,
        palette && { backgroundColor: palette.background, paddingLeft: 8 },
      ]}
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
              {
                backgroundColor: palette
                  ? readableColor(
                      colors[agent.agent_status],
                      palette.background,
                    )
                  : colors[agent.agent_status],
              },
            ]}
          />
          <Text
            numberOfLines={1}
            style={[styles.title, palette && { color: palette.foreground }]}
          >
            {titleOf(agent)}
          </Text>
        </View>
        {agent.title && agent.title !== titleOf(agent) ? (
          <Text
            numberOfLines={2}
            style={[styles.subtitle, palette && { color: palette.muted }]}
          >
            {agent.title}
          </Text>
        ) : null}
        <Text style={[styles.meta, palette && { color: palette.muted }]}>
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
        <Text
          style={[
            styles.star,
            {
              color: palette
                ? pinned
                  ? palette.accent
                  : palette.muted
                : pinned
                  ? colors.accent
                  : colors.muted,
            },
          ]}
        >
          {pinned ? "★" : "☆"}
        </Text>
      </Pressable>
    </View>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.line,
      borderRadius: 8,
    },
    attention: { backgroundColor: colors.attention },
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
  }),
);
