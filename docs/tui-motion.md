# TUI motion model

pi-missions renders a pull-based terminal UI: the host calls
`Component.render(width)` and asks for a new frame only when something calls
`tui.requestRender()`. Motion therefore has to be a property of the renderer,
not of a loop inside the extension. `src/ui/motion/` is that property.

## One clock, leased

`MotionClock` (`src/ui/motion/clock.ts`) owns the only timer. A surface leases
frames while it is travelling and releases them when it settles:

```ts
const release = getMotionClock().lease({
  id: "mission-control-1:fill",
  intervalMs: MOTION_FRAME_MS,
  onFrame: (now, tick) => {
    // paint, then return false to release
  },
});
```

- **Zero consumers, zero timer.** `release()` on the last lease cancels the
  timer, so an idle session paints no frames and burns no CPU.
- **One timer for every surface.** Leases carry their own cadence; the clock
  schedules the soonest due consumer, so an 80 ms fill and a 1000 ms elapsed
  clock share a single handle.
- **Replacement by id.** Re-leasing an id replaces the consumer instead of
  stacking a second timer.
- **Injectable time.** `now`, `schedule`, `cancel` are constructor options and
  `setMotionClock()` swaps the process-wide instance, so tests run a virtual
  timeline with no wall clock and no timers.

## Time, not frames

Every animated value is a pure function of wall-clock time.

- `AnimatedNumber` (`animation.ts`) stores `from`, `to`, `startMs`, and
  returns `from + (to - from) * ease(name, t)`. A late frame lands on the
  later wall-clock phase, so it can skip intermediate rendered positions but
  never drifts behind real elapsed time.
- Retargeting starts from the _displayed_ value, so a fill interrupted halfway
  continues from where it is instead of restarting from zero.
- `phaseAt(now, periodMs, anchorMs)` returns a wrapped 0..1 phase anchored to a
  wall-clock instant, for anything that has to breathe or pulse.
- `decay()` and `easedProgress()` are the same idea for one-shot bursts.

Nothing reads `Math.random()` or a frame counter, so two renders of the same
state at the same instants produce identical strings.

## Tokens

Motion constants live in `tokens.ts`; widgets pick named cadences, durations
and bar widths from there instead of inventing their own.

| Group      | Names                                                                                                                                                     |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cadence    | `MOTION_FRAME_MS` (80), `MOTION_ELAPSED_MS` (1000)                                                                                                        |
| Durations  | `DURATION.entry` (360), `.move` (180), `.settle` (900), `.flash` (240), `.breathe` (2400)                                                                 |
| Easing     | `linear`, `sineInOut`, `cubicIn`, `cubicOut`, `expoOut`, `spring`                                                                                         |
| Bars       | `BAR_WIDTH.mission` (16), `.milestone` (12), `.detail` (24), `.token` (20), `.compact` (10)                                                               |
| Layout     | `LAYOUT.rule` (76), `.detailRule` (78), `.goal` (88), `.title` (68), `.description` (70), `.note` (72), `.listNote` (82), `.handoff` (76), `.reason` (60) |
| Thresholds | `THRESHOLD.staleFeatureMs` (600000), `.noisyToolCalls` (50)                                                                                               |
| Glyphs     | `GLYPH.full` / `.empty` / `.rule` / `.partial`, `STEP_MARK`                                                                                               |

Bar fills use `cubicOut`; `spring` is reserved for decorative flourishes because
it is allowed to overshoot slightly (under 2%) before landing on 1.

## Sub-cell bars

A terminal cell is wide, so a 12-cell bar only offers 12 positions. `subCellBar`
splits each cell into eighths with partial block glyphs (`▏▎▍▌▋▊▉`), which gives
a 16-cell mission bar 128 positions and turns progress into travel instead of a
step ladder.

Exact ratios land on whole cells, so `barFor(done, total, width)` matches the
previous `[█████░░░░░]` output at cell boundaries (`0/0`, `10/10`, `11/10`,
pinned in `tests/motion.test.ts`); off-boundary ratios emit one partial glyph.
`progressBar` keeps the legacy whole-cell contract pinned by
`tests/context.test.ts`.

## Steady width

`format.ts` keeps columns from shifting when a number gains a digit:
`percentLabel` pads to `  0%` / ` 42%` / `100%`, `counter` right-aligns into a
reserved width, and `elapsedLabel` renders `20min 04s` (truncated minutes,
zero-padded seconds) rather than a minute-rounded counter that jumps.

## What animates

The Mission Control overlay leases frames only for travelling values:

| Surface                 | Motion                                                                                                          |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- |
| Mission progress bar    | `AnimatedNumber` retargets to `done/total` with `DURATION.entry` on open and `DURATION.move` on change          |
| Selected feature AC bar | same retarget, so navigating between features interpolates instead of snapping                                  |
| Elapsed clock           | `activityNotes()` renders `⏱ Active 20min 04s` and leases a 1 s frame while an active feature has a `startedAt` |
| Milestone bars          | sub-cell fill, no timer                                                                                         |

`dispose()` releases every lease, so closing the overlay returns the shared
clock to zero consumers. An overlay that is open but settled holds no fill
lease either: it releases itself on the frame that lands on the target. The
elapsed lease only exists while a feature is actually running, so a settled
overlay with no running feature is fully lease-free.
