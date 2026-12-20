// LocalStorage persistence for Classic mutator toggles and per-combo personal
// bests. Both live under dedicated keys so vanilla Classic progress
// ('stc:v1:progress') is never touched by mutator runs.
import {
  DEFAULT_CLASSIC_MUTATORS,
  normalizeMutators,
  MUTATOR_KEYS,
} from '../game/classicMutators';

export const CLASSIC_MUTATORS_KEY = 'stc:v1:classicMutators';
export const CLASSIC_MUTATOR_BESTS_KEY = 'stc:v1:classicMutatorBests';
export const CLASSIC_MUTATOR_BESTS_VERSION = 1;

function getStorage(storage) {
  if (storage) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch (e) {
    return null;
  }
}

function toCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function isValidComboKey(key) {
  if (typeof key !== 'string' || !key) return false;
  const parts = key.split('+');
  return parts.length > 0 && parts.every((p) => MUTATOR_KEYS.includes(p));
}

export function loadClassicMutators(storage) {
  const store = getStorage(storage);
  if (!store) return { ...DEFAULT_CLASSIC_MUTATORS };
  try {
    const raw = store.getItem(CLASSIC_MUTATORS_KEY);
    if (!raw) return { ...DEFAULT_CLASSIC_MUTATORS };
    return normalizeMutators(JSON.parse(raw));
  } catch (e) {
    return { ...DEFAULT_CLASSIC_MUTATORS };
  }
}

export function saveClassicMutators(mutators, storage) {
  const store = getStorage(storage);
  if (!store) return false;
  try {
    store.setItem(CLASSIC_MUTATORS_KEY, JSON.stringify(normalizeMutators(mutators)));
    return true;
  } catch (e) {
    return false;
  }
}

export function loadMutatorBests(storage) {
  const store = getStorage(storage);
  const empty = { version: CLASSIC_MUTATOR_BESTS_VERSION, combos: {} };
  if (!store) return empty;
  let parsed;
  try {
    const raw = store.getItem(CLASSIC_MUTATOR_BESTS_KEY);
    if (!raw) return empty;
    parsed = JSON.parse(raw);
  } catch (e) {
    return empty;
  }
  if (
    !parsed
    || typeof parsed !== 'object'
    || parsed.version !== CLASSIC_MUTATOR_BESTS_VERSION
    || !parsed.combos
    || typeof parsed.combos !== 'object'
    || Array.isArray(parsed.combos)
  ) {
    return empty;
  }
  const combos = {};
  Object.entries(parsed.combos).forEach(([k, v]) => {
    if (isValidComboKey(k)) {
      const n = toCount(v);
      if (n > 0) combos[k] = n;
    }
  });
  return { version: CLASSIC_MUTATOR_BESTS_VERSION, combos };
}

function saveMutatorBests(data, storage) {
  const store = getStorage(storage);
  if (!store) return false;
  try {
    store.setItem(CLASSIC_MUTATOR_BESTS_KEY, JSON.stringify(data));
    return true;
  } catch (e) {
    return false;
  }
}

export function getMutatorBest(comboKey, storage) {
  if (!isValidComboKey(comboKey)) return 0;
  return loadMutatorBests(storage).combos[comboKey] || 0;
}

export function recordMutatorBest(comboKey, streak, storage) {
  if (!isValidComboKey(comboKey)) return { best: 0, isNewBest: false };
  const data = loadMutatorBests(storage);
  const prev = data.combos[comboKey] || 0;
  const s = toCount(streak);
  const best = Math.max(prev, s);
  const isNewBest = s > prev;
  if (best > 0) {
    data.combos[comboKey] = best;
    saveMutatorBests(data, storage);
  }
  return { best, isNewBest };
}
