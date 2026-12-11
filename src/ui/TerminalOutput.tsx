import { memo, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  ScrollView,
  Text,
  View,
  StyleSheet,
  type TextStyle,
} from "react-native";
import { parseAnsi, type AnsiSegment } from "../vendor/collie/ansi.ts";
import {
  terminalPalette,
  terminalPaint,
  type SessionAppearance,
  type TerminalPalette,
} from "../appearance.ts";
import { themedStyles } from "./AppTheme.tsx";

function segmentStyle(
  segment: AnsiSegment,
  palette: TerminalPalette,
): TextStyle {
  const paint = terminalPaint(segment, palette);
  return {
    color: paint.foreground,
    backgroundColor: paint.background,
    fontWeight: segment.bold ? "600" : "400",
    fontStyle: segment.italic ? "italic" : "normal",
    opacity: segment.dim || segment.muted ? 0.7 : 1,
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
  appearance,
}: {
  text: string;
  fontSize: number;
  appearance?: SessionAppearance;
}) {
  const { scheme, styles } = useStyles();
  const palette = useMemo(
    () => terminalPalette(scheme, appearance),
    [scheme, appearance],
  );
  const segments = useMemo(() => parseAnsi(text), [text]);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const following = useRef(true);
  const [follow, setFollow] = useState(true);
  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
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
            style={[
              styles.output,
              {
                fontSize,
                lineHeight: fontSize * 1.5,
                color: palette.foreground,
              },
            ]}
          >
            {segments.length
              ? segments.map((segment, index) => (
                  <Text key={index} style={segmentStyle(segment, palette)}>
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

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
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
  }),
);
