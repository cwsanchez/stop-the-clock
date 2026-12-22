// Daily Challenge bests, saved on this device only (never sent to the
// leaderboards, never mixed with the normal personal bests in
// localProgress). Retries are allowed; the best score of each day counts.
//
// Stored shape:
//   { version: 1, days: { "2026-12-16": { best, attempts, easy? }, ... } }
// The day's top-level { best, attempts } are the Normal daily (the shape
// saved before Easy existed, so existing bests stay Normal with no
// migration); `easy: { best, attempts }` is present only once an Easy daily
// has been played that day (M6). Only the most recent DAILY_HISTORY_DAYS
// days are kept.
import { DAILY_DIFFICULTY, isDateKey, localDateKey, normalizeDailyDifficulty } from '../game/daily';

export const DAILY_KEY = 'stc:v1:daily';
export const DAILY_VERSION = 1;
export const DAILY_HISTORY_DAYS = 7;

const EMPTY_DAY = Object.freeze({ best: 0, attempts: 0 });

function getStorage(storage) {
  if (storage) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch (e) {
    return null;
  }
}

const round2 = (n) => Math.round(n * 100) / 100;

function toScore(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? round2(n) : 0;
}

function toCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function normalizeRecord(raw) {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_DAY };
  return { best: toScore(raw.best), attempts: toCount(raw.attempts) };
}

function normalizeDay(raw) {
  const day = normalizeRecord(raw);
  const easy = raw && typeof raw === 'object' ? normalizeRecord(raw.easy) : null;
  if (easy && (easy.best > 0 || easy.attempts > 0)) day.easy = easy;
  return day;
}

// One difficulty's { best, attempts } out of a stored day.
function pickRecord(day, difficulty) {
  if (!day) return { ...EMPTY_DAY };
  if (normalizeDailyDifficulty(difficulty) === 'easy') return day.easy ? { ...day.easy } : { ...EMPTY_DAY };
  return { best: day.best, attempts: day.attempts };
}

// The newest `DAILY_HISTORY_DAYS` valid days, newest first.
function trimDays(days) {
  const keys = Object.keys(days).filter(isDateKey).sort().reverse().slice(0, DAILY_HISTORY_DAYS);
  const out = {};
  keys.forEach((k) => { out[k] = normalizeDay(days[k]); });
  return out;
}

// Always a valid object: missing, unparsable or wrong-version data is empty.
export function loadDaily(storage) {
  const store = getStorage(storage);
  const empty = { version: DAILY_VERSION, days: {} };
  if (!store) return empty;
  let parsed;
  try {
    const raw = store.getItem(DAILY_KEY);
    if (!raw) return empty;
    parsed = JSON.parse(raw);
  } catch (e) {
    return empty;
  }
  if (!parsed || typeof parsed !== 'object' || parsed.version !== DAILY_VERSION
    || !parsed.days || typeof parsed.days !== 'object' || Array.isArray(parsed.days)) {
    return empty;
  }
  return { version: DAILY_VERSION, days: trimDays(parsed.days) };
}

function saveDaily(data, storage) {
  const store = getStorage(storage);
  if (!store) return false;
  try {
    store.setItem(DAILY_KEY, JSON.stringify(data));
    return true;
  } catch (e) {
    return false;
  }
}

// { best, attempts } for a date key and difficulty (default Normal); a day
// with no runs on it (e.g. a new day) is { best: 0, attempts: 0 }.
export function getDailyRecord(dateKey, storage, difficulty = DAILY_DIFFICULTY) {
  return pickRecord(loadDaily(storage).days[dateKey], difficulty);
}

// A daily run on `dateKey` at `difficulty` (default Normal) finished with
// `score`. Only that difficulty's best and attempts change. Returns
// { best, attempts, isNewBest, previousBest }.
export function recordDailyScore(dateKey, score, storage, difficulty = DAILY_DIFFICULTY) {
  if (!isDateKey(dateKey)) return { ...EMPTY_DAY, isNewBest: false, previousBest: 0 };
  const data = loadDaily(storage);
  const day = data.days[dateKey] || { ...EMPTY_DAY };
  const cur = pickRecord(day, difficulty);
  const s = toScore(score);
  const next = { best: Math.max(cur.best, s), attempts: cur.attempts + 1 };
  const nextDay = normalizeDailyDifficulty(difficulty) === 'easy'
    ? { ...day, easy: next }
    : { ...day, ...next };
  data.days = trimDays({ ...data.days, [dateKey]: nextDay });
  saveDaily(data, storage);
  return { ...next, isNewBest: s > cur.best, previousBest: cur.best };
}

// [{ date, best, attempts }] newest first, for a short history of one
// difficulty (default Normal). Easy lists only days it was played on.
export function dailyHistory(storage, difficulty = DAILY_DIFFICULTY) {
  const { days } = loadDaily(storage);
  const easy = normalizeDailyDifficulty(difficulty) === 'easy';
  return Object.keys(days).sort().reverse()
    .filter((date) => !easy || days[date].easy)
    .map((date) => ({ date, ...pickRecord(days[date], difficulty) }));
}

function prevDateKey(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return localDateKey(new Date(y, m - 1, d - 1));
}

function hasCompletedDaily(day) {
  if (!day || typeof day !== 'object') return false;
  return day.attempts > 0
    || day.best > 0
    || Boolean(day.easy && (day.easy.attempts > 0 || day.easy.best > 0));
}

// Consecutive local days with at least one completed Daily Challenge (Normal
// or Easy), computed purely from the existing local history (up to
// DAILY_HISTORY_DAYS). If today isn't completed yet, a streak ending yesterday
// is still active so the player sees it before playing today.
export function getDailyStreak(todayKey = localDateKey(), storage) {
  if (!isDateKey(todayKey)) return 0;
  const { days } = loadDaily(storage);
  let cursor = hasCompletedDaily(days[todayKey])
    ? todayKey
    : prevDateKey(todayKey);
  let streak = 0;
  while (hasCompletedDaily(days[cursor])) {
    streak += 1;
    cursor = prevDateKey(cursor);
  }
  return streak;
}
