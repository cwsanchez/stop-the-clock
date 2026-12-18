import {
  judgePress,
  classifyPress,
  getWindowId,
  shouldDecay,
  journeyFinalScore,
  getDifficultyScoreMultiplier,
  getJourneyTolerance,
  getMaxTempoLevel,
  journeyScoreBreakdown,
  DECAY_AFTER_MS,
  TEMPO_TOLERANCE_CS,
  JOURNEY_TOLERANCE_CS,
  DIFFICULTY_SCORE_MULTIPLIERS,
  FEVER_TOLERANCE_CS,
  FEVER_EASY_TOLERANCE_CS,
  FEVER_DIFFICULTIES,
  DEFAULT_FEVER_DIFFICULTY,
  normalizeFeverDifficulty,
  getFeverToleranceCs,
  getPressOffsetMs,
  getHitTier,
  HIT_TIERS,
  POST_CAP_STEP_CS,
  MIN_TOLERANCE_CS,
  HIT_TIER_GREAT_FRACTION,
} from './judge';

// A fresh run started at 0 ms with nothing judged yet.
const fresh = { lastHitMs: 0, lastWindowId: null, multiplier: 1, perfectStreak: 0 };

describe('classifyPress: hit/miss boundaries', () => {
  test.each([
    [5000, 'perfect'], // :00
    [5009, 'perfect'], // still cs 00
    [5010, 'near'], // :01
    [5059, 'near'], // :05, the last near cs at ±5
    [5060, 'miss'], // :06
    [4950, 'near'], // :95
    [4949, 'miss'], // :94
    [5500, 'miss'], // :50
  ])('%i ms at ±5 cs is %s', (ms, expected) => {
    expect(classifyPress(ms, 5)).toBe(expected);
  });

  test('Easy (±10) and Insanity (0) windows', () => {
    expect(classifyPress(5109, 10)).toBe('near');
    expect(classifyPress(5110, 10)).toBe('miss');
    expect(classifyPress(4900, 10)).toBe('near');
    expect(classifyPress(4899, 10)).toBe('miss');
    expect(classifyPress(5000, 0)).toBe('perfect');
    expect(classifyPress(5010, 0)).toBe('miss');
    expect(classifyPress(4990, 0)).toBe('miss');
  });

  test('a .50 target (Phantom Lord)', () => {
    expect(classifyPress(5500, 5, 50)).toBe('perfect');
    expect(classifyPress(5450, 5, 50)).toBe('near');
    expect(classifyPress(5440, 5, 50)).toBe('miss');
    expect(classifyPress(5000, 5, 50)).toBe('miss');
  });

  test('journey tolerances come from the difficulty', () => {
    expect(getJourneyTolerance('easy')).toBe(10);
    expect(getJourneyTolerance('normal')).toBe(5);
    expect(getJourneyTolerance('insanity')).toBe(0);
  });
});

describe('one hit per clock second', () => {
  test('presses on both sides of the same :00 share one window', () => {
    expect(getWindowId(4970)).toBe(getWindowId(5030));
    expect(getWindowId(5030)).not.toBe(getWindowId(5970));
    // :00 windows and .50 windows never share an id.
    expect(getWindowId(5000)).not.toBe(getWindowId(5500, 50));
    expect(getWindowId(5500, 50)).toBeLessThan(getWindowId(5970));
  });

  test('the first press in a window is judged and later ones are ignored', () => {
    const first = judgePress({ ...fresh, pressMs: 4980, toleranceCs: 5 });
    expect(first.outcome).toBe('hit');

    const mash = judgePress({
      pressMs: 5000,
      lastHitMs: 4980,
      lastWindowId: first.windowId,
      multiplier: first.multiplier,
      perfectStreak: first.perfectStreak,
      toleranceCs: 5,
    });
    expect(mash).toMatchObject({
      outcome: 'ignored', points: 0, multiplier: first.multiplier, perfectStreak: first.perfectStreak,
    });

    // A press that would be a miss in the same window is ignored too.
    const lateMash = judgePress({
      pressMs: 5300, lastHitMs: 4980, lastWindowId: first.windowId, toleranceCs: 5,
    });
    expect(lateMash.outcome).toBe('ignored');

    // The next window is judged again.
    const next = judgePress({
      pressMs: 6000, lastHitMs: 4980, lastWindowId: first.windowId, toleranceCs: 5,
    });
    expect(next.outcome).toBe('hit');
  });

  test('a miss uses up its window as well', () => {
    const miss = judgePress({ ...fresh, pressMs: 4700, toleranceCs: 5 }); // .70, window 5
    expect(miss.outcome).toBe('miss');
    const after = judgePress({ ...fresh, pressMs: 5000, lastWindowId: miss.windowId, toleranceCs: 5 });
    expect(after.outcome).toBe('ignored');
  });

  test('mashing every frame through a window scores exactly one hit', () => {
    let state = { ...fresh };
    let hits = 0;
    let points = 0;
    for (let ms = 4950; ms <= 5059; ms += 4) {
      const r = judgePress({ ...state, pressMs: ms, toleranceCs: FEVER_TOLERANCE_CS });
      if (r.outcome === 'hit') {
        hits += 1;
        points += r.points;
        state = { lastHitMs: ms, lastWindowId: r.windowId, multiplier: r.multiplier, perfectStreak: r.perfectStreak };
      }
    }
    expect(hits).toBe(1);
    expect(points).toBe(1);
  });
});

describe('multiplier growth, reset and decay', () => {
  test('+0.5 per perfect, capped at 5; a near hit keeps it and breaks the perfect streak', () => {
    let state = { ...fresh };
    for (let s = 1; s <= 10; s++) {
      const r = judgePress({ ...state, pressMs: s * 1000, toleranceCs: 5 });
      expect(r.outcome).toBe('hit');
      expect(r.points).toBe(state.multiplier);
      state = { lastHitMs: s * 1000, lastWindowId: r.windowId, multiplier: r.multiplier, perfectStreak: r.perfectStreak };
    }
    expect(state.multiplier).toBe(5);
    expect(state.perfectStreak).toBe(10);

    const near = judgePress({ ...state, pressMs: 11030, toleranceCs: 5 });
    expect(near).toMatchObject({ outcome: 'hit', isPerfect: false, points: 5, multiplier: 5, perfectStreak: 0 });
  });

  test('a miss returns multiplier 1 and streak 0', () => {
    const r = judgePress({ lastHitMs: 1000, lastWindowId: 2, multiplier: 3, perfectStreak: 4, pressMs: 2300, toleranceCs: 5 });
    expect(r).toMatchObject({ outcome: 'miss', points: 0, multiplier: 1, perfectStreak: 0 });
  });

  test('decay is decided at hit time, exactly at the threshold', () => {
    expect(DECAY_AFTER_MS).toBe(1500);
    expect(shouldDecay(DECAY_AFTER_MS - 1)).toBe(false);
    expect(shouldDecay(DECAY_AFTER_MS)).toBe(true);

    const base = { lastWindowId: null, multiplier: 3, perfectStreak: 4, toleranceCs: 100 };
    // tolerance 100 makes every cs a hit, so only the gap matters here.
    const justUnder = judgePress({ ...base, lastHitMs: 10000, pressMs: 10000 + DECAY_AFTER_MS - 1 });
    expect(justUnder).toMatchObject({ outcome: 'hit', decayed: false, points: 3 });

    const atThreshold = judgePress({ ...base, lastHitMs: 10000, pressMs: 10000 + DECAY_AFTER_MS });
    expect(atThreshold).toMatchObject({ outcome: 'hit', decayed: true, points: 1, oldMultiplier: 1 });
  });

  test('a legal early-then-late rhythm keeps the multiplier (no random reset)', () => {
    // Easy: .90 then the next window's .10 is 1.2 s apart, the widest legal gap.
    const r = judgePress({
      lastHitMs: 4900, lastWindowId: getWindowId(4900), multiplier: 3, perfectStreak: 2, pressMs: 6109, toleranceCs: 10,
    });
    expect(r).toMatchObject({ outcome: 'hit', decayed: false, points: 3, multiplier: 3 });
  });

  test('skipping a whole second always resets, then a perfect builds from 1', () => {
    // Easy: .10 then .90 two windows later is the narrowest skipped gap.
    const r = judgePress({
      lastHitMs: 5109, lastWindowId: getWindowId(5109), multiplier: 4, perfectStreak: 6, pressMs: 6900, toleranceCs: 10,
    });
    expect(r).toMatchObject({ outcome: 'hit', decayed: true, points: 1, multiplier: 1, perfectStreak: 0 });

    const perfect = judgePress({
      lastHitMs: 5000, lastWindowId: getWindowId(5000), multiplier: 4, perfectStreak: 6, pressMs: 7000, toleranceCs: 5,
    });
    expect(perfect).toMatchObject({ decayed: true, points: 1, multiplier: 1.5, perfectStreak: 1 });
  });

  test('the same press always gets the same result', () => {
    const input = { lastHitMs: 3970, lastWindowId: getWindowId(3970), multiplier: 2.5, perfectStreak: 3, pressMs: 5040, toleranceCs: 5 };
    const results = Array.from({ length: 20 }, () => judgePress(input));
    results.forEach((r) => expect(r).toEqual(results[0]));
  });

  test('pointFactor scales points but not the multiplier', () => {
    const r = judgePress({ ...fresh, multiplier: 2, pressMs: 1000, pointFactor: 6, toleranceCs: 5 });
    expect(r).toMatchObject({ points: 12, multiplier: 2.5 });
  });
});

describe('difficulty score multiplier', () => {
  test('one map, easiest to hardest', () => {
    expect(DIFFICULTY_SCORE_MULTIPLIERS).toEqual({ easy: 1, normal: 1.5, insanity: 2 });
    expect(getDifficultyScoreMultiplier('unknown')).toBe(1);
  });

  test('scales the Journey final score', () => {
    const run = { rawScore: 100, objectiveBonus: 50, efficiency: 0.8 };
    expect(journeyFinalScore({ ...run, difficulty: 'easy' })).toBe(120);
    expect(journeyFinalScore({ ...run, difficulty: 'normal' })).toBe(180);
    expect(journeyFinalScore({ ...run, difficulty: 'insanity' })).toBe(240);
  });

  test('efficiency has a floor of 0.01', () => {
    expect(journeyFinalScore({ rawScore: 100, objectiveBonus: 0, efficiency: 0, difficulty: 'easy' })).toBe(1);
  });
});

describe('tempo escalation', () => {
  test('level 0 is each difficulty\'s base window', () => {
    for (const d of ['easy', 'normal', 'insanity']) {
      expect(getJourneyTolerance(d, 0)).toBe(JOURNEY_TOLERANCE_CS[d]);
      expect(TEMPO_TOLERANCE_CS[d][0]).toBe(JOURNEY_TOLERANCE_CS[d]);
    }
  });

  test('the window never widens as the tempo rises, and holds at the floor', () => {
    for (const d of ['easy', 'normal', 'insanity']) {
      const max = getMaxTempoLevel(d);
      for (let i = 1; i <= max; i++) expect(getJourneyTolerance(d, i)).toBeLessThan(getJourneyTolerance(d, i - 1));
      expect(getJourneyTolerance(d, max)).toBe(MIN_TOLERANCE_CS[d]);
      expect(getJourneyTolerance(d, max + 5)).toBe(MIN_TOLERANCE_CS[d]);
    }
    expect(getJourneyTolerance('normal', -1)).toBe(JOURNEY_TOLERANCE_CS.normal);
  });

  test('every level up the table is strictly narrower (except Insanity, which has one level)', () => {
    for (const d of ['easy', 'normal']) {
      const row = TEMPO_TOLERANCE_CS[d];
      for (let i = 1; i < row.length; i++) expect(row[i]).toBeLessThan(row[i - 1]);
    }
    expect(getMaxTempoLevel('insanity')).toBe(0);
  });

  test('past the table the window narrows by POST_CAP_STEP_CS per boss, down to the floor', () => {
    const row = TEMPO_TOLERANCE_CS.normal;
    const last = row.length - 1;
    expect(getJourneyTolerance('normal', last + 1)).toBeCloseTo(row[last] - POST_CAP_STEP_CS, 10);
    expect(getJourneyTolerance('normal', last + 2)).toBeCloseTo(row[last] - 2 * POST_CAP_STEP_CS, 10);
    expect(MIN_TOLERANCE_CS.insanity).toBe(0);
    expect(getMaxTempoLevel('insanity')).toBe(0);
  });

  test('a press that hits at level 0 can miss at a higher level', () => {
    const press = { ...fresh, pressMs: 5052 }; // 52 ms late: in ±5 cs, out of ±4
    expect(judgePress({ ...press, toleranceCs: getJourneyTolerance('normal', 0) }).outcome).toBe('hit');
    expect(getJourneyTolerance('normal', 5)).toBe(4);
    expect(judgePress({ ...press, toleranceCs: getJourneyTolerance('normal', 5) }).outcome).toBe('miss');
  });
});

describe('Journey score breakdown', () => {
  const runs = [
    { rawScore: 123.5, bossBonus: 150, objectiveBonus: 87.5, efficiency: 0.913, difficulty: 'normal' },
    { rawScore: 7, bossBonus: 0, objectiveBonus: 3.3333, efficiency: 0, difficulty: 'easy' },
    { rawScore: 999.25, bossBonus: 400, objectiveBonus: 150, efficiency: 1, difficulty: 'insanity' },
  ];

  test.each(runs)('its steps add up to the final score (%o)', (run) => {
    const b = journeyScoreBreakdown(run);
    expect(b.subtotal).toBeCloseTo(b.rawScore + b.bossBonus + b.objectiveBonus, 10);
    expect(b.afterEfficiency).toBeCloseTo(b.subtotal * b.efficiency, 10);
    expect(b.final).toBeCloseTo(b.afterEfficiency * b.difficultyMultiplier, 2);
    expect(b.final).toBe(journeyFinalScore(run));
  });

  test('shows the efficiency floor it actually used', () => {
    expect(journeyScoreBreakdown(runs[1]).efficiency).toBe(0.01);
  });
});

describe('classifyPress in milliseconds', () => {
  // The centisecond rule it replaced.
  function byCentisecond(pressMs, toleranceCs, targetCs) {
    const cs = Math.floor(pressMs / 10) % 100;
    const raw = Math.abs(cs - targetCs);
    const distance = Math.min(raw, 100 - raw);
    if (distance === 0) return 'perfect';
    if (distance <= toleranceCs) return 'near';
    return 'miss';
  }

  test('whole-centisecond tolerances judge exactly as the centisecond rule', () => {
    for (const targetCs of [0, 50]) {
      for (const tol of [0, 1, 2, 3, 5, 10]) {
        for (let ms = 3000; ms < 5000; ms += 0.5) {
          expect([ms, tol, targetCs, classifyPress(ms, tol, targetCs)])
            .toEqual([ms, tol, targetCs, byCentisecond(ms, tol, targetCs)]);
        }
      }
    }
  });

  test('a half-step tolerance narrows the window by 5 ms a side', () => {
    expect(classifyPress(5044.9, 4.5)).toBe('near');
    expect(classifyPress(5055, 4.5)).toBe('miss');
    expect(classifyPress(4955, 4.5)).toBe('near');
    expect(classifyPress(4954.9, 4.5)).toBe('miss');
  });
});

describe('hit tiers (cosmetic)', () => {
  test('the offset is signed: early is negative, the target centisecond is 0–9', () => {
    expect(getPressOffsetMs(4980)).toBe(-20);
    expect(getPressOffsetMs(5000)).toBe(0);
    expect(getPressOffsetMs(5034)).toBe(34);
    expect(getPressOffsetMs(5490, 50)).toBe(-10);
  });

  test('PERFECT is the scoring-perfect centisecond; GREAT/GOOD split the rest of the window', () => {
    const tol = 5; // ±5 cs reaches 50 ms past the target centisecond
    const greatMs = HIT_TIER_GREAT_FRACTION * tol * 10; // 25 ms
    expect(getHitTier(0, tol)).toBe(HIT_TIERS.PERFECT);
    expect(getHitTier(9, tol)).toBe(HIT_TIERS.PERFECT);
    expect(getHitTier(-greatMs, tol)).toBe(HIT_TIERS.GREAT);
    expect(getHitTier(-greatMs - 1, tol)).toBe(HIT_TIERS.GOOD);
    expect(getHitTier(9 + greatMs, tol)).toBe(HIT_TIERS.GREAT);
    expect(getHitTier(10 + greatMs, tol)).toBe(HIT_TIERS.GOOD);
    expect(getHitTier(-50, tol)).toBe(HIT_TIERS.GOOD);
  });

  test('the tiers narrow with the window', () => {
    expect(getHitTier(-15, 5)).toBe(HIT_TIERS.GREAT);
    expect(getHitTier(-15, 2)).toBe(HIT_TIERS.GOOD);
  });

  test('judgePress reports the tier of a hit and scores every tier the same', () => {
    const at = (pressMs) => judgePress({ ...fresh, pressMs, toleranceCs: 5 });
    expect(at(1004)).toMatchObject({ tier: 'perfect', offsetMs: 4, points: 1, isPerfect: true });
    expect(at(990)).toMatchObject({ tier: 'great', offsetMs: -10, points: 1, isPerfect: false });
    expect(at(1045)).toMatchObject({ tier: 'good', offsetMs: 45, points: 1, isPerfect: false });
  });
});

describe('Journey difficulties', () => {
  const { JOURNEY_DIFFICULTIES, DEFAULT_JOURNEY_DIFFICULTY, getDifficultyLabel } = require('./judge');

  test('exactly Easy, Normal and Insanity, each with a row, a floor and a multiplier', () => {
    expect(JOURNEY_DIFFICULTIES).toEqual([
      { key: 'easy', label: 'Easy' },
      { key: 'normal', label: 'Normal' },
      { key: 'insanity', label: 'Insanity' },
    ]);
    expect(DEFAULT_JOURNEY_DIFFICULTY).toBe('normal');
    JOURNEY_DIFFICULTIES.forEach(({ key }) => {
      expect(TEMPO_TOLERANCE_CS[key]).toBeDefined();
      expect(MIN_TOLERANCE_CS[key]).toBeDefined();
      expect(DIFFICULTY_SCORE_MULTIPLIERS[key]).toBeDefined();
    });
  });

  test('an unknown or removed key (weenieJr) falls back without crashing', () => {
    ['weenieJr', 'nope', undefined].forEach((key) => {
      expect(getDifficultyLabel(key)).toBe('Normal');
      expect(getJourneyTolerance(key)).toBe(getJourneyTolerance('normal'));
      expect(getJourneyTolerance(key, 3)).toBe(getJourneyTolerance('normal', 3));
      expect(getMaxTempoLevel(key)).toBe(getMaxTempoLevel('normal'));
      expect(getDifficultyScoreMultiplier(key)).toBe(1);
    });
  });
});

describe('Fever difficulties', () => {
  test('Normal is ±5 cs and Easy is ±10 cs (matching Journey Easy)', () => {
    expect(FEVER_DIFFICULTIES).toEqual([
      { key: 'normal', label: 'Normal' },
      { key: 'easy', label: 'Easy' },
    ]);
    expect(DEFAULT_FEVER_DIFFICULTY).toBe('normal');
    expect(FEVER_TOLERANCE_CS).toBe(5);
    expect(FEVER_EASY_TOLERANCE_CS).toBe(JOURNEY_TOLERANCE_CS.easy);
    expect(getFeverToleranceCs('normal')).toBe(5);
    expect(getFeverToleranceCs('easy')).toBe(10);
    expect(getFeverToleranceCs()).toBe(5);
    expect(getFeverToleranceCs('invalid')).toBe(5);
    expect(normalizeFeverDifficulty('easy')).toBe('easy');
    expect(normalizeFeverDifficulty('normal')).toBe('normal');
    expect(normalizeFeverDifficulty('hard')).toBe('normal');
    expect(normalizeFeverDifficulty(null)).toBe('normal');
  });

  test('Easy accepts 8 cs off while Normal rejects it, and Easy rejects >10 cs', () => {
    expect(classifyPress(5080, getFeverToleranceCs('easy'))).toBe('near');
    expect(classifyPress(4920, getFeverToleranceCs('easy'))).toBe('near');
    expect(classifyPress(5080, getFeverToleranceCs('normal'))).toBe('miss');
    expect(classifyPress(4920, getFeverToleranceCs('normal'))).toBe('miss');
    expect(classifyPress(5110, getFeverToleranceCs('easy'))).toBe('miss');
    expect(classifyPress(4890, getFeverToleranceCs('easy'))).toBe('miss');
    expect(classifyPress(5000, getFeverToleranceCs('easy'))).toBe('perfect');
  });
});
