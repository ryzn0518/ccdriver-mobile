import { darkColors, lightColors } from "./ui/theme.ts";

export type ThemeMode = "system" | "light" | "dark";
export type ColorScheme = "light" | "dark";
export const sessionColors = [
  { id: "default", label: "默认", dark: "#0c0e10", light: "#f5f5f2" },
  { id: "slate", label: "石墨", dark: "#1b2026", light: "#e8ebef" },
  { id: "blue", label: "海蓝", dark: "#102136", light: "#e7effb" },
  { id: "green", label: "森林", dark: "#14291e", light: "#e7f2e8" },
  { id: "plum", label: "葡萄", dark: "#281b30", light: "#f1e9f7" },
  { id: "amber", label: "暖沙", dark: "#2d2417", light: "#faf0db" },
] as const;
export type SessionColor = (typeof sessionColors)[number]["id"];
export interface SessionAppearance {
  preset: SessionColor;
  background?: string;
  foreground?: string;
}
export function isThemeMode(value: unknown): value is ThemeMode {
  return value === "system" || value === "light" || value === "dark";
}
export function normalizeHex(value: string) {
  const candidate = value.trim();
  return /^#?[0-9a-f]{6}$/i.test(candidate)
    ? "#" + candidate.replace(/^#/, "").toLowerCase()
    : null;
}
export function readSessionAppearance(
  value: unknown,
): SessionAppearance | undefined {
  if (
    !value ||
    typeof value !== "object" ||
    !("preset" in value) ||
    !sessionColors.some((color) => color.id === value.preset)
  )
    return;
  return {
    preset: value.preset as SessionColor,
    ...("background" in value &&
    typeof value.background === "string" &&
    normalizeHex(value.background)
      ? { background: normalizeHex(value.background)! }
      : {}),
    ...("foreground" in value &&
    typeof value.foreground === "string" &&
    normalizeHex(value.foreground)
      ? { foreground: normalizeHex(value.foreground)! }
      : {}),
  };
}

function rgb(value: string): readonly number[] | null {
  if (/^#[0-9a-f]{6}$/i.test(value))
    return [1, 3, 5].map((index) =>
      Number.parseInt(value.slice(index, index + 2), 16),
    );
  const match = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(value);
  return match
    ? match.slice(1).map((n) => Math.max(0, Math.min(255, Number(n))))
    : null;
}
function luminance(color: readonly number[]) {
  const values = color
    .map((channel) => channel / 255)
    .map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
  return values[0]! * 0.2126 + values[1]! * 0.7152 + values[2]! * 0.0722;
}
export function contrastRatio(a: string, b: string) {
  const left = rgb(a),
    right = rgb(b);
  if (!left || !right) return 0;
  const x = luminance(left),
    y = luminance(right);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function readableColor(foreground: string, background: string) {
  const source = rgb(foreground),
    ground = rgb(background);
  if (!ground) return foreground;
  const target =
    contrastRatio("#ffffff", background) >= contrastRatio("#000000", background)
      ? 255
      : 0;
  if (!source) return target ? "#ffffff" : "#000000";
  if (contrastRatio(foreground, background) >= 4.5) return foreground;
  for (let step = 1; step <= 20; step++) {
    const color =
      "#" +
      source
        .map((channel) =>
          Math.round(channel + ((target - channel) * step) / 20)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("");
    if (contrastRatio(color, background) >= 4.5) return color;
  }
  return target ? "#ffffff" : "#000000";
}

const darkAnsi = [
  "#242a32",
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
const lightAnsi = [
  "#242a32",
  "#a03737",
  "#386529",
  "#825800",
  "#2e5e9e",
  "#78439a",
  "#23656c",
  "#59615a",
  "#646b74",
  "#b53a3a",
  "#417834",
  "#916600",
  "#386eb2",
  "#8a50a8",
  "#267c80",
  "#ffffff",
];
export function terminalPalette(
  scheme: ColorScheme,
  appearance?: SessionAppearance,
) {
  const app = scheme === "light" ? lightColors : darkColors;
  const preset =
    sessionColors.find((color) => color.id === appearance?.preset) ??
    sessionColors[0];
  const background = appearance?.background ?? preset[scheme];
  const light =
    contrastRatio("#000000", background) > contrastRatio("#ffffff", background);
  const foreground = readableColor(
    appearance?.foreground ?? (light ? "#20261d" : "#ecefe7"),
    background,
  );
  return {
    background,
    foreground,
    accent: readableColor(app.accent, background),
    muted: readableColor(light ? "#667160" : "#a5aab3", background),
    ansi: light ? lightAnsi : darkAnsi,
  };
}
export type TerminalPalette = ReturnType<typeof terminalPalette>;
export function terminalPaint(
  segment: { fg?: string; bg?: string; inverse?: boolean },
  palette: TerminalPalette,
) {
  const resolve = (value?: string) => {
    if (!value) return undefined;
    const slot = /^var\(--ansi-(\d+)\)$/.exec(value);
    return slot ? palette.ansi[Number(slot[1])] : value;
  };
  const background =
    segment.inverse && segment.bg === "#fafafa"
      ? palette.foreground
      : resolve(segment.bg);
  const foreground =
    segment.inverse && segment.fg === "#0a0a0a"
      ? palette.background
      : resolve(segment.fg);
  return {
    foreground: readableColor(
      foreground ?? palette.foreground,
      background ?? palette.background,
    ),
    background,
  };
}
