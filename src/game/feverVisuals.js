// Pure visual bounds for the main clock (every mode) and Fever's high-streak
// look. Everything here is a number or a CSS string, so the caps are unit
// tested directly (src/game/feverVisuals.test.js) and Timer.js / App.js only
// apply them.
//
// Why these exist (M6 playtest): past ~15–20 s of Fever (4×–5× / Overdrive)
// the clock used to grow from 8rem to 10rem, which made "00:35:26" about
// 800 px wide — wider than the game card's grid column on desktop and the
// card itself on phones. The card then resized every second as the seconds
// glyphs changed width (the "box shake"), the digits clipped on phones, and
// the 0.15 s infinite clock jitter, 0.4 s badge pulse and 1 s card glow pulse
// stacked on top. These helpers keep the growth, the shake and the pop small
// and bounded.

// The clock's digits row is ~5.05 font-sizes wide ("00:00:00" in Orbitron
// plus the column gaps and em-sized separators). The digits are sized with
// container query units (cqi = 1% of the Timer's own width), so the row
// always fits the card it is in, on any screen, with ~8% to spare at the
// largest tier.
export const TIMER_BASE_FONT_REM = 8; // the old lg:text-9xl, now a ceiling
export const TIMER_BASE_FONT_CQI = 16.8;
// Fallback for browsers without container queries (min(rem, vw)).
export const TIMER_BASE_FONT_VW = 13;

// Fever growth tiers: the digits grow a little with the multiplier, never
// more than FEVER_TIMER_MAX_SCALE (it used to be 10rem / 8rem = 1.25×).
export const FEVER_TIMER_MAX_SCALE = 1.08;

export function getFeverTimerScale({ active = false, multiplier = 1, overdriveActive = false } = {}) {
  if (!active) return 1;
  if (overdriveActive || multiplier >= 4) return FEVER_TIMER_MAX_SCALE;
  if (multiplier >= 3) return 1.04;
  return 1;
}

const round3 = (n) => Math.round(n * 1000) / 1000;

// CSS font-size for the clock digits at `scale` (clamped to [1, max]).
// `min(rem cap, cqi)`: the rem cap keeps desktop digits crisp and
// comfortable, the cqi term keeps them inside the card on phones.
export function getTimerFontSize(scale = 1) {
  const s = Math.min(Math.max(Number(scale) || 1, 1), FEVER_TIMER_MAX_SCALE);
  return `min(${round3(TIMER_BASE_FONT_REM * s)}rem, ${round3(TIMER_BASE_FONT_CQI * s)}cqi)`;
}

// Same idea without container queries (older browsers keep this one: an
// unsupported cqi value is dropped, so Timer.js sets this first).
export function getTimerFallbackFontSize(scale = 1) {
  const s = Math.min(Math.max(Number(scale) || 1, 1), FEVER_TIMER_MAX_SCALE);
  return `min(${round3(TIMER_BASE_FONT_REM * s)}rem, ${round3(TIMER_BASE_FONT_VW * s)}vw)`;
}

// Fever clock shake: a gentle sway only at 4×+ / Overdrive, never more than
// FEVER_SHAKE_MAX_PX either way, and none at all with reduced motion.
// Returns null (no shake) or { amplitudePx, periodS }.
export const FEVER_SHAKE_MAX_PX = 1;

export function getFeverShake({
  active = false, multiplier = 1, overdriveActive = false, reducedMotion = false,
} = {}) {
  if (!active || reducedMotion) return null;
  if (overdriveActive || multiplier >= 5) return { amplitudePx: FEVER_SHAKE_MAX_PX, periodS: 0.5 };
  if (multiplier >= 4) return { amplitudePx: 0.6, periodS: 0.6 };
  return null;
}

// Framer keyframes for a shake (a soft side-to-side sway that settles).
export function feverShakeKeyframes(shake) {
  if (!shake) return null;
  const a = Math.min(Math.abs(shake.amplitudePx) || 0, FEVER_SHAKE_MAX_PX);
  return [0, -a, a, -a / 2, 0];
}

// The clock's lock-in pop on a hit. Classic / Weenie keep the original
// 1.06 pop; Fever hits every second, so the pop shrinks as the clock grows
// (the popped size never goes past ~1.11× the base clock).
export const LOCK_IN_SCALE = 1.06;
export const FEVER_LOCK_IN_MAX_EFFECTIVE = 1.11;

export function getLockInScale({ fever = false, timerScale = 1 } = {}) {
  if (!fever) return LOCK_IN_SCALE;
  const s = Math.max(Number(timerScale) || 1, 1);
  return round3(Math.min(LOCK_IN_SCALE, FEVER_LOCK_IN_MAX_EFFECTIVE / s));
}

// Lock-in brightness flash: softer in Fever at 3×+ where the digits already
// carry a strong glow (a 1.32 flash every second read as a strobe).
export function getLockInBrightness({ fever = false, multiplier = 1 } = {}) {
  return fever && multiplier >= 3 ? 1.15 : 1.32;
}

// The Fever game card's glow pulse (box-shadow only, never a transform).
// Slower than before (1 s / 0.9 s) so it breathes rather than throbs.
export function getFeverCardGlowAnimation({
  active = false, multiplier = 1, overdriveActive = false, reducedMotion = false,
} = {}) {
  if (!active || reducedMotion) return null;
  if (overdriveActive) return 'overdrive-glow 1.6s ease-in-out infinite';
  if (multiplier >= 3) return 'fire-glow 1.8s ease-in-out infinite';
  return null;
}
