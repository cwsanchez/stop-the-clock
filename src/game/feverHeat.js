// Pure Fever 2.0 rules: Heat Charge, 5× Overdrive Wave, and 1-slip Heat Shield.
// No React, stores, or timers — every decision is derived from the numbers passed in.
//
// Heat Charge rules ("in a row"):
//   - Each near-hit (inside tolerance, not exact perfect) adds 1 Heat pip.
//   - Every FEVER_HEAT_MAX (4) near-hits complete a charge: Heat resets to 0
//     and the multiplier steps up +MULTIPLIER_STEP (+0.5×), capped at MAX_MULTIPLIER (5×).
//   - An exact perfect still steps the multiplier +0.5× immediately. It does NOT
//     break the near-hit streak (Heat pips are preserved), and does not add a pip.
//   - Multiplier decay (>= DECAY_AFTER_MS since previous hit) resets Heat to 0
//     (and ends any active Overdrive) before applying the new hit.
//   - A Heat Shield save resets Heat to 0, drops multiplier to 3×, ends Overdrive,
//     and consumes the shield.
//   - At MAX_MULTIPLIER (5×), Heat stays at 0 (multiplier is already capped).
//   - Applies identically on Normal and Easy Fever.

import { MULTIPLIER_STEP, MAX_MULTIPLIER } from './judge';

export const FEVER_HEAT_MAX = 4;
export const FEVER_OVERDRIVE_DURATION_MS = 12000;
export const FEVER_OVERDRIVE_POINT_FACTOR = 2;
export const FEVER_SHIELD_DROP_MULTIPLIER = 3;

// Whether an Overdrive Wave is still active at exact game-clock time `nowMs`.
export function isOverdriveActiveAt(overdriveActive, overdriveEndMs, nowMs) {
  return Boolean(overdriveActive) && Number(nowMs) < Number(overdriveEndMs);
}

// Remaining Overdrive duration in ms (never negative).
export function getOverdriveRemainingMs(overdriveActive, overdriveEndMs, nowMs) {
  if (!isOverdriveActiveAt(overdriveActive, overdriveEndMs, nowMs)) return 0;
  return Math.max(0, Number(overdriveEndMs) - Number(nowMs));
}

// Advances Fever Heat and multiplier after a judged hit.
//
// Inputs:
//   heat              current Heat pips (0..FEVER_HEAT_MAX - 1) before this hit
//   multiplierAfter   multiplier returned by judgePress (already includes decay
//                     and any instant +0.5× from an exact perfect)
//   isPerfect         whether this hit was an exact perfect
//   chainReset        true if the gap since the previous hit was >= DECAY_AFTER_MS
//                     (even if multiplier was already 1×)
//
// Returns:
//   { heat, multiplier, heatCharged }
export function applyFeverHeat({
  heat = 0,
  multiplierAfter = 1,
  isPerfect = false,
  chainReset = false,
}) {
  const baseHeat = chainReset
    ? 0
    : Math.max(0, Math.min(FEVER_HEAT_MAX - 1, Math.floor(Number(heat) || 0)));

  if (multiplierAfter >= MAX_MULTIPLIER) {
    return {
      heat: 0,
      multiplier: MAX_MULTIPLIER,
      heatCharged: false,
    };
  }

  if (isPerfect) {
    // Perfect keeps existing near-hit progress without adding a pip.
    return {
      heat: baseHeat,
      multiplier: multiplierAfter,
      heatCharged: false,
    };
  }

  // Near-hit: add 1 pip; at FEVER_HEAT_MAX, reset Heat to 0 and step multiplier +0.5×.
  const nextHeat = baseHeat + 1;
  if (nextHeat >= FEVER_HEAT_MAX) {
    const stepped = Math.min(multiplierAfter + MULTIPLIER_STEP, MAX_MULTIPLIER);
    return {
      heat: 0,
      multiplier: stepped,
      heatCharged: stepped > multiplierAfter,
    };
  }

  return {
    heat: nextHeat,
    multiplier: multiplierAfter,
    heatCharged: false,
  };
}

// True when a hit transitions the multiplier into MAX_MULTIPLIER (5×) from below.
export function didTriggerOverdrive(oldMultiplier, newMultiplier) {
  return oldMultiplier < MAX_MULTIPLIER && newMultiplier >= MAX_MULTIPLIER;
}

// Resolves a Fever press's Overdrive / Heat Shield state transitions.
// Pure helper used by useGameStore.feverPress().
export function resolveFeverHitOverdrive({
  pressMs,
  oldMultiplier,
  newMultiplier,
  overdriveActive,
  overdriveEndMs,
  heatShield,
}) {
  const currentlyActive = isOverdriveActiveAt(overdriveActive, overdriveEndMs, pressMs);

  if (didTriggerOverdrive(oldMultiplier, newMultiplier)) {
    return {
      overdriveActive: true,
      overdriveEndMs: pressMs + FEVER_OVERDRIVE_DURATION_MS,
      heatShield: true,
      overdriveStarted: true,
    };
  }

  if (currentlyActive) {
    return {
      overdriveActive: true,
      overdriveEndMs,
      heatShield: Boolean(heatShield),
      overdriveStarted: false,
    };
  }

  return {
    overdriveActive: false,
    overdriveEndMs: 0,
    heatShield: false,
    overdriveStarted: false,
  };
}

// Multiplier left after a Heat Shield absorbs a slip (drops from 5× to 3×;
// never raises multiplier if it had already decayed below 3×).
export function getShieldDropMultiplier(currentMultiplier) {
  return Math.min(Number(currentMultiplier) || 1, FEVER_SHIELD_DROP_MULTIPLIER);
}

// Whether a mistimed HIT! press at `pressMs` is absorbed by the Heat Shield.
export function canAbsorbFeverSlip({ overdriveActive, overdriveEndMs, heatShield, pressMs }) {
  return Boolean(heatShield) && isOverdriveActiveAt(overdriveActive, overdriveEndMs, pressMs);
}
