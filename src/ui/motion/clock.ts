// ═══════════════════════════════════════════════════════════════════════════
// The one clock. Every animated surface leases a frame consumer here and
// releases it once it settles. With no consumers the timer is torn down, so
// a static dashboard costs zero frames and zero CPU.
//
// Pure in time: consumers receive `now` and derive their own phase, so a
// late frame lands on the wall-clock position instead of drifting behind it.
// ═══════════════════════════════════════════════════════════════════════════

import { MOTION_FRAME_MS } from "./tokens.js";

export interface FrameConsumer {
  /** Stable id; re-leasing the same id replaces the old consumer. */
  id: string;
  /** Called with wall-clock time. Return false to release the lease. */
  onFrame(now: number, tick: number): boolean | void;
  /** Optional cadence override, clamped to the frame budget. */
  intervalMs?: number;
}

export interface MotionClockOptions {
  now?: () => number;
  /** Injected by tests; returns the timer handle. */
  schedule?: (fn: () => void, delayMs: number) => unknown;
  cancel?: (handle: unknown) => void;
}

interface Lease {
  consumer: FrameConsumer;
  dueAt: number;
  tick: number;
  intervalMs: number;
}

export class MotionClock {
  private readonly leases = new Map<string, Lease>();
  private readonly readNow: () => number;
  private readonly schedule: (fn: () => void, delayMs: number) => unknown;
  private readonly cancel: (handle: unknown) => void;
  private handle: unknown | null = null;
  private armed = false;
  private armedFor = Number.POSITIVE_INFINITY;
  private frames = 0;

  constructor(options: MotionClockOptions = {}) {
    this.readNow = options.now ?? (() => Date.now());
    this.schedule =
      options.schedule ??
      ((fn, delayMs) => {
        const handle = setTimeout(fn, delayMs);
        // The clock is ambient: never hold the process open on its account.
        (handle as { unref?: () => void }).unref?.();
        return handle;
      });
    this.cancel =
      options.cancel ??
      ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  }

  /** Wall-clock time the scheduler is anchored to. */
  now(): number {
    return this.readNow();
  }

  /** Number of live consumers. Zero means the clock is stopped. */
  get activeCount(): number {
    return this.leases.size;
  }

  /** True while a frame is scheduled. */
  get running(): boolean {
    return this.armed;
  }

  /** Total frames painted since construction. A rest state leaves this still. */
  get paintedFrames(): number {
    return this.frames;
  }

  /** Lease frames. The returned function releases the lease early. */
  lease(consumer: FrameConsumer): () => void {
    const requested = consumer.intervalMs ?? MOTION_FRAME_MS;
    const intervalMs = Number.isFinite(requested)
      ? Math.max(1, Math.round(requested))
      : MOTION_FRAME_MS;
    const dueAt = this.readNow() + intervalMs;
    const entry: Lease = { consumer, dueAt, tick: 0, intervalMs };
    this.leases.set(consumer.id, entry);
    this.arm();
    return () => {
      // Re-leasing the same id replaces the entry; a stale release must not
      // delete the newer lease.
      if (this.leases.get(consumer.id) === entry) this.release(consumer.id);
    };
  }

  release(id: string): void {
    this.leases.delete(id);
    if (this.leases.size === 0) this.stop();
  }

  /** Drop every consumer and cancel the timer. */
  dispose(): void {
    this.leases.clear();
    this.stop();
  }

  private stop(): void {
    this.armed = false;
    this.armedFor = Number.POSITIVE_INFINITY;
    if (this.handle !== null) {
      this.cancel(this.handle);
      this.handle = null;
    }
  }

  private arm(): void {
    if (this.leases.size === 0) return;
    const now = this.readNow();
    let dueAt = Number.POSITIVE_INFINITY;
    for (const lease of this.leases.values()) {
      dueAt = Math.min(dueAt, lease.dueAt);
    }
    const fireAt = Math.max(now, dueAt);
    if (this.armed && fireAt >= this.armedFor) return;
    // A new lease may be due before the armed timer: cancel and re-arm so the
    // sooner consumer is not held back by an older, later deadline.
    if (this.handle !== null) {
      this.cancel(this.handle);
      this.handle = null;
    }
    this.armed = true;
    this.armedFor = fireAt;
    this.handle = this.schedule(() => this.tick(), fireAt - now);
  }

  private tick(): void {
    this.armed = false;
    this.armedFor = Number.POSITIVE_INFINITY;
    this.handle = null;
    if (this.leases.size === 0) return;

    const now = this.readNow();
    let painted = false;
    const released: string[] = [];

    for (const [id, lease] of this.leases) {
      if (now < lease.dueAt) continue;
      lease.tick += 1;
      const keep = lease.consumer.onFrame(now, lease.tick);
      if (keep === false) {
        released.push(id);
        continue;
      }
      lease.dueAt = now + lease.intervalMs;
      painted = true;
    }

    for (const id of released) this.leases.delete(id);
    if (painted) this.frames += 1;
    if (this.leases.size === 0) this.stop();
    else this.arm();
  }
}

/** Process-wide clock. Components lease from this; they never own a timer. */
let shared: MotionClock | null = null;

export function getMotionClock(): MotionClock {
  if (!shared) shared = new MotionClock();
  return shared;
}

/** Test hook: replace or clear the shared clock. */
export function setMotionClock(clock: MotionClock | null): void {
  shared?.dispose();
  shared = clock;
}
