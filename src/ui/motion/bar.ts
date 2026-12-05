// ═══════════════════════════════════════════════════════════════════════════
// Sub-cell bars. A terminal cell is wide, so fill is measured in eighths:
// 8 sub-cells per cell means progress reads as travel, not as a step ladder.
// ═══════════════════════════════════════════════════════════════════════════

import { GLYPH } from "./tokens.js";

export interface BarOptions {
  full?: string;
  empty?: string;
  partial?: readonly string[];
  hasBrackets?: boolean;
}

/** Fill fraction 0..1 into a fixed-width bar with eighth-block partial cells. */
export function subCellBar(
  ratio: number,
  width: number,
  options: BarOptions = {}
): string {
  const full = options.full ?? GLYPH.full;
  const empty = options.empty ?? GLYPH.empty;
  const partial = options.partial ?? GLYPH.partial;
  const brackets = options.hasBrackets ?? true;

  if (!(width > 0)) return brackets ? "[]" : "";
  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  const eighths = Math.round(clamped * width * 8);
  const whole = Math.floor(eighths / 8);
  const remainder = eighths % 8;

  const head = full.repeat(whole);
  const partialCell = remainder > 0 ? (partial[remainder] ?? full) : "";
  const tailCells = Math.max(0, width - whole - (partialCell ? 1 : 0));
  const body = `${head}${partialCell}${empty.repeat(tailCells)}`;

  return brackets ? `[${body}]` : body;
}

/** Bar from a done/total count pair. A zero total renders an empty bar. */
export function barFor(
  done: number,
  total: number,
  width: number,
  options?: BarOptions
): string {
  if (!(total > 0)) return subCellBar(0, width, options);
  return subCellBar(done / total, width, options);
}
