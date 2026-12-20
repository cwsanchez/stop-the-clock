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
export const FEVER_EASY_TOLERANCE_CS = 10;

export const FEVER_DIFFICULTIES = [
  { key: 'normal', label: 'Normal' },
  { key: 'easy', label: 'Easy' },
];
export const DEFAULT_FEVER_DIFFICULTY = 'normal';

export function normalizeFeverDifficulty(difficulty) {
  return difficulty === 'easy' ? 'easy' : DEFAULT_FEVER_DIFFICULTY;
}

export function getFeverToleranceCs(difficulty = DEFAULT_FEVER_DIFFICULTY) {
  return normalizeFeverDifficulty(difficulty) === 'easy'
    ? FEVER_EASY_TOLERANCE_CS
    : FEVER_TOLERANCE_CS;
}

// Journey tempo: every normal boss defeat raises the tempo level by one, and
// each level narrows the hit window. Row = difficulty, column = tempo level
// (0 at the start of a run). Past the last column the window keeps
// narrowing by POST_CAP_STEP_CS per boss down to MIN_TOLERANCE_CS, so even a
// near-perfect player's run ends.
// Values are centiseconds and may be fractional (classifyPress works in
// ms): Normal loses 0.2 cs (2 ms a side) per boss, Easy 0.5 cs, so every
// defeat is a real step. Insanity is already exact-only: nothing to narrow.
// Tuned with the seeded steady-player sim in src/stores/journeySim.test.js.
export const TEMPO_TOLERANCE_CS = {
  easy: [10, 9.5, 9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5, 4.5, 4, 3.5, 3, 2.5, 2],
  normal: [5, 4.8, 4.6, 4.4, 4.2, 4, 3.8, 3.6, 3.4, 3.2, 3, 2.8, 2.6, 2.4, 2.2, 2],
  insanity: [0],
};

// After the table: this much narrower per boss, never below the floor.
export const POST_CAP_STEP_CS = 0.2;
export const MIN_TOLERANCE_CS = { easy: 0.5, normal: 0.5, insanity: 0 };

// The level-0 window of each difficulty.
export const JOURNEY_TOLERANCE_CS = {
  easy: TEMPO_TOLERANCE_CS.easy[0],
  normal: TEMPO_TOLERANCE_CS.normal[0],
  insanity: TEMPO_TOLERANCE_CS.insanity[0],
};

// Journey difficulties, easiest → hardest.
export const JOURNEY_DIFFICULTIES = [
  { key: 'easy', label: 'Easy' },
  { key: 'normal', label: 'Normal' },
  { key: 'insanity', label: 'Insanity' },
];
export const DEFAULT_JOURNEY_DIFFICULTY = 'normal';

export function getDifficultyLabel(difficulty) {
  const found = JOURNEY_DIFFICULTIES.find((d) => d.key === difficulty);
  return found ? found.label : 'Normal';
}

// Journey final-score multiplier per difficulty (easiest → hardest).
export const DIFFICULTY_SCORE_MULTIPLIERS = { easy: 1, normal: 1.5, insanity: 2 };

export function getDifficultyScoreMultiplier(difficulty) {
  return DIFFICULTY_SCORE_MULTIPLIERS[difficulty] ?? 1;
}

function tempoRow(difficulty) {
  return TEMPO_TOLERANCE_CS[difficulty] ? difficulty : 'normal';
}

// Rounded to 0.01 cs so repeated steps carry no float noise.
const roundCs = (cs) => Math.round(cs * 100) / 100;

// The highest tempo level that still changes anything for this difficulty:
// the table's last column plus the post-cap steps down to the floor.
export function getMaxTempoLevel(difficulty) {
  const key = tempoRow(difficulty);
  const row = TEMPO_TOLERANCE_CS[key];
  const last = row[row.length - 1];
  const steps = Math.ceil(roundCs((last - Math.min(MIN_TOLERANCE_CS[key], last)) / POST_CAP_STEP_CS));
  return row.length - 1 + steps;
}

// Hit window half-width (cs) at a tempo level. Level 0 is the start of a run.
export function getJourneyTolerance(difficulty, tempoLevel = 0) {
  const key = tempoRow(difficulty);
  const row = TEMPO_TOLERANCE_CS[key];
  const level = Math.min(Math.max(tempoLevel, 0), getMaxTempoLevel(key));
  if (level < row.length) return row[level];
  const floor = Math.min(MIN_TOLERANCE_CS[key], row[row.length - 1]);
  return Math.max(roundCs(row[row.length - 1] - (level - row.length + 1) * POST_CAP_STEP_CS), floor);
}

// Which target window a press belongs to. A window is centred on the target
// centisecond: for :00, a press at 4.97 and one at 5.03 share window 10; for
// .50 (Phantom Lord), 5.50 is window 11. Dividing the window's centre in
// centiseconds by 50 keeps exact integer ids for :00 (even) and :50 (odd)
// while remaining distinct and strictly increasing for any Marked Target
// centisecond (:25, :33, :66, :75, etc.).
export function getWindowId(pressMs, targetCs = 0) {
  const target = ((Math.floor(Number(targetCs) || 0) % 100) + 100) % 100;
  return (Math.round((pressMs - target * 10) / 1000) * 100 + target) / 50;
}

// Milliseconds from the start of the target centisecond, in [-500, 500):
// negative is early, 0–9 is on the target centisecond, 10+ is late.
export function getPressOffsetMs(pressMs, targetCs = 0) {
  const fromTarget = (((pressMs - targetCs * 10) % 1000) + 1000) % 1000; // [0, 1000)
  return fromTarget >= 500 ? fromTarget - 1000 : fromTarget;
}

// Hit quality, for feedback only (scoring never reads it):
//   PERFECT  the target centisecond itself (the hit that grows the multiplier)
//   GREAT    off it by at most HIT_TIER_GREAT_FRACTION of the window's reach
//   GOOD     anywhere else inside the window
// The fraction is of the current hit window, so the tiers narrow with tempo.
export const HIT_TIERS = { PERFECT: 'perfect', GREAT: 'great', GOOD: 'good' };
export const HIT_TIER_GREAT_FRACTION = 0.5;

// The tier of a hit `offsetMs` (getPressOffsetMs) from the target, judged
// with a window of `toleranceCs`. Only meaningful for presses that hit.
export function getHitTier(offsetMs, toleranceCs) {
  if (offsetMs >= 0 && offsetMs < 10) return HIT_TIERS.PERFECT;
  const off = offsetMs < 0 ? -offsetMs : offsetMs - 9; // ms outside the target cs
  return off <= HIT_TIER_GREAT_FRACTION * toleranceCs * 10 ? HIT_TIERS.GREAT : HIT_TIERS.GOOD;
}

// 'perfect' (exactly on target), 'near' (within tolerance) or 'miss'.
//
// Worked in milliseconds from the target: the target centisecond is
// [0, 10) ms, and a tolerance of N cs reaches N centiseconds either side,
// i.e. [-10N, 10N + 10) ms. For whole N that is exactly "the displayed
// centisecond is within N of the target". A fractional N (Journey's tempo
// table uses half steps) narrows the window by 5 ms a side per half step.
export function classifyPress(pressMs, toleranceCs, targetCs = 0) {
  const offset = getPressOffsetMs(pressMs, targetCs);
  if (offset >= 0 && offset < 10) return 'perfect';
  if (offset >= -toleranceCs * 10 && offset < toleranceCs * 10 + 10) return 'near';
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
//              miss leaves (1 / 0), and the `offsetMs` it landed at (accuracy stats only)
//   'hit'      inside the window; `points` earned, new multiplier/streak,
//              and the cosmetic `offsetMs` / `tier` (see getHitTier)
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
      offsetMs: getPressOffsetMs(pressMs, targetCs), // for accuracy stats only
      isPerfect: false,
      decayed: false,
      points: 0,
      oldMultiplier: multiplier,
      multiplier: 1,
      perfectStreak: 0,
    };
  }

  const offsetMs = getPressOffsetMs(pressMs, targetCs);
  const decayed = multiplier > 1 && shouldDecay(pressMs - lastHitMs);
  const baseMultiplier = decayed ? 1 : multiplier;
  const baseStreak = decayed ? 0 : perfectStreak;
  const isPerfect = quality === 'perfect';

  return {
    outcome: 'hit',
    windowId,
    isPerfect,
    decayed,
    offsetMs, // see getPressOffsetMs
    tier: getHitTier(offsetMs, toleranceCs), // cosmetic
    points: baseMultiplier * pointFactor,
    // The multiplier the hit was scored at (after any decay).
    oldMultiplier: baseMultiplier,
    multiplier: isPerfect ? Math.min(baseMultiplier + MULTIPLIER_STEP, MAX_MULTIPLIER) : baseMultiplier,
    perfectStreak: isPerfect ? baseStreak + 1 : 0,
  };
}

const round2 = (n) => Math.round(n * 100) / 100;

// Efficiency never counts for less than this, so a run always scores > 0.
export const MIN_EFFICIENCY = 0.01;

// Journey's end-of-run score, step by step. The end screen shows these
// numbers and journeyFinalScore() returns `final`, so the breakdown the
// player sees is the calculation itself:
//
//   rawScore + bossBonus + objectiveBonus = subtotal
//   subtotal × efficiency                  = afterEfficiency
//   afterEfficiency × difficultyMultiplier = final (rounded to 0.01)
//
// rawScore    points from hits (multiplier × power-ups × special ×3)
// bossBonus   the flat points for each mini-boss defeated
export function journeyScoreBreakdown({ rawScore, bossBonus = 0, objectiveBonus, efficiency, difficulty }) {
  const subtotal = rawScore + bossBonus + objectiveBonus;
  const usedEfficiency = Math.max(efficiency, MIN_EFFICIENCY);
  const afterEfficiency = subtotal * usedEfficiency;
  const difficultyMultiplier = getDifficultyScoreMultiplier(difficulty);
  return {
    rawScore,
    bossBonus,
    objectiveBonus,
    subtotal,
    efficiency: usedEfficiency,
    afterEfficiency,
    difficultyMultiplier,
    final: round2(afterEfficiency * difficultyMultiplier),
  };
}

export function journeyFinalScore(args) {
  return journeyScoreBreakdown(args).final;
}
