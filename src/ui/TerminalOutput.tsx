import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import {
  Keyboard,
  Pressable,
  type GestureResponderEvent,
  useWindowDimensions,
  Platform,
  ScrollView,
  Text,
  View,
  StyleSheet,
  type TextStyle,
} from "react-native";
import { type AnsiSegment } from "../vendor/collie/ansi.ts";
import {
  terminalPalette,
  terminalPaint,
  type SessionAppearance,
  type TerminalPalette,
  type TerminalBand,
} from "../appearance.ts";
import { terminalParagraphs, scaledFont } from "./terminalText.ts";
import { themedStyles } from "./AppTheme.tsx";

function segmentStyle(
  segment: AnsiSegment,
  palette: TerminalPalette,
  band?: TerminalBand,
): TextStyle {
  const paint = terminalPaint(segment, palette, band);
  return {
    color: paint.foreground,
    backgroundColor: paint.background,
    fontWeight: segment.bold ? "700" : "400",
    fontStyle: segment.italic ? "italic" : "normal",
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

function distance(event: GestureResponderEvent) {
  const [a, b] = event.nativeEvent.touches;
  return a && b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0;
}

export const TerminalOutput = memo(function TerminalOutput({
  text,
  fontSize,
  appearance,
  wrap = true,
  history,
  onFont,
}: {
  text: string;
  fontSize: number;
  appearance?: SessionAppearance;
  wrap?: boolean;
  onFont?(size: number): void;
  history?: {
    reading: boolean;
    changed: boolean;
    loading: boolean;
    error: string | null;
    canLoad: boolean;
    canHold: boolean;
    onHold(): void;
    onMore(): void;
    onResume(): void;
  };
}) {
  const { reading, changed, loading, error, canLoad, canHold } = history ?? {};
  const { scheme, styles } = useStyles();
  const palette = useMemo(
    () => terminalPalette(scheme, appearance),
    [scheme, appearance],
  );
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);
  const pinch = useRef({ distance: 0, size: fontSize, next: fontSize });
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const viewport = useRef({ height: 0, content: 0, y: 0 });
  const dragging = useRef(false);
  const following = useRef(!reading);
  const lastText = useRef(text);
  // A live redraw can change text without changing its measured height.
  useLayoutEffect(() => {
    if (!reading) lastText.current = text;
  }, [reading, text]);
  const columns = wrap
    ? Math.max(12, Math.floor((width - 20) / (fontSize * fontScale * 0.61)))
    : null;
  const output = useMemo(() => {
    const paragraphs = terminalParagraphs(text, columns);
    const base = [
      styles.output,
      {
        fontSize,
        lineHeight: Math.ceil(fontSize * 1.29),
        color: palette.foreground,
      },
    ];
    if (!paragraphs.length)
      return (
        <Text style={[base, styles.rows, { color: palette.muted }]}>
          {text ? "终端暂无输出" : "正在读取终端…"}
        </Text>
      );
    return paragraphs.map(({ segments, band }, i) => (
      <View
        key={i}
        style={[
          styles.rows,
          band && { backgroundColor: palette.bands[band] },
          band === "prompt" && styles.prompt,
        ]}
      >
        {band === "prompt" ? (
          <View
            style={[styles.edge, { backgroundColor: palette.promptEdge }]}
          />
        ) : null}
        <Text selectable style={base}>
          {segments.map((segment, j) => (
            <Text key={j} style={segmentStyle(segment, palette, band)}>
              {Platform.OS === "ios"
                ? segment.text.replace(/⏺\uFE0F?/gu, "●").replaceAll("⎿", "└")
                : segment.text}
            </Text>
          ))}
        </Text>
      </View>
    ));
  }, [text, columns, fontSize, palette, styles]);

  const bottom = () => scroll.current?.scrollToEnd({ animated: false });
  useEffect(() => {
    following.current = !reading;
    if (!reading) bottom();
  }, [reading]);
  useEffect(() => {
    const followKeyboard = () => {
      if (following.current) bottom();
    };
    const show = Keyboard.addListener("keyboardDidShow", followKeyboard);
    const hide = Keyboard.addListener("keyboardDidHide", followKeyboard);
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const finishPinch = () => {
    if (pinch.current.distance) onFont?.(pinch.current.next);
    pinch.current.distance = 0;
    setZoom(null);
  };
  const resume = () => {
    dragging.current = false;
    following.current = true;
    history?.onResume();
    bottom();
  };
  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.container, { backgroundColor: palette.background }]}
      onMoveShouldSetResponderCapture={(event) =>
        Boolean(onFont) && distance(event) > 0
      }
      onResponderGrant={(event) => {
        dragging.current = false;
        pinch.current = {
          distance: distance(event),
          size: fontSize,
          next: fontSize,
        };
        setZoom(fontSize);
      }}
      onResponderMove={(event) => {
        const start = pinch.current;
        const span = distance(event);
        if (!start.distance || !span) return;
        start.next = scaledFont(start.size, span / start.distance);
        setZoom(start.next);
      }}
      onResponderRelease={finishPinch}
      onResponderTerminate={finishPinch}
      onResponderTerminationRequest={() => !pinch.current.distance}
    >
      <ScrollView
        ref={scroll}
        style={styles.container}
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        pinchGestureEnabled={false}
        alwaysBounceVertical
        scrollEnabled={zoom === null}
        scrollEventThrottle={32}
        indicatorStyle={scheme === "dark" ? "white" : "black"}
        onScrollBeginDrag={({ nativeEvent }) => {
          dragging.current = true;
          viewport.current.y = nativeEvent.contentOffset.y;
        }}
        onScrollEndDrag={() => {
          dragging.current = false;
        }}
        onMomentumScrollBegin={() => {
          dragging.current = true;
        }}
        onMomentumScrollEnd={() => {
          dragging.current = false;
        }}
        onScroll={({
          nativeEvent: { contentOffset, contentSize, layoutMeasurement },
        }) => {
          const view = viewport.current;
          const y = contentOffset.y;
          const delta = y - view.y;
          view.y = y;
          if (
            !dragging.current ||
            pinch.current.distance ||
            Math.abs(layoutMeasurement.height - view.height) > 1 ||
            Math.abs(contentSize.height - view.content) > 1
          )
            return;
          const remaining = contentSize.height - y - layoutMeasurement.height;
          if (delta < 0 && (remaining > 20 || y < -24) && canHold) {
            if (following.current) {
              following.current = false;
              history?.onHold();
            }
            if (y < 140 && canLoad && !loading && !error) history?.onMore();
          } else if (reading && delta > 0 && y > 0 && remaining < 8) resume();
        }}
        onLayout={({
          nativeEvent: {
            layout: { height },
          },
        }) => {
          const view = viewport.current;
          if (height !== view.height && following.current) bottom();
          view.height = height;
        }}
        onContentSizeChange={(_, height) => {
          const view = viewport.current;
          // Extra rows are prepended, so compensate by their measured height,
          // including every wrapped line, instead of counting terminal rows.
          if (following.current) bottom();
          else if (
            view.content &&
            height > view.content &&
            text !== lastText.current &&
            text.endsWith(lastText.current)
          ) {
            view.y = Math.max(0, view.y) + height - view.content;
            scroll.current?.scrollTo({ y: view.y, animated: false });
          }
          view.content = height;
          lastText.current = text;
        }}
      >
        {wrap ? (
          <View style={styles.page}>{output}</View>
        ) : (
          <ScrollView
            horizontal
            pinchGestureEnabled={false}
            contentContainerStyle={styles.page}
          >
            <View>{output}</View>
          </ScrollView>
        )}
      </ScrollView>
      {reading && (loading || error) ? (
        <Pressable
          accessibilityRole="button"
          disabled={loading}
          onPress={history?.onMore}
          style={[styles.float, styles.notice]}
        >
          <Text style={styles.label}>
            {loading ? "正在读取更早的输出…" : error}
          </Text>
        </Pressable>
      ) : null}
      {reading ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="回到最新输出"
          onPress={resume}
          style={[styles.float, styles.follow]}
        >
          <Text style={styles.label}>
            {changed ? "有新输出  ↓" : "回到最新  ↓"}
          </Text>
        </Pressable>
      ) : null}
      {zoom !== null ? (
        <View pointerEvents="none" style={[styles.float, styles.notice]}>
          <Text style={styles.label}>字号 {zoom}</Text>
        </View>
      ) : null}
    </View>
  );
});

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1 },
    page: { paddingVertical: 6, minWidth: "100%" },
    rows: { paddingHorizontal: 10 },
    prompt: { paddingVertical: 4 },
    edge: { position: "absolute", top: 0, bottom: 0, left: 0, width: 3 },
    output: {
      fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
      includeFontPadding: false,
    },
    float: {
      position: "absolute",
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 16,
      borderRadius: 22,
      backgroundColor: colors.panel,
      borderColor: colors.line,
      borderWidth: 1,
    },
    follow: { bottom: 10, right: 12 },
    notice: { alignSelf: "center", top: 8 },
    label: { color: colors.accent, fontSize: 13, fontWeight: "600" },
  }),
);
