import {
  DAILY_KEY, DAILY_HISTORY_DAYS, loadDaily, getDailyRecord, recordDailyScore, dailyHistory, getDailyStreak,
} from './dailyBest';
import { PROGRESS_KEY } from './localProgress';

beforeEach(() => localStorage.clear());

test('a new day starts empty', () => {
  expect(getDailyRecord('2026-12-16')).toEqual({ best: 0, attempts: 0 });
});

test('saves the first score, keeps the best on retries, counts attempts', () => {
  expect(recordDailyScore('2026-12-16', 80.5)).toEqual({ best: 80.5, attempts: 1, isNewBest: true, previousBest: 0 });
  expect(recordDailyScore('2026-12-16', 40)).toEqual({ best: 80.5, attempts: 2, isNewBest: false, previousBest: 80.5 });
  expect(recordDailyScore('2026-12-16', 120.257)).toMatchObject({ best: 120.26, attempts: 3, isNewBest: true });
  expect(getDailyRecord('2026-12-16')).toEqual({ best: 120.26, attempts: 3 });
});

test('the next day has its own best (yesterday is kept in the history)', () => {
  recordDailyScore('2026-12-16', 90);
  expect(getDailyRecord('2026-12-17')).toEqual({ best: 0, attempts: 0 });
  recordDailyScore('2026-12-17', 10);
  expect(getDailyRecord('2026-12-17').best).toBe(10);
  expect(getDailyRecord('2026-12-16').best).toBe(90);
  expect(dailyHistory().map((d) => d.date)).toEqual(['2026-12-17', '2026-12-16']);
});

test(`keeps only the last ${DAILY_HISTORY_DAYS} days`, () => {
  for (let d = 1; d <= 10; d += 1) recordDailyScore(`2026-12-${String(d).padStart(2, '0')}`, d);
  const dates = dailyHistory().map((x) => x.date);
  expect(dates).toHaveLength(DAILY_HISTORY_DAYS);
  expect(dates[0]).toBe('2026-12-10');
  expect(dates).not.toContain('2026-12-01');
});

test('bad stored data falls back safely', () => {
  ['not json', 'null', '[]', '{"version":2,"days":{}}', '{"version":1,"days":[]}'].forEach((raw) => {
    localStorage.setItem(DAILY_KEY, raw);
    expect(loadDaily()).toEqual({ version: 1, days: {} });
    expect(getDailyRecord('2026-12-16')).toEqual({ best: 0, attempts: 0 });
  });
  localStorage.setItem(DAILY_KEY, JSON.stringify({
    version: 1, days: { '2026-12-16': { best: 'x', attempts: -3 }, junk: { best: 5 } },
  }));
  expect(loadDaily().days).toEqual({ '2026-12-16': { best: 0, attempts: 0 } });
  expect(recordDailyScore('2026-12-16', 7)).toMatchObject({ best: 7, attempts: 1 });
});

test('an invalid date key saves nothing', () => {
  recordDailyScore('yesterday', 50);
  expect(localStorage.getItem(DAILY_KEY)).toBeNull();
});

test('storage that throws never breaks the game', () => {
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
  expect(getDailyRecord('2026-12-16', broken)).toEqual({ best: 0, attempts: 0 });
  expect(recordDailyScore('2026-12-16', 5, broken)).toMatchObject({ best: 5, attempts: 1 });
});

test('never touches normal personal bests', () => {
  recordDailyScore('2026-12-16', 999);
  expect(localStorage.getItem(PROGRESS_KEY)).toBeNull();
});

describe('Easy / Normal daily bests (M6)', () => {
  test('each difficulty keeps its own best and attempts; Normal is the default', () => {
    expect(recordDailyScore('2026-12-16', 50, undefined, 'easy')).toEqual({ best: 50, attempts: 1, isNewBest: true, previousBest: 0 });
    expect(getDailyRecord('2026-12-16')).toEqual({ best: 0, attempts: 0 });
    expect(recordDailyScore('2026-12-16', 30)).toMatchObject({ best: 30, attempts: 1, isNewBest: true });
    expect(recordDailyScore('2026-12-16', 20, undefined, 'easy')).toMatchObject({ best: 50, attempts: 2, isNewBest: false });
    expect(getDailyRecord('2026-12-16', undefined, 'easy')).toEqual({ best: 50, attempts: 2 });
    expect(getDailyRecord('2026-12-16', undefined, 'normal')).toEqual({ best: 30, attempts: 1 });
    // Stored additively: Normal stays the day's top-level fields.
    expect(JSON.parse(localStorage.getItem(DAILY_KEY)).days['2026-12-16']).toEqual({
      best: 30, attempts: 1, easy: { best: 50, attempts: 2 },
    });
  });

  test('legacy data (saved before Easy existed) is kept and read as Normal', () => {
    localStorage.setItem(DAILY_KEY, JSON.stringify({
      version: 1,
      days: { '2026-12-15': { best: 88.5, attempts: 4 }, '2026-12-16': { best: 12, attempts: 1 } },
    }));
    expect(getDailyRecord('2026-12-15')).toEqual({ best: 88.5, attempts: 4 });
    expect(getDailyRecord('2026-12-15', undefined, 'easy')).toEqual({ best: 0, attempts: 0 });
    // Playing Easy leaves the legacy Normal record untouched.
    recordDailyScore('2026-12-16', 40, undefined, 'easy');
    expect(getDailyRecord('2026-12-16')).toEqual({ best: 12, attempts: 1 });
    expect(getDailyRecord('2026-12-15')).toEqual({ best: 88.5, attempts: 4 });
    expect(dailyHistory().map((d) => [d.date, d.best])).toEqual([['2026-12-16', 12], ['2026-12-15', 88.5]]);
    expect(dailyHistory(undefined, 'easy')).toEqual([{ date: '2026-12-16', best: 40, attempts: 1 }]);
  });

  test(`the ${DAILY_HISTORY_DAYS}-day trim keeps Easy records with their day`, () => {
    for (let d = 1; d <= 10; d += 1) {
      const key = `2026-12-${String(d).padStart(2, '0')}`;
      recordDailyScore(key, d);
      recordDailyScore(key, d * 2, undefined, 'easy');
    }
    const days = loadDaily().days;
    expect(Object.keys(days)).toHaveLength(DAILY_HISTORY_DAYS);
    expect(days['2026-12-10']).toEqual({ best: 10, attempts: 1, easy: { best: 20, attempts: 1 } });
    expect(days['2026-12-01']).toBeUndefined();
    expect(dailyHistory(undefined, 'easy')).toHaveLength(DAILY_HISTORY_DAYS);
  });

  test('a junk easy record is dropped safely', () => {
    localStorage.setItem(DAILY_KEY, JSON.stringify({
      version: 1, days: { '2026-12-16': { best: 5, attempts: 1, easy: 'nope' } },
    }));
    expect(loadDaily().days['2026-12-16']).toEqual({ best: 5, attempts: 1 });
    expect(getDailyRecord('2026-12-16', undefined, 'easy')).toEqual({ best: 0, attempts: 0 });
  });
});

describe('getDailyStreak (local consecutive days)', () => {
  test('returns 0 when no daily runs exist or when the date key is invalid', () => {
    expect(getDailyStreak('2026-12-16')).toBe(0);
    expect(getDailyStreak('invalid')).toBe(0);
  });

  test('counts consecutive local days including Normal or Easy completions', () => {
    recordDailyScore('2026-12-14', 40);
    recordDailyScore('2026-12-15', 30, undefined, 'easy');
    recordDailyScore('2026-12-16', 50);
    expect(getDailyStreak('2026-12-16')).toBe(3);
  });

  test('keeps an active streak ending yesterday before today is played, and resets after a gap', () => {
    recordDailyScore('2026-12-14', 40);
    recordDailyScore('2026-12-15', 55);
    expect(getDailyStreak('2026-12-16')).toBe(2);
    expect(getDailyStreak('2026-12-17')).toBe(0);
  });

  test('stops counting at a missed day', () => {
    recordDailyScore('2026-12-12', 20);
    recordDailyScore('2026-12-13', 25);
    // 2026-12-14 missed
    recordDailyScore('2026-12-15', 30);
    recordDailyScore('2026-12-16', 35);
    expect(getDailyStreak('2026-12-16')).toBe(2);
  });
});
