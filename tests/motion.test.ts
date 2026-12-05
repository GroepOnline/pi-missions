import { describe, expect, it } from "vitest";
import type { TUI } from "@earendil-works/pi-tui";
import {
  AnimatedNumber,
  BAR_WIDTH,
  DURATION,
  EASINGS,
  getMotionClock,
  MotionClock,
  phaseAt,
  setMotionClock,
  subCellBar,
  barFor,
  counter,
  durationLabel,
  elapsedLabel,
  percentLabel,
} from "../src/ui/motion/index.js";
import { progressBar } from "../src/utils/context.js";
import { createMission } from "../src/core/state.js";
import { missionControlOverlay } from "../src/ui/dashboard.js";

function overlayHarness() {
  const mission = createMission("Motion", "Animate the overlay");
  mission.milestones[0]!.features[0]!.status = "done";
  mission.milestones[0]!.features[1]!.status = "done";
  // No running feature: the only motion is the fill travelling to 2/3.
  mission.activeFeatureId = undefined;
  for (const f of mission.milestones[0]!.features) f.startedAt = undefined;
  const tui = {
    hideOverlay: () => {
      /* empty */
    },
    requestRender: () => {
      /* empty */
    },
  } as unknown as TUI;
  return { mission, tui };
}

// ── A virtual clock: no wall time, no timers, deterministic frames ────────────

function virtualClock(startMs = 1_000) {
  let nowMs = startMs;
  const pending: { fn: () => void; dueAt: number; id: number }[] = [];
  let id = 0;
  const clock = new MotionClock({
    now: () => nowMs,
    schedule: (fn, delayMs) => {
      const item = { fn, dueAt: nowMs + delayMs, id: ++id };
      pending.push(item);
      return item.id;
    },
    cancel: (handle) => {
      const index = pending.findIndex((p) => p.id === handle);
      if (index >= 0) pending.splice(index, 1);
    },
  });
  const advance = (ms: number) => {
    const target = nowMs + ms;
    for (;;) {
      const next = pending
        .filter((p) => p.dueAt <= target)
        .sort((a, b) => a.dueAt - b.dueAt)[0];
      if (!next) break;
      pending.splice(pending.indexOf(next), 1);
      nowMs = Math.max(nowMs, next.dueAt);
      next.fn();
    }
    nowMs = target;
  };
  // Move the wall clock without firing timers: the next fired frame is "late".
  const jump = (ms: number) => {
    nowMs += ms;
  };
  return { clock, advance, jump, pending, now: () => nowMs };
}

describe("phaseAt", () => {
  it("derives phase from wall clock, not from frame count", () => {
    expect(phaseAt(0, 1000)).toBe(0);
    expect(phaseAt(250, 1000)).toBeCloseTo(0.25);
    expect(phaseAt(500, 1000, 250)).toBeCloseTo(0.25);
  });

  it("wraps phases at the period and never goes negative", () => {
    expect(phaseAt(1250, 1000)).toBeCloseTo(0.25);
    expect(phaseAt(-250, 1000)).toBeCloseTo(0.75);
  });

  it("returns 0 for a non-positive period", () => {
    expect(phaseAt(500, 0)).toBe(0);
    expect(phaseAt(500, -10)).toBe(0);
  });
});

describe("easing", () => {
  it("maps 0..1 onto 0..1 and clamps outside", () => {
    for (const fn of Object.values(EASINGS)) {
      expect(fn(0)).toBeCloseTo(0, 6);
      expect(fn(1)).toBeCloseTo(1, 6);
      expect(fn(-1)).toBeCloseTo(0, 6);
      expect(fn(2)).toBeCloseTo(1, 6);
    }
  });

  it("spring lands exactly on 1 with bounded overshoot", () => {
    for (let t = 0; t <= 1.0001; t += 0.01) {
      const v = EASINGS.spring(t);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1.02);
    }
    expect(EASINGS.spring(1)).toBeCloseTo(1, 12);
  });
});

describe("AnimatedNumber", () => {
  it("moves monotonically and never overshoots its target", () => {
    const a = new AnimatedNumber(0, { durationMs: 400, easing: "cubicOut" }, 0);
    a.setTarget(1, 0);
    let previous = a.valueAt(0);
    for (let t = 0; t <= 400; t += 40) {
      const value = a.valueAt(t);
      expect(value).toBeGreaterThanOrEqual(previous - 1e-9);
      expect(value).toBeLessThanOrEqual(1 + 1e-9);
      previous = value;
    }
    expect(a.settled(400)).toBe(true);
    expect(a.valueAt(400)).toBeCloseTo(1);
  });

  it("retargets from the displayed value so motion interpolates", () => {
    const a = new AnimatedNumber(0, { durationMs: 400, easing: "linear" }, 0);
    a.setTarget(1, 0);
    const halfway = a.valueAt(200);
    a.setTarget(0.25, 200);
    expect(a.valueAt(200)).toBeCloseTo(halfway);
    expect(a.valueAt(600)).toBeCloseTo(0.25);
  });

  it("continues from the displayed value when a retarget shortens the duration", () => {
    // Entry -> move is the overlay's real transition: 360 ms opening curve,
    // then 180 ms per progress change. Sampling after the duration swap would
    // re-evaluate this instant on the shorter curve and jump the value.
    const a = new AnimatedNumber(0, { durationMs: 360, easing: "linear" }, 0);
    a.setTarget(1, 0);
    const displayed = a.valueAt(100);
    expect(displayed).toBeCloseTo(100 / 360);

    a.setTarget(0.5, 100, 180);
    expect(a.valueAt(100)).toBeCloseTo(displayed);
    // Halfway through the retarget the value must still be interpolating; an
    // instant retarget would already read 0.5.
    const mid = a.valueAt(190);
    expect(mid).toBeGreaterThan(displayed);
    expect(mid).toBeLessThan(0.5);
    expect(a.valueAt(280)).toBeCloseTo(0.5);
  });

  it("produces deterministic values for the same timeline", () => {
    const run = () => {
      const a = new AnimatedNumber(
        0,
        { durationMs: 320, easing: "sineInOut" },
        0
      );
      a.setTarget(0.8, 0);
      return [0, 80, 160, 240, 320].map((t) => a.valueAt(t));
    };
    expect(run()).toEqual(run());
  });

  it("is settled at construction when target equals initial value", () => {
    const a = new AnimatedNumber(5, { durationMs: DURATION.move }, 0);
    expect(a.settled(0)).toBe(true);
  });

  it("treats a non-finite duration as instant so the value can settle", () => {
    const nan = new AnimatedNumber(0, { durationMs: Number.NaN }, 0);
    nan.setTarget(1, 0);
    expect(nan.valueAt(0)).toBe(1);
    expect(nan.settled(0)).toBe(true);
    const inf = new AnimatedNumber(
      0,
      { durationMs: Number.POSITIVE_INFINITY },
      0
    );
    inf.setTarget(1, 0);
    expect(inf.settled(0)).toBe(true);
  });
});

describe("subCellBar", () => {
  it("renders eighth-block partials instead of coarse steps", () => {
    expect(subCellBar(0, 4)).toBe("[░░░░]");
    expect(subCellBar(1, 4)).toBe("[████]");
    expect(subCellBar(0.5, 4)).toBe("[██░░]");
    expect(subCellBar(1 / 32, 4)).toBe("[▏░░░]");
    expect(subCellBar(3 / 32, 4)).toBe("[▍░░░]");
  });

  it("uses only whole cells at exact boundaries", () => {
    for (let cells = 0; cells <= 8; cells++) {
      expect(subCellBar(cells / 8, 8)).toBe(
        `[${"█".repeat(cells)}${"░".repeat(8 - cells)}]`
      );
    }
  });

  it("clamps out-of-range and non-finite ratios", () => {
    expect(subCellBar(-1, 4)).toBe("[░░░░]");
    expect(subCellBar(2, 4)).toBe("[████]");
    expect(subCellBar(Number.NaN, 4)).toBe("[░░░░]");
  });

  it("honours a zero width", () => {
    expect(subCellBar(0.5, 0)).toBe("[]");
  });

  it("keeps barFor identical to the old output at whole-cell boundaries", () => {
    expect(progressBar(0, 0, 10)).toBe("[░░░░░░░░░░]");
    expect(progressBar(5, 10, 10)).toBe("[█████░░░░░]");
    expect(progressBar(10, 10, 10)).toBe("[██████████]");
    expect(progressBar(3, 3, 2)).toBe("[██]");
    expect(progressBar(11, 10, 10)).toBe("[██████████]");
    expect(barFor(5, 10, 10)).toBe("[█████░░░░░]");
    expect(barFor(0, 0, 10)).toBe("[░░░░░░░░░░]");
    expect(barFor(10, 10, 10)).toBe("[██████████]");
    expect(barFor(11, 10, 10)).toBe("[██████████]");
    expect(progressBar(1, 3, BAR_WIDTH.mission).length).toBe(
      BAR_WIDTH.mission + 2
    );
  });
});

describe("steady-width formatting", () => {
  it("pads percentages to a stable width", () => {
    expect(percentLabel(0)).toBe("  0%");
    expect(percentLabel(0.42)).toBe(" 42%");
    expect(percentLabel(1)).toBe("100%");
    expect(percentLabel(Number.NaN)).toBe("  0%");
  });

  it("pads counters to a reserved width", () => {
    expect(counter(5, 3)).toBe("  5");
    expect(counter(150, 3)).toBe("150");
  });

  it("renders elapsed time with a stable unit and zero-padded seconds", () => {
    expect(elapsedLabel(0)).toBe("0min 00s");
    expect(elapsedLabel(20 * 60_000 + 4000)).toBe("20min 04s");
    expect(elapsedLabel(61 * 60_000)).toBe("1h 01min 00s");
  });

  it("renders compact durations", () => {
    expect(durationLabel(850)).toBe("850ms");
    expect(durationLabel(12_500)).toBe("12.5s");
    expect(durationLabel(247_000)).toBe("4m 07s");
    expect(durationLabel(3_720_000)).toBe("1h 02m");
  });
});

describe("MotionClock", () => {
  it("stops completely when the last lease is released", () => {
    const { clock, advance, pending } = virtualClock();
    const frames: number[] = [];
    const release = clock.lease({
      id: "solo",
      intervalMs: 80,
      onFrame: (now) => {
        frames.push(now);
      },
    });

    expect(clock.activeCount).toBe(1);
    expect(clock.running).toBe(true);
    advance(80);
    expect(frames).toHaveLength(1);

    release();
    expect(clock.activeCount).toBe(0);
    expect(clock.running).toBe(false);
    expect(pending).toHaveLength(0);

    const painted = clock.paintedFrames;
    advance(10_000);
    expect(clock.paintedFrames).toBe(painted);
    expect(frames).toHaveLength(1);
  });

  it("paints zero frames at rest", () => {
    const { clock, advance } = virtualClock();
    advance(5000);
    expect(clock.activeCount).toBe(0);
    expect(clock.running).toBe(false);
    expect(clock.paintedFrames).toBe(0);
  });

  it("releases a lease whose consumer returns false", () => {
    const { clock, advance } = virtualClock();
    let ticks = 0;
    clock.lease({
      id: "burst",
      intervalMs: 80,
      onFrame: () => {
        ticks += 1;
        return ticks < 2;
      },
    });

    advance(80);
    expect(ticks).toBe(1);
    expect(clock.activeCount).toBe(1);
    advance(80);
    expect(ticks).toBe(2);
    expect(clock.activeCount).toBe(0);
    expect(clock.running).toBe(false);
  });

  it("keeps a slow consumer from starving a fast one", () => {
    const { clock, advance } = virtualClock();
    const fast: number[] = [];
    const slow: number[] = [];
    const releaseFast = clock.lease({
      id: "fast",
      intervalMs: 80,
      onFrame: (now) => {
        fast.push(now);
      },
    });
    const releaseSlow = clock.lease({
      id: "slow",
      intervalMs: 1000,
      onFrame: (now) => {
        slow.push(now);
      },
    });

    advance(1000);
    expect(fast).toHaveLength(12);
    expect(slow).toHaveLength(1);

    releaseFast();
    advance(1000);
    expect(slow).toHaveLength(2);
    releaseSlow();
  });

  it("replaces a lease with the same id and shares one timer", () => {
    const { clock } = virtualClock();
    const first: number[] = [];
    const second: number[] = [];
    clock.lease({
      id: "same",
      intervalMs: 80,
      onFrame: (now) => {
        first.push(now);
      },
    });
    clock.lease({
      id: "same",
      intervalMs: 80,
      onFrame: (now) => {
        second.push(now);
      },
    });
    expect(clock.activeCount).toBe(1);
    clock.dispose();
    expect(clock.running).toBe(false);
  });

  it("reschedules the armed timer when a new lease is due sooner", () => {
    const { clock, advance } = virtualClock();
    const fast: number[] = [];
    const slow: number[] = [];
    clock.lease({
      id: "slow",
      intervalMs: 1000,
      onFrame: (now) => {
        slow.push(now);
      },
    });
    clock.lease({
      id: "fast",
      intervalMs: 80,
      onFrame: (now) => {
        fast.push(now);
      },
    });

    advance(80);
    expect(fast).toHaveLength(1);
    expect(slow).toHaveLength(0);
    clock.dispose();
  });

  it("ignores a stale release after the same id is re-leased", () => {
    const { clock } = virtualClock();
    const stale = clock.lease({
      id: "same",
      intervalMs: 80,
      onFrame: () => {
        /* empty */
      },
    });
    clock.lease({
      id: "same",
      intervalMs: 80,
      onFrame: () => {
        /* empty */
      },
    });
    stale();
    expect(clock.activeCount).toBe(1);
    expect(clock.running).toBe(true);
    clock.dispose();
  });

  it("clears every consumer on dispose", () => {
    const { clock, pending } = virtualClock();
    clock.lease({
      id: "a",
      intervalMs: 80,
      onFrame: () => {
        /* empty */
      },
    });
    clock.lease({
      id: "b",
      intervalMs: 1000,
      onFrame: () => {
        /* empty */
      },
    });
    clock.dispose();
    expect(clock.activeCount).toBe(0);
    expect(pending).toHaveLength(0);
  });

  it("anchors phase to the shared clock so a late frame lands on the wall-clock position", () => {
    const { clock, advance, jump } = virtualClock();
    const seen: number[] = [];
    const anchor = clock.now();
    clock.lease({
      id: "phase",
      intervalMs: 80,
      onFrame: (now) => {
        seen.push(phaseAt(now, 400, anchor));
      },
    });

    advance(80);
    expect(seen[0]).toBeCloseTo(0.2);
    // The next frame arrives 240 ms late: it lands on the wall-clock phase,
    // skipping intermediate positions instead of drifting behind real time.
    jump(240);
    advance(1);
    expect(seen).toHaveLength(2);
    expect(seen.at(-1)).toBeCloseTo(0.8);
    clock.dispose();
  });

  it("is deterministic across an identical virtual timeline", () => {
    const run = () => {
      const { clock, advance } = virtualClock();
      const values: number[] = [];
      const animated = new AnimatedNumber(
        0,
        { durationMs: 240, easing: "cubicOut" },
        clock.now()
      );
      animated.setTarget(1, clock.now());
      clock.lease({
        id: "fill",
        intervalMs: 80,
        onFrame: (now) => {
          values.push(animated.valueAt(now));
          if (animated.settled(now)) return false;
        },
      });
      advance(80);
      advance(80);
      advance(80);
      clock.dispose();
      return values;
    };
    expect(run()).toEqual(run());
  });

  it("shares one process-wide clock and can be replaced for tests", () => {
    const original = getMotionClock();
    const replacement = virtualClock().clock;
    setMotionClock(replacement);
    expect(getMotionClock()).toBe(replacement);
    setMotionClock(original);
    expect(getMotionClock()).toBe(original);
  });

  it("leases frames only while a fill is travelling and stops at rest", () => {
    const { clock, advance, pending } = virtualClock();
    setMotionClock(clock);
    try {
      const { mission, tui } = overlayHarness();
      const component = missionControlOverlay(mission)(tui);
      component.render(80);

      expect(clock.activeCount).toBe(1);
      advance(80);
      expect(clock.paintedFrames).toBeGreaterThan(0);

      // DURATION.move + one frame of slack, then the lease releases itself.
      advance(DURATION.entry + DURATION.move + 160);
      expect(clock.activeCount).toBe(0);
      expect(clock.running).toBe(false);
      expect(pending).toHaveLength(0);

      const painted = clock.paintedFrames;
      advance(5000);
      expect(clock.paintedFrames).toBe(painted);
      component.dispose();
    } finally {
      setMotionClock(null);
    }
  });

  it("renders a settled bar and no clock when nothing is moving", () => {
    const { clock, advance, pending } = virtualClock();
    setMotionClock(clock);
    try {
      const mission = createMission("Still", "Nothing running");
      mission.activeFeatureId = undefined;
      for (const f of mission.milestones[0]!.features) {
        f.status = "pending";
        f.startedAt = undefined;
      }
      const tui = {
        hideOverlay: () => {
          /* empty */
        },
        requestRender: () => {
          /* empty */
        },
      } as unknown as TUI;
      const component = missionControlOverlay(mission)(tui);
      const lines = component.render(80);
      expect(lines.some((l) => l.includes("Progress:"))).toBe(true);
      expect(clock.activeCount).toBe(0);
      advance(2000);
      expect(pending).toHaveLength(0);
      expect(clock.paintedFrames).toBe(0);
      component.dispose();
    } finally {
      setMotionClock(null);
    }
  });

  it("releases every lease on dispose so an idle session does not spin", () => {
    const { clock } = virtualClock();
    setMotionClock(clock);
    try {
      const { mission, tui } = overlayHarness();
      mission.milestones[0]!.features[2]!.status = "active";
      mission.milestones[0]!.features[2]!.startedAt = clock.now() - 20 * 60_000;
      mission.activeFeatureId = mission.milestones[0]!.features[2]!.id;
      const component = missionControlOverlay(mission)(tui);
      component.render(80);

      expect(clock.activeCount).toBeGreaterThan(0);
      expect(component.render(80).some((l) => l.includes("Active 20min"))).toBe(
        true
      );

      component.dispose();
      expect(clock.activeCount).toBe(0);
      expect(clock.running).toBe(false);
    } finally {
      setMotionClock(null);
    }
  });

  it("does not lease the elapsed clock for a completed feature", () => {
    const { clock, advance, pending } = virtualClock();
    setMotionClock(clock);
    try {
      const { mission, tui } = overlayHarness();
      const done = mission.milestones[0]!.features[0]!;
      done.status = "done";
      done.startedAt = clock.now() - 5 * 60_000;
      // /mission done leaves activeFeatureId pointing at the finished feature.
      mission.activeFeatureId = done.id;
      const component = missionControlOverlay(mission)(tui);
      component.render(80);

      advance(DURATION.entry + 160);
      expect(clock.activeCount).toBe(0);
      expect(pending).toHaveLength(0);
      expect(component.render(80).some((l) => l.includes("⏱ Active"))).toBe(
        false
      );
      component.dispose();
    } finally {
      setMotionClock(null);
    }
  });
});
