// Extracted from AltanS/collie (MIT), d7d7ca2. See licenses/collie-MIT.txt.
import type { AnsiSegment } from "../ansi.ts";

export interface FrameRow {
    segments: AnsiSegment[];
}

const RUN_FLAGS = ["bold", "dim", "italic", "underline", "strike"] as const;

export function readIsUnstyled(rows: readonly FrameRow[]): boolean { return rows.every((row) => row.segments.every((run) => run.fg === undefined && RUN_FLAGS.every((flag) => run[flag] !== true))); }

export { type AnsiSegment };
