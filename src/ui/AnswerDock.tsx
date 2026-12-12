import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import type { HerdrDialog } from "../herdr/contracts.ts";
import { themedStyles } from "./AppTheme.tsx";
export function AnswerDock({
  dialog,
  disabled,
  busy,
  sent,
  onChoose,
  showKeyboard,
  onKeyboard,
}: {
  dialog: HerdrDialog;
  disabled: boolean;
  busy: boolean;
  sent: string | null;
  onChoose(optionID: string): void;
  showKeyboard: boolean;
  onKeyboard(): void;
}) {
  const { styles } = useStyles();
  const { height } = useWindowDimensions();
  if (showKeyboard)
    return (
      <View style={styles.footer}>
        <Text style={styles.caption}>手动终端</Text>
        <Pressable
          accessibilityRole="button"
          onPress={onKeyboard}
          style={styles.keyboard}
        >
          <Text style={styles.link}>返回点选</Text>
        </Pressable>
      </View>
    );
  return (
    <View style={styles.dock}>
      <View style={styles.heading}>
        <Text style={styles.caption}>
          {dialog.family === "select"
            ? "回答问题"
            : dialog.family === "plan"
              ? "计划确认"
              : dialog.family === "trust"
                ? "目录信任"
                : "操作授权"}
        </Text>
        <Text style={styles.hint}>点选即可提交</Text>
      </View>
      {!showKeyboard ? (
        <ScrollView
          style={[styles.scroll, { maxHeight: Math.min(280, height * 0.38) }]}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.options}
        >
          <Text style={styles.question}>{dialog.question}</Text>
          {dialog.options.map((option) => (
            <Pressable
              key={`${dialog.id}:${option.id}`}
              accessibilityRole="button"
              accessibilityLabel={
                option.description
                  ? `${option.label}，${option.description}`
                  : option.label
              }
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() => onChoose(option.id)}
              style={({ pressed }) => [
                styles.option,
                disabled && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.label}>
                <Text style={styles.optionText}>{option.label}</Text>
                {option.description ? (
                  <Text style={styles.description}>{option.description}</Text>
                ) : null}
              </View>
              <Text style={styles.arrow}>›</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <View style={styles.footer}>
        <Text accessibilityLiveRegion="polite" style={styles.hint}>
          {busy
            ? "正在提交…"
            : sent
              ? `已发送：${sent}`
              : "命令和上下文见上方终端"}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={onKeyboard}
          style={styles.keyboard}
        >
          <Text style={styles.link}>
            {showKeyboard ? "收起键盘操作" : "键盘与文字输入"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    dock: { gap: 8 },
    heading: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    caption: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.blocked,
      backgroundColor: colors.attention,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 6,
    },
    hint: { fontSize: 12, color: colors.muted, flexShrink: 1 },
    scroll: { maxHeight: 300 },
    options: { gap: 8, paddingBottom: 2 },
    question: {
      color: colors.ink,
      fontSize: 15,
      fontWeight: "600",
      lineHeight: 22,
      paddingBottom: 4,
    },
    option: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 48,
      borderRadius: 10,
      padding: 10,
      backgroundColor: colors.input,
      borderWidth: 1,
      borderColor: colors.line,
    },
    label: { flex: 1, gap: 4 },
    optionText: {
      color: colors.ink,
      fontSize: 15,
      lineHeight: 21,
      fontWeight: "500",
    },
    description: { color: colors.muted, fontSize: 12, lineHeight: 17 },
    arrow: { color: colors.muted, fontSize: 22 },
    disabled: { opacity: 0.45 },
    pressed: { opacity: 0.65 },
    footer: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    keyboard: { minHeight: 44, justifyContent: "center", paddingLeft: 8 },
    link: { fontSize: 12, color: colors.accent },
  }),
);
