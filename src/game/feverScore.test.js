import { computeFeverScore, feverRunBeatsBest, FEVER_MIN_RUN_SECS } from './feverScore';

describe('computeFeverScore', () => {
  test('raw points × hits per second, rounded to 2 decimals', () => {
    expect(computeFeverScore({ feverTotal: 30, totalHits: 10, durationMs: 12000 }))
      .toEqual({ totalSecs: 12, efficiency: 10 / 12, finalScore: 25 });
    expect(computeFeverScore({ feverTotal: 10, totalHits: 3, durationMs: 7000 }).finalScore).toBe(4.29);
  });

  test('a near-instant run uses the minimum length instead of dividing by ~0', () => {
    expect(computeFeverScore({ feverTotal: 1, totalHits: 1, durationMs: 0 }).totalSecs).toBe(FEVER_MIN_RUN_SECS);
  });
});

describe('feverRunBeatsBest (mid-run new best)', () => {
  test('compares the efficiency-weighted score, never the raw running total', () => {
    // Raw 20 beats a best of 10, but 20 × (5 hits / 20 s) = 5 does not.
    expect(feverRunBeatsBest({ feverTotal: 20, totalHits: 5, durationMs: 20000, personalBest: 10 })).toBe(false);
    // 20 × (10 / 10 s) = 20 does.
    expect(feverRunBeatsBest({ feverTotal: 20, totalHits: 10, durationMs: 10000, personalBest: 10 })).toBe(true);
  });

  test('a tie is not a new best', () => {
    expect(feverRunBeatsBest({ feverTotal: 10, totalHits: 10, durationMs: 10000, personalBest: 10 })).toBe(false);
  });

  test('nothing scored yet never beats anything; any score beats no best', () => {
    expect(feverRunBeatsBest({ feverTotal: 0, totalHits: 0, durationMs: 3000, personalBest: 0 })).toBe(false);
    expect(feverRunBeatsBest({ feverTotal: 1, totalHits: 1, durationMs: 3000, personalBest: 0 })).toBe(true);
  });

  test('agrees with the final score the end screen will show for the same moment', () => {
    const run = { feverTotal: 37.5, totalHits: 14, durationMs: 15500 };
    const { finalScore } = computeFeverScore(run);
    expect(feverRunBeatsBest({ ...run, personalBest: finalScore - 0.01 })).toBe(true);
    expect(feverRunBeatsBest({ ...run, personalBest: finalScore })).toBe(false);
  });
});
