import { expect, it } from "vitest";
import {
  terminalLines,
  terminalParagraphs,
  scaledFont,
} from "./terminalText.ts";
const plain = (text: string, columns: number | null) =>
  terminalLines(text, columns)
    .map((l) => l.segments.map((s) => s.text).join(""))
    .join("\n");
it("removes screen padding while retaining indentation, text and ANSI paint", () => {
  const text = "  \x1b[32m中文 output\x1b[0m   \n\n   \n";
  expect(plain(text, 30)).toBe("  中文 output");
  expect(
    terminalLines(text, 30)[0]?.segments.some((s) => s.fg !== undefined),
  ).toBe(true);
  expect(plain(text, null)).toBe("  中文 output   ");
});
it("shortens only decorative borders and preserves long commands for native wrapping", () => {
  expect(plain("╭" + "─".repeat(130) + "╮", 32)).toHaveLength(32);
  const command = "    echo " + "long_argument_".repeat(20);
  expect(plain(command, 32)).toBe(command);
  expect(plain("hello\n\nworld", 32)).toBe("hello\n\nworld");
});

it("batches native paragraphs while preserving line breaks, prompt colours and long content", () => {
  const text = [
    "❯ 检查部署",
    "\x1b[31m❯ red\x1b[0m",
    ...Array.from({ length: 1000 }, (_, i) => String(i)),
  ].join("\n");
  const paragraphs = terminalParagraphs(text, 42);
  expect(
    paragraphs.map((r) => r.segments.map((s) => s.text).join("")).join("\n"),
  ).toEqual(text.replaceAll(/\x1b\[[0-9]+m/g, ""));
  expect(paragraphs[0]?.segments[0]?.fg).toBe("var(--ansi-6)");
  expect(paragraphs[1]?.segments.find((s) => s.text.includes("red"))?.fg).toBe(
    "var(--ansi-1)",
  );
  expect(paragraphs[2]?.segments).toHaveLength(1);
  expect(paragraphs.length).toBe(22);
});
it("bounds pinch sizes to the same range as the menu", () => {
  expect([0.2, 1, 1.25, 4].map((scale) => scaledFont(13, scale))).toEqual([
    10, 13, 16, 22,
  ]);
});

it("highlights unstyled Herdr text without losing content or spacing in either layout", () => {
  const sample = [
    "› 检查这个仓库",
    "• Explored",
    "  └ Read src/ui/TerminalOutput.tsx:45",
    "  $ pnpm test --watch",
    "✓ 测试通过",
    "Warning: slower than usual",
    "Error: no match",
    "⏺ 执行 `git status` 检查 **结果**",
  ].join("\n");
  for (const columns of [35, null]) {
    const paragraphs = terminalParagraphs(sample, columns);
    expect(
      paragraphs.map((p) => p.segments.map((s) => s.text).join("")).join("\n"),
    ).toBe(sample);
    expect(paragraphs[0]?.band).toBe("prompt");
    const runs = paragraphs.flatMap((p) => p.segments);
    const color = (token: string) =>
      runs.find((s) => s.text.includes(token))?.fg;
    expect(runs.find((s) => s.text.includes("检查这个仓库"))?.bold).toBe(true);
    expect(color("Explored")).toBe("var(--ansi-4)");
    expect(color("Read")).toBe("var(--ansi-4)");
    expect(color("src/ui/TerminalOutput.tsx:45")).toBe("var(--ansi-6)");
    expect(color("pnpm")).toBe("var(--ansi-3)");
    expect(color("--watch")).toBe("var(--ansi-5)");
    expect(color("✓")).toBe("var(--ansi-2)");
    expect(color("Warning:")).toBe("var(--ansi-3)");
    expect(color("Error:")).toBe("var(--ansi-1)");
    expect(color("`git status`")).toBe("var(--ansi-6)");
    expect(color("**结果**")).toBe("var(--ansi-3)");
  }
});

it("does not paint list bullets as deleted lines and handles unified and numbered diffs", () => {
  const bands = (s: string) => terminalParagraphs(s, 40).map((p) => p.band);
  expect(bands("- item A\n- item B")).toEqual([undefined]);
  expect(bands("  - a\n  - b\n  + c")).toEqual(["removed", "added"]);
  expect(bands("@@ -2 +2 @@\n-old\n+new")).toEqual([
    undefined,
    "removed",
    "added",
  ]);
  expect(bands("   12 +const a = 42")).toEqual(["added"]);
});

it("leaves explicit ANSI foreground, background, emphasis and inverse untouched", () => {
  const rows = terminalParagraphs(
    "\x1b[34;43;1mError: detail\x1b[0m\n\x1b[7m❯ selected\x1b[0m",
    40,
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]?.band).toBeUndefined();
  expect(rows[0]?.segments[0]).toMatchObject({
    fg: "var(--ansi-4)",
    bg: "var(--ansi-3)",
    bold: true,
  });
  expect(rows[0]?.segments.at(-1)?.inverse).toBe(true);
});
