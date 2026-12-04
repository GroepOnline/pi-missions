// ═══════════════════════════════════════════════════════════════════════════
// Pure easing helpers. Every curve maps 0..1 onto 0..1 and is independent of
// the renderer, so a frame can be pinned in a unit test.
// ═══════════════════════════════════════════════════════════════════════════

export type EasingName =
  "linear" | "sineInOut" | "cubicIn" | "cubicOut" | "expoOut" | "spring";

export type EasingFn = (t: number) => number;

export function clamp01(t: number): number {
  if (!Number.isFinite(t)) return 0;
  return t <= 0 ? 0 : t >= 1 ? 1 : t;
}

export const linear: EasingFn = (t) => clamp01(t);

export const sineInOut: EasingFn = (t) => {
  const x = clamp01(t);
  return 0.5 - Math.cos(Math.PI * x) / 2;
};

export const cubicIn: EasingFn = (t) => {
  const x = clamp01(t);
  return x * x * x;
};

export const cubicOut: EasingFn = (t) => {
  const x = clamp01(t);
  return 1 - (1 - x) ** 3;
};

export const expoOut: EasingFn = (t) => {
  const x = clamp01(t);
  return x >= 1 ? 1 : 1 - 2 ** (-10 * x);
};

/**
 * Damped spring. Overshoot stays under 2% and the curve lands exactly on 1.
 * The (1 - t) envelope forces f(0) = 0 and f(1) = 1. Bar fills use cubicOut:
 * a ratio must not overshoot, a decorative flourish may.
 */
export const spring: EasingFn = (t) => {
  const x = clamp01(t);
  return 1 - Math.exp(-12 * x) * Math.cos(8 * x) * (1 - x);
};

export const EASINGS: Record<EasingName, EasingFn> = {
  linear,
  sineInOut,
  cubicIn,
  cubicOut,
  expoOut,
  spring,
};

export function ease(name: EasingName, t: number): number {
  return EASINGS[name](t);
}

/** Eased fraction of elapsed time, clamped to the 0..1 window. */
export function easedProgress(
  startMs: number,
  durationMs: number,
  nowMs: number,
  name: EasingName = "linear"
): number {
  if (durationMs <= 0) return 1;
  return EASINGS[name](clamp01((nowMs - startMs) / durationMs));
}

/** Wrapped 0..1 phase of a loop, anchored so speed is wall-clock, not frames. */
export function phaseAt(nowMs: number, periodMs: number, anchorMs = 0): number {
  if (!(periodMs > 0)) return 0;
  const offset = (((nowMs - anchorMs) % periodMs) + periodMs) % periodMs;
  return offset / periodMs;
}

/** 1 at the start of a burst, 0 once it has fully decayed. */
export function decay(
  nowMs: number,
  startMs: number,
  durationMs: number
): number {
  if (!(durationMs > 0) || nowMs >= startMs + durationMs) return 0;
  if (nowMs <= startMs) return 1;
  return 1 - phaseAt(nowMs, durationMs, startMs);
}
