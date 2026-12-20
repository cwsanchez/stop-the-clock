// LocalStorage persistence for Classic, Weenie Hut Jr, and Fever mutator
// toggles and per-mode, per-combo personal bests. All live under dedicated
// keys so vanilla progress ('stc:v1:progress') is never touched by mutator runs.
import {
  DEFAULT_CLASSIC_MUTATORS,
  normalizeMutators,
  MUTATOR_KEYS,
} from '../game/classicMutators';

export const CLASSIC_MUTATORS_KEY = 'stc:v1:classicMutators';
export const WEENIE_MUTATORS_KEY = 'stc:v1:weenieMutators';
export const FEVER_MUTATORS_KEY = 'stc:v1:feverMutators';
export const CLASSIC_MUTATOR_BESTS_KEY = 'stc:v1:classicMutatorBests';
export const WEENIE_MUTATOR_BESTS_KEY = 'stc:v1:weenieMutatorBests';
export const FEVER_MUTATOR_BESTS_KEY = 'stc:v1:feverMutatorBests';
export const FEVER_EASY_MUTATOR_BESTS_KEY = 'stc:v1:feverEasyMutatorBests';
export const CLASSIC_MUTATOR_BESTS_VERSION = 1;

const MUTATORS_KEY_BY_MODE = Object.freeze({
  classic: CLASSIC_MUTATORS_KEY,
  weenie: WEENIE_MUTATORS_KEY,
  fever: FEVER_MUTATORS_KEY,
});

const BESTS_KEY_BY_MODE = Object.freeze({
  classic: CLASSIC_MUTATOR_BESTS_KEY,
  weenie: WEENIE_MUTATOR_BESTS_KEY,
  fever: FEVER_MUTATOR_BESTS_KEY,
  feverEasy: FEVER_EASY_MUTATOR_BESTS_KEY,
});

export function feverMutatorBestsMode(difficulty = 'normal') {
  return difficulty === 'easy' ? 'feverEasy' : 'fever';
}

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

export function loadMutators(mode = 'classic', storage) {
  const key = MUTATORS_KEY_BY_MODE[mode];
  const store = getStorage(storage);
  if (!key || !store) return { ...DEFAULT_CLASSIC_MUTATORS };
  try {
    const raw = store.getItem(key);
    if (!raw) return { ...DEFAULT_CLASSIC_MUTATORS };
    return normalizeMutators(JSON.parse(raw));
  } catch (e) {
    return { ...DEFAULT_CLASSIC_MUTATORS };
  }
}

export function saveMutators(mode = 'classic', mutators, storage) {
  const key = MUTATORS_KEY_BY_MODE[mode];
  const store = getStorage(storage);
  if (!key || !store) return false;
  try {
    store.setItem(key, JSON.stringify(normalizeMutators(mutators)));
    return true;
  } catch (e) {
    return false;
  }
}

export function loadClassicMutators(storage) {
  return loadMutators('classic', storage);
}

export function saveClassicMutators(mutators, storage) {
  return saveMutators('classic', mutators, storage);
}

export function loadModeMutatorBests(mode = 'classic', storage) {
  const key = BESTS_KEY_BY_MODE[mode];
  const store = getStorage(storage);
  const empty = { version: CLASSIC_MUTATOR_BESTS_VERSION, combos: {} };
  if (!key || !store) return empty;
  let parsed;
  try {
    const raw = store.getItem(key);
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

export function loadMutatorBests(storage) {
  return loadModeMutatorBests('classic', storage);
}

function saveModeMutatorBests(mode, data, storage) {
  const key = BESTS_KEY_BY_MODE[mode];
  const store = getStorage(storage);
  if (!key || !store) return false;
  try {
    store.setItem(key, JSON.stringify(data));
    return true;
  } catch (e) {
    return false;
  }
}

export function getModeMutatorBest(mode, comboKey, storage) {
  if (!BESTS_KEY_BY_MODE[mode] || !isValidComboKey(comboKey)) return 0;
  return loadModeMutatorBests(mode, storage).combos[comboKey] || 0;
}

export function recordModeMutatorBest(mode, comboKey, streak, storage) {
  if (!BESTS_KEY_BY_MODE[mode] || !isValidComboKey(comboKey)) {
    return { best: 0, isNewBest: false };
  }
  const data = loadModeMutatorBests(mode, storage);
  const prev = data.combos[comboKey] || 0;
  const s = toCount(streak);
  const best = Math.max(prev, s);
  const isNewBest = s > prev;
  if (best > 0) {
    data.combos[comboKey] = best;
    saveModeMutatorBests(mode, data, storage);
  }
  return { best, isNewBest };
}

export function getMutatorBest(comboKey, storage) {
  return getModeMutatorBest('classic', comboKey, storage);
}

export function recordMutatorBest(comboKey, streak, storage) {
  return recordModeMutatorBest('classic', comboKey, streak, storage);
}
