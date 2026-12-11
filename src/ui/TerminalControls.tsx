import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { HerdrKey } from "../herdr/contracts.ts";
import { themedStyles } from "./AppTheme.tsx";

const extraKeys: { key: HerdrKey; label: string }[] = [
  { key: "left", label: "←" },
  { key: "right", label: "→" },
  { key: "tab", label: "Tab" },
  { key: "space", label: "空格" },
  { key: "backspace", label: "退格" },
  { key: "1", label: "1" },
  { key: "2", label: "2" },
  { key: "3", label: "3" },
  { key: "y", label: "y" },
  { key: "n", label: "n" },
  { key: "ctrl+c", label: "Ctrl+C" },
];

export function TerminalControls({
  disabled,
  compact = false,
  onKey,
}: {
  disabled: boolean;
  compact?: boolean;
  onKey(key: HerdrKey): void;
}) {
  const { colors, scheme, styles } = useStyles();
  const button = (
    key: HerdrKey,
    label: string,
    spoken: string,
    primary = false,
  ) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => onKey(key)}
      style={({ pressed }) => [
        styles.key,
        primary && styles.confirm,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.text, primary && styles.confirmText]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={styles.container}>
      <View style={styles.main}>
        {button("up", "↑", "上移选项")}
        {button("down", "↓", "下移选项")}
        {button("enter", "回车确认 ↵", "对当前选项按回车", true)}
        {button("esc", "Esc", "取消当前选择")}
      </View>
      {!compact ? (
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.extra}
        >
          {extraKeys.map(({ key, label }) =>
            button(key, label, `发送 ${label} 按键`),
          )}
        </ScrollView>
      ) : null}
    </View>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    container: { gap: 8 },
    main: { flexDirection: "row", gap: 8 },
    extra: { gap: 8 },
    key: {
      minWidth: 48,
      minHeight: 44,
      paddingHorizontal: 12,
      backgroundColor: colors.input,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    confirm: { flex: 1, backgroundColor: colors.accent },
    text: { color: colors.ink, fontSize: 14, fontWeight: "500" },
    confirmText: { color: colors.screen, fontWeight: "600" },
    disabled: { opacity: 0.4 },
    pressed: { opacity: 0.65 },
  }),
);
