// ═══════════════════════════════════════════════════════════════════════════
// Motion tokens — the single source of durations, cadences and glyph budgets.
// Renderers pick a name from here; they never carry their own number.
// ═══════════════════════════════════════════════════════════════════════════

/** Frame budget for travelling motion. One clock, ~12.5 FPS. */
export const MOTION_FRAME_MS = 80;

/** Elapsed-time cadence. A mission clock does not need to repaint faster. */
export const MOTION_ELAPSED_MS = 1000;

/** Frames a step transition is allowed to occupy before it settles. */
export const MOTION_SETTLE_FRAMES = 3;

/** Settle burst glyph sequence: a step lands, then rests. */
export const DURATION = {
  instant: 0,
  entry: 360,
  move: 180,
  settle: 900,
  flash: 240,
  breathe: 2400,
} as const;

export const AMPLITUDE = {
  pulse: 0.18,
  flash: 0.35,
  trail: 4,
} as const;

export const BAR_WIDTH = {
  mission: 16,
  milestone: 12,
  detail: 24,
  token: 20,
  compact: 10,
} as const;

export const LAYOUT = {
  rule: 76,
  detailRule: 78,
  goal: 88,
  title: 68,
  description: 70,
  note: 72,
  listNote: 82,
  handoff: 76,
  reason: 60,
} as const;

export const THRESHOLD = {
  staleFeatureMs: 600_000,
  noisyToolCalls: 50,
} as const;

export const GLYPH = {
  full: "█",
  empty: "░",
  rule: "─",
  heavyRule: "═",
  /** Eighth-block partials: 8 sub-cells per terminal cell. */
  partial: ["", "▏", "▎", "▍", "▌", "▋", "▊", "▉"] as const,
} as const;

export const STEP_MARK = {
  settle: ["◇", "◆", "▶"] as const,
  rest: "▶",
} as const;
