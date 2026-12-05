// ═══════════════════════════════════════════════════════════════════════════
// Time-based animated values. Phase comes from a wall-clock anchor, never
// from a frame counter, so repaint jitter changes smoothness, not speed.
// Retargeting starts from the displayed value: motion interpolates instead of
// restarting from zero.
// ═══════════════════════════════════════════════════════════════════════════

import { clamp01, ease, type EasingName } from "./easing.js";

export interface AnimatedNumberOptions {
  durationMs: number;
  easing?: EasingName;
}

export class AnimatedNumber {
  private from: number;
  private to: number;
  private startMs: number;
  private durationMs: number;
  private readonly easingName: EasingName;

  constructor(initial: number, options: AnimatedNumberOptions, now = 0) {
    this.from = initial;
    this.to = initial;
    this.startMs = now;
    // Non-finite durations can never settle; treat them as instant.
    this.durationMs = Number.isFinite(options.durationMs)
      ? Math.max(0, options.durationMs)
      : 0;
    this.easingName = options.easing ?? "cubicOut";
  }

  get target(): number {
    return this.to;
  }

  get duration(): number {
    return this.durationMs;
  }

  setTarget(target: number, now: number, durationMs?: number): void {
    const next = Number.isFinite(target) ? target : this.to;
    if (next === this.to) return;
    // Sample the displayed value under the duration currently on screen. A new
    // leg may be shorter than the one it interrupts; applying it first would
    // evaluate this instant against the new curve and jump the value forward.
    const displayed = this.valueAt(now);
    if (durationMs !== undefined) {
      this.durationMs = Number.isFinite(durationMs)
        ? Math.max(0, durationMs)
        : 0;
    }
    // Interpolate from what is on screen, not from the previous target.
    this.from = displayed;
    this.to = next;
    this.startMs = now;
    if (this.durationMs === 0) this.from = next;
  }

  valueAt(now: number): number {
    if (this.durationMs <= 0) return this.to;
    const t = clamp01((now - this.startMs) / this.durationMs);
    return this.from + (this.to - this.from) * ease(this.easingName, t);
  }

  settled(now: number): boolean {
    return (
      this.durationMs <= 0 ||
      now - this.startMs >= this.durationMs ||
      this.from === this.to
    );
  }
}
