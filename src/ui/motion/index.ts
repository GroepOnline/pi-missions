/**
 * Motion engine surface for pi-missions.
 *
 * One shared clock, named durations/easings, sub-cell bars, steady-width
 * formatting. Renderers import names from here; they never own a timer.
 */

export { barFor, subCellBar, type BarOptions } from "./bar.js";
export {
  MotionClock,
  getMotionClock,
  setMotionClock,
  type FrameConsumer,
  type MotionClockOptions,
} from "./clock.js";
export {
  EASINGS,
  clamp01,
  cubicIn,
  cubicOut,
  decay,
  ease,
  easedProgress,
  expoOut,
  linear,
  phaseAt,
  sineInOut,
  spring,
  type EasingFn,
  type EasingName,
} from "./easing.js";
export {
  counter,
  durationLabel,
  elapsedLabel,
  percentLabel,
} from "./format.js";
export { AnimatedNumber, type AnimatedNumberOptions } from "./animation.js";
export {
  AMPLITUDE,
  BAR_WIDTH,
  DURATION,
  GLYPH,
  LAYOUT,
  MOTION_ELAPSED_MS,
  MOTION_FRAME_MS,
  MOTION_SETTLE_FRAMES,
  STEP_MARK,
  THRESHOLD,
} from "./tokens.js";
