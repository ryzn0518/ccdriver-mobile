import { memo, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  ScrollView,
  Text,
  View,
  StyleSheet,
  type TextStyle,
} from "react-native";
import { parseAnsi, type AnsiSegment } from "../vendor/collie/ansi.ts";
import { colors } from "./theme.ts";

const ansiColors = [
  "#282c34",
  "#e59494",
  "#b6d39f",
  "#e7c98d",
  "#a6bedf",
  "#c5afe0",
  "#9dd4d2",
  "#e4e3df",
  "#7a818b",
  "#f1b4b4",
  "#cee6b8",
  "#f4dba9",
  "#c5d8f1",
  "#ddc8f0",
  "#bce9e4",
  "#ffffff",
];
function color(value?: string) {
  if (!value) return undefined;
  const slot = /^var\(--ansi-(\d+)\)$/.exec(value);
  return slot ? ansiColors[Number(slot[1])] : value;
}
function segmentStyle(segment: AnsiSegment): TextStyle {
  return {
    color: color(segment.fg) ?? colors.ink,
    backgroundColor: color(segment.bg),
    fontWeight: segment.bold ? "600" : "400",
    fontStyle: segment.italic ? "italic" : "normal",
    opacity: segment.dim || segment.muted ? 0.6 : 1,
    textDecorationLine:
      segment.underline && segment.strike
        ? "underline line-through"
        : segment.underline
          ? "underline"
          : segment.strike
            ? "line-through"
            : "none",
  };
}

export const TerminalOutput = memo(function TerminalOutput({
  text,
  fontSize,
}: {
  text: string;
  fontSize: number;
}) {
  const segments = useMemo(() => parseAnsi(text), [text]);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const following = useRef(true);
  const [follow, setFollow] = useState(true);
  return (
    <View style={styles.container}>
      <ScrollView
        ref={scroll}
        style={styles.container}
        contentContainerStyle={styles.content}
        onScroll={({
          nativeEvent: { contentOffset, contentSize, layoutMeasurement },
        }) => {
          following.current =
            contentSize.height - contentOffset.y - layoutMeasurement.height <
            24;
          setFollow(following.current);
        }}
        scrollEventThrottle={64}
        onContentSizeChange={() => {
          if (following.current)
            scroll.current?.scrollToEnd({ animated: false });
        }}
      >
        <ScrollView horizontal contentContainerStyle={styles.horizontal}>
          <Text
            selectable
            style={[styles.output, { fontSize, lineHeight: fontSize * 1.5 }]}
          >
            {segments.length
              ? segments.map((segment, index) => (
                  <Text key={index} style={segmentStyle(segment)}>
                    {segment.text}
                  </Text>
                ))
              : "正在读取终端内容…"}
          </Text>
        </ScrollView>
      </ScrollView>
      {!follow ? (
        <Text
          accessibilityRole="button"
          onPress={() => {
            following.current = true;
            setFollow(true);
            scroll.current?.scrollToEnd({ animated: false });
          }}
          style={styles.follow}
        >
          ↓ 回到最新输出
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flexGrow: 1 },
  horizontal: { padding: 16, minWidth: "100%" },
  output: { color: colors.ink, fontFamily: "Menlo" },
  follow: {
    color: colors.accent,
    padding: 12,
    textAlign: "center",
    backgroundColor: colors.panel,
  },
});
