// Pure scoring rules for Fever and Journey. No React, stores or timers:
// every decision is made from the numbers passed in, so the same press at
// the same game-clock time always gets the same result.
//
// All times are game-clock milliseconds (the value `getElapsedNow()` gives
// at the moment of input).

// Multiplier: +0.5 per perfect, capped at 5.
export const MULTIPLIER_STEP = 0.5;
export const MAX_MULTIPLIER = 5;

// The multiplier resets on a hit that comes this long (or longer) after the
// previous hit. Two hits in back-to-back :00 windows are at most ~1.22 s
// apart (Easy: .90 → next .10), and skipping a whole window puts them at
// least ~1.78 s apart, so 1.5 s means "you skipped a second", whatever the
// difficulty or which side of :00 each hit landed on.
export const DECAY_AFTER_MS = 1500;

// How far from the target centisecond still counts as a hit.
export const FEVER_TOLERANCE_CS = 5;
export const JOURNEY_TOLERANCE_CS = { easy: 10, normal: 5, insanity: 0 };

// Journey final-score multiplier per difficulty (easiest → hardest).
export const DIFFICULTY_SCORE_MULTIPLIERS = { easy: 1, normal: 1.5, insanity: 2 };

export function getDifficultyScoreMultiplier(difficulty) {
  return DIFFICULTY_SCORE_MULTIPLIERS[difficulty] ?? 1;
}

export function getJourneyTolerance(difficulty) {
  return JOURNEY_TOLERANCE_CS[difficulty] ?? JOURNEY_TOLERANCE_CS.normal;
}

// Which target window a press belongs to. A window is centred on the target
// centisecond: for :00, a press at 4.97 and one at 5.03 share window 5. The
// ids for :00 windows are even and those for .50 windows (Phantom Lord) odd,
// so they never collide and always increase with time.
export function getWindowId(pressMs, targetCs = 0) {
  const half = targetCs === 50 ? 1 : 0;
  return 2 * Math.round((pressMs - half * 500) / 1000) + half;
}

// 'perfect' (exactly on target), 'near' (within tolerance) or 'miss'.
export function classifyPress(pressMs, toleranceCs, targetCs = 0) {
  const cs = Math.floor(pressMs / 10) % 100;
  const raw = Math.abs(cs - targetCs);
  const distance = Math.min(raw, 100 - raw);
  if (distance === 0) return 'perfect';
  if (distance <= toleranceCs) return 'near';
  return 'miss';
}

export function shouldDecay(msSinceLastHit) {
  return msSinceLastHit >= DECAY_AFTER_MS;
}

// Judges one press.
//
// Input:
//   pressMs        game-clock time of the press
//   lastHitMs      game-clock time of the previous hit (or the run start)
//   lastWindowId   window id of the previous judged press, or null
//   multiplier     current multiplier
//   perfectStreak  current perfect streak
//   toleranceCs    hit window half-width in centiseconds
//   targetCs       0 normally, 50 while Phantom Lord is active
//   pointFactor    extra point multipliers (power-ups, special boss)
//
// Output `outcome`:
//   'ignored'  a press in a window that was already judged: no hit, no miss,
//              nothing changes
//   'miss'     outside the window; multiplier/streak are what an unprotected
//              miss leaves (1 / 0)
//   'hit'      inside the window; `points` earned, new multiplier/streak
export function judgePress({
  pressMs,
  lastHitMs,
  lastWindowId = null,
  multiplier = 1,
  perfectStreak = 0,
  toleranceCs,
  targetCs = 0,
  pointFactor = 1,
}) {
  const windowId = getWindowId(pressMs, targetCs);

  if (lastWindowId !== null && windowId <= lastWindowId) {
    return {
      outcome: 'ignored',
      windowId: lastWindowId,
      isPerfect: false,
      decayed: false,
      points: 0,
      oldMultiplier: multiplier,
      multiplier,
      perfectStreak,
    };
  }

  const quality = classifyPress(pressMs, toleranceCs, targetCs);
  if (quality === 'miss') {
    return {
      outcome: 'miss',
      windowId,
      isPerfect: false,
      decayed: false,
      points: 0,
      oldMultiplier: multiplier,
      multiplier: 1,
      perfectStreak: 0,
    };
  }

  const decayed = multiplier > 1 && shouldDecay(pressMs - lastHitMs);
  const baseMultiplier = decayed ? 1 : multiplier;
  const baseStreak = decayed ? 0 : perfectStreak;
  const isPerfect = quality === 'perfect';

  return {
    outcome: 'hit',
    windowId,
    isPerfect,
    decayed,
    points: baseMultiplier * pointFactor,
    // The multiplier the hit was scored at (after any decay).
    oldMultiplier: baseMultiplier,
    multiplier: isPerfect ? Math.min(baseMultiplier + MULTIPLIER_STEP, MAX_MULTIPLIER) : baseMultiplier,
    perfectStreak: isPerfect ? baseStreak + 1 : 0,
  };
}

const round2 = (n) => Math.round(n * 100) / 100;

// Journey's end-of-run score. `rawScore` already includes each boss's +50.
export function journeyFinalScore({ rawScore, objectiveBonus, efficiency, difficulty }) {
  const base = (rawScore + objectiveBonus) * Math.max(efficiency, 0.01);
  return round2(base * getDifficultyScoreMultiplier(difficulty));
}
