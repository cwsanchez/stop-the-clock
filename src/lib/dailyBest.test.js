import {
  DAILY_KEY, DAILY_HISTORY_DAYS, loadDaily, getDailyRecord, recordDailyScore, dailyHistory,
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
