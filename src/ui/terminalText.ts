import { highlightRows } from "./terminalHighlight.ts";
import type { TerminalBand } from "../appearance.ts";
import { parseAnsi, type AnsiSegment } from "../vendor/collie/ansi.ts";
import { splitLines, lineText } from "../vendor/collie/blocks.ts";
const borderOnly = /^[\s\u2500-\u257f\u2581-\u2594\u2012-\u2015]+$/u;
export function terminalLines(text: string, columns: number | null) {
  const lines = splitLines(parseAnsi(text));
  while (lines.length && !lineText(lines.at(-1)!).trim()) lines.pop();
  if (columns === null) return lines;
  return lines.map((line) => {
    const segments: AnsiSegment[] = [...line.segments];
    while (segments.length && !segments.at(-1)!.text.trimEnd()) segments.pop();
    if (segments.length) {
      const last = segments.at(-1)!;
      segments[segments.length - 1] = { ...last, text: last.text.trimEnd() };
    }
    const value = segments.map((s) => s.text).join("");
    if (value.length > columns && borderOnly.test(value)) {
      const glyphs = Array.from(value.trim());
      const middle =
        glyphs.find((c) =>
          /^[─━═╌╍┄┅┈┉─\u2581-\u2594\u2012-\u2015]$/u.test(c),
        ) ?? " ";
      return {
        segments: [
          {
            ...segments.find((s) => s.text.trim())!,
            text:
              glyphs[0] +
              middle.repeat(Math.max(1, columns - 2)) +
              glyphs.at(-1),
          },
        ],
      };
    }
    return { segments };
  });
}

// Keep selectable native paragraphs bounded even for very wide 1,000-line
// captures. Plain text needs no individual React view per row or newline.
export function terminalParagraphs(text: string, columns: number | null) {
  const paragraphs: { segments: AnsiSegment[]; band?: TerminalBand }[] = [];
  let paragraph: AnsiSegment[] = [];
  const append = (segment: AnsiSegment) => {
    const last = paragraph.at(-1);
    if (
      last &&
      last.fg === segment.fg &&
      last.bg === segment.bg &&
      Boolean(last.bold) === Boolean(segment.bold) &&
      Boolean(last.italic) === Boolean(segment.italic) &&
      Boolean(last.dim) === Boolean(segment.dim) &&
      Boolean(last.underline) === Boolean(segment.underline) &&
      Boolean(last.strike) === Boolean(segment.strike) &&
      Boolean(last.inverse) === Boolean(segment.inverse) &&
      last.muted === segment.muted
    ) {
      last.text += segment.text;
    } else paragraph.push({ ...segment });
  };
  const rows = highlightRows(terminalLines(text, columns));
  let count = 0;
  for (const line of rows) {
    if (!count || count >= 48 || paragraphs.at(-1)?.band !== line.band) {
      paragraph = [];
      paragraphs.push({ segments: paragraph, band: line.band });
      count = 0;
    } else append({ text: "\n", style: {}, muted: false });
    count++;
    for (const segment of line.segments) append(segment);
  }
  return paragraphs;
}

export function scaledFont(size: number, scale: number) {
  return Math.min(22, Math.max(10, Math.round(size * scale)));
}
