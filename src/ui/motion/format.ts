// ═══════════════════════════════════════════════════════════════════════════
// Steady-width formatting. Numbers that grow must not shift the columns to
// their right, or the dashboard jumps every time a count gains a digit.
// ═══════════════════════════════════════════════════════════════════════════

/** Fixed-width percentage: `  0%`, ` 42%`, `100%`. */
export function percentLabel(ratio: number, width = 3): string {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  return `${String(Math.round(clamped * 100)).padStart(width, " ")}%`;
}

/** Right-aligned counter with a reserved width. */
export function counter(value: number, width: number): string {
  return String(value).padStart(width, " ");
}

/**
 * Elapsed time with a stable unit and zero-padded seconds. Minutes are
 * truncated, so a long-running feature reads `20min 04s` rather than jumping
 * from `20min` to `21min`.
 */
export function elapsedLabel(ms: number): string {
  const totalSeconds = Math.max(
    0,
    Math.floor((Number.isFinite(ms) ? ms : 0) / 1000)
  );
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    return `${hours}h ${String(minutes % 60).padStart(2, "0")}min ${String(seconds).padStart(2, "0")}s`;
  }
  return `${minutes}min ${String(seconds).padStart(2, "0")}s`;
}

/** Compact human duration for summaries (`850ms`, `12.5s`, `4m 07s`, `1h 02m`). */
export function durationLabel(ms: number): string {
  const value = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  if (value < 1000) return `${Math.round(value)}ms`;
  if (value < 60_000) return `${(value / 1000).toFixed(1)}s`;
  if (value < 3_600_000) {
    return `${Math.floor(value / 60_000)}m ${String(Math.floor((value % 60_000) / 1000)).padStart(2, "0")}s`;
  }
  return `${Math.floor(value / 3_600_000)}h ${String(Math.floor((value % 3_600_000) / 60_000)).padStart(2, "0")}m`;
}
