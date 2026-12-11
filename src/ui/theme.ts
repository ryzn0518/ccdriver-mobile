export const darkColors = {
  screen: "#0c0e10",
  panel: "#15181c",
  input: "#1c2025",
  line: "#292e35",
  ink: "#f2f1ed",
  secondary: "#b2b6bd",
  muted: "#737b86",
  accent: "#d1e7bc",
  blocked: "#e7b77e",
  working: "#a6bedf",
  done: "#b6d39f",
  idle: "#a5aab3",
  unknown: "#737b86",
  attention: "#241e18",
};

export type ThemeColors = { [Key in keyof typeof darkColors]: string };
export const lightColors: ThemeColors = {
  screen: "#f5f5f2",
  panel: "#ffffff",
  input: "#e9ece6",
  line: "#d2d8cf",
  ink: "#1d241b",
  secondary: "#4d584b",
  muted: "#667160",
  accent: "#335f2c",
  blocked: "#92501c",
  working: "#345f91",
  done: "#356525",
  idle: "#596256",
  unknown: "#667160",
  attention: "#fff0dc",
};

export const statusLabels = {
  blocked: "需要处理",
  working: "工作中",
  done: "待查看",
  idle: "等待输入",
  unknown: "终端",
};
