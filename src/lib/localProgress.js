// Personal best and streaks for players without a Supabase account (offline
// builds and guests). Everything lives under one versioned localStorage key so
// the shape can change later without misreading old data.
//
// Stored shape:
//   { version: 1, modes: { classic: { best, streak, bestStreak }, ... } }
// `best` is the mode's best score, `streak` the current unbroken streak and
// `bestStreak` the longest one. In Classic / Weenie the score *is* the streak,
// so `best` and `bestStreak` move together there.

export const PROGRESS_KEY = 'stc:v1:progress';
export const PROGRESS_VERSION = 1;
// `feverEasy` is local-only (Easy Fever runs stay separate from Normal Fever
// and are never sent to Supabase).
export const MODES = ['classic', 'weenie', 'fever', 'feverEasy', 'journey'];

const EMPTY_MODE = Object.freeze({ best: 0, streak: 0, bestStreak: 0 });

function getStorage(storage) {
  if (storage) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch (e) {
    return null; // access can throw (e.g. storage disabled)
  }
}

function toCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function normalizeMode(raw) {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_MODE };
  return {
    best: toCount(raw.best),
    streak: toCount(raw.streak),
    bestStreak: toCount(raw.bestStreak),
  };
}

function emptyProgress() {
  const modes = {};
  MODES.forEach((m) => { modes[m] = { ...EMPTY_MODE }; });
  return { version: PROGRESS_VERSION, modes };
}

// Always returns a complete, valid progress object. Missing, unparsable or
// wrong-version data falls back to zeros instead of throwing.
export function loadProgress(storage) {
  const store = getStorage(storage);
  const progress = emptyProgress();
  if (!store) return progress;

  let parsed;
  try {
    const raw = store.getItem(PROGRESS_KEY);
    if (!raw) return progress;
    parsed = JSON.parse(raw);
  } catch (e) {
    return progress;
  }

  if (!parsed || typeof parsed !== 'object' || parsed.version !== PROGRESS_VERSION) {
    return progress;
  }
  const modes = parsed.modes && typeof parsed.modes === 'object' ? parsed.modes : {};
  MODES.forEach((m) => { progress.modes[m] = normalizeMode(modes[m]); });
  return progress;
}

export function saveProgress(progress, storage) {
  const store = getStorage(storage);
  if (!store) return false;
  try {
    store.setItem(PROGRESS_KEY, JSON.stringify(progress));
    return true;
  } catch (e) {
    return false; // quota exceeded / private mode: keep playing without saving
  }
}

export function getModeProgress(mode, storage) {
  return loadProgress(storage).modes[mode] || { ...EMPTY_MODE };
}

function updateMode(mode, updater, storage) {
  if (!MODES.includes(mode)) return { ...EMPTY_MODE };
  const progress = loadProgress(storage);
  const next = normalizeMode(updater(progress.modes[mode]));
  progress.modes[mode] = next;
  saveProgress(progress, storage);
  return next;
}

// Classic / Weenie: the current streak changed (a hit, a miss or a reset).
export function recordStreak(mode, streak, storage) {
  const s = toCount(streak);
  return updateMode(mode, (cur) => ({
    best: Math.max(cur.best, s),
    streak: s,
    bestStreak: Math.max(cur.bestStreak, s),
  }), storage);
}

// Fever / Journey: a run finished with this score.
export function recordScore(mode, score, storage) {
  const s = toCount(score);
  return updateMode(mode, (cur) => ({ ...cur, best: Math.max(cur.best, s) }), storage);
}
