import {
  localDateKey, seedFromString, mulberry32, getDailyRun, createDailyRngs, isDateKey, formatDateKey, DAILY_STREAMS,
  DAILY_DIFFICULTIES, normalizeDailyDifficulty,
} from './daily';

describe('local date key', () => {
  test('uses the local calendar day, zero-padded', () => {
    expect(localDateKey(new Date(2026, 11, 16, 0, 0, 1))).toBe('2026-12-16');
    expect(localDateKey(new Date(2026, 11, 16, 23, 59, 59))).toBe('2026-12-16');
    expect(localDateKey(new Date(2027, 0, 5, 12))).toBe('2027-01-05');
  });

  test('local, not UTC: the key follows getDate(), not getUTCDate()', () => {
    const d = new Date(2026, 11, 16, 23, 30);
    const spyUTC = jest.spyOn(Date.prototype, 'getUTCDate').mockReturnValue(17);
    expect(localDateKey(d)).toBe('2026-12-16');
    spyUTC.mockRestore();
  });

  test('a second past local midnight is the next day', () => {
    expect(localDateKey(new Date(2026, 11, 17, 0, 0, 0))).toBe('2026-12-17');
  });

  test('isDateKey / formatDateKey', () => {
    expect(isDateKey('2026-12-16')).toBe(true);
    expect(isDateKey('2026-12-1')).toBe(false);
    expect(isDateKey(20261216)).toBe(false);
    expect(formatDateKey('2026-12-16')).toMatch(/16/);
    expect(formatDateKey('nope')).toBe('');
  });
});

describe('seed and PRNG', () => {
  test('the same date always gives the same seed and run', () => {
    expect(seedFromString('2026-12-16')).toBe(seedFromString('2026-12-16'));
    expect(getDailyRun('2026-12-16')).toEqual(getDailyRun('2026-12-16'));
  });

  test('different days give different seeds', () => {
    const days = ['2026-12-15', '2026-12-16', '2026-12-17', '2027-01-01', '2027-12-16'];
    const seeds = new Set(days.map((d) => getDailyRun(d).seed));
    expect(seeds.size).toBe(days.length);
  });

  test('mulberry32 is deterministic, in [0, 1), and differs by seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const c = mulberry32(43);
    const seqA = Array.from({ length: 50 }, () => a());
    const seqB = Array.from({ length: 50 }, () => b());
    const seqC = Array.from({ length: 50 }, () => c());
    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
    seqA.forEach((x) => { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(1); });
  });

  test('known values (guards against an accidental change to the generator)', () => {
    const r = mulberry32(1);
    expect(r()).toBeCloseTo(0.6270739405881613, 12);
    expect(r()).toBeCloseTo(0.002735721180215478, 12);
  });

  test('each stream is independent and reproducible', () => {
    const one = createDailyRngs(123);
    const two = createDailyRngs(123);
    expect(Object.keys(one)).toEqual(DAILY_STREAMS);
    // Drawing from one stream does not shift another.
    one.orbs(); one.orbs(); one.orbs();
    expect(one.bosses()).toBe(two.bosses());
    expect(one.perks()).toBe(two.perks());
    expect(one.bosses()).not.toBe(one.perks());
  });

  test('the run description: Journey on Normal with that day\'s seed', () => {
    expect(getDailyRun('2026-12-16')).toEqual({
      mode: 'journey', date: '2026-12-16', seed: seedFromString('stop-the-clock:daily:2026-12-16'),
      mutators: { difficulty: 'normal' },
    });
  });

  test('defaults to today, local', () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 9, 0));
    expect(getDailyRun().date).toBe('2026-12-16');
    jest.useRealTimers();
  });

  test('Easy / Normal (M6): the same seed, only the difficulty differs; unknown falls back to Normal', () => {
    expect(DAILY_DIFFICULTIES).toEqual(['normal', 'easy']);
    const normal = getDailyRun('2026-12-16');
    const easy = getDailyRun('2026-12-16', 'easy');
    expect(easy.seed).toBe(normal.seed);
    expect(easy).toEqual({ ...normal, mutators: { difficulty: 'easy' } });
    expect(getDailyRun('2026-12-16', 'insanity').mutators.difficulty).toBe('normal');
    expect(normalizeDailyDifficulty(undefined)).toBe('normal');
    expect(normalizeDailyDifficulty('easy')).toBe('easy');
  });
});
