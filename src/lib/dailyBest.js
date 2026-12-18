// Daily Challenge bests, saved on this device only (never sent to the
// leaderboards, never mixed with the normal personal bests in
// localProgress). Retries are allowed; the best score of each day counts.
//
// Stored shape:
//   { version: 1, days: { "2026-12-16": { best, attempts }, ... } }
// Only the most recent DAILY_HISTORY_DAYS days are kept.
import { isDateKey } from '../game/daily';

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

function normalizeDay(raw) {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_DAY };
  return { best: toScore(raw.best), attempts: toCount(raw.attempts) };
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

// { best, attempts } for a date key; a day with no runs (e.g. a new day) is
// { best: 0, attempts: 0 }.
export function getDailyRecord(dateKey, storage) {
  return loadDaily(storage).days[dateKey] || { ...EMPTY_DAY };
}

// A daily run on `dateKey` finished with `score`. Returns
// { best, attempts, isNewBest, previousBest }.
export function recordDailyScore(dateKey, score, storage) {
  if (!isDateKey(dateKey)) return { ...EMPTY_DAY, isNewBest: false, previousBest: 0 };
  const data = loadDaily(storage);
  const cur = data.days[dateKey] || { ...EMPTY_DAY };
  const s = toScore(score);
  const next = { best: Math.max(cur.best, s), attempts: cur.attempts + 1 };
  data.days = trimDays({ ...data.days, [dateKey]: next });
  saveDaily(data, storage);
  return { ...next, isNewBest: s > cur.best, previousBest: cur.best };
}

// [{ date, best, attempts }] newest first, for a short history.
export function dailyHistory(storage) {
  const { days } = loadDaily(storage);
  return Object.keys(days).sort().reverse().map((date) => ({ date, ...days[date] }));
}
