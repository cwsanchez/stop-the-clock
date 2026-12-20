// The Journey difficulty the player last picked, so it survives reloads.
// Stored as a bare key string ("easy" / "normal" / "insanity"). Anything
// else (missing, removed keys like "weenieJr", junk) reads as the default.
import { JOURNEY_DIFFICULTIES, DEFAULT_JOURNEY_DIFFICULTY } from '../game/judge';

export const JOURNEY_DIFFICULTY_KEY = 'stc:v1:journeyDifficulty';

export function normalizeJourneyDifficulty(value) {
  return JOURNEY_DIFFICULTIES.some((d) => d.key === value) ? value : DEFAULT_JOURNEY_DIFFICULTY;
}

function getStorage(storage) {
  if (storage) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch (e) {
    return null; // access can throw (e.g. storage disabled)
  }
}

export function readJourneyDifficulty(storage) {
  const store = getStorage(storage);
  if (!store) return DEFAULT_JOURNEY_DIFFICULTY;
  try {
    return normalizeJourneyDifficulty(store.getItem(JOURNEY_DIFFICULTY_KEY));
  } catch (e) {
    return DEFAULT_JOURNEY_DIFFICULTY;
  }
}

export function writeJourneyDifficulty(difficulty, storage) {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.setItem(JOURNEY_DIFFICULTY_KEY, normalizeJourneyDifficulty(difficulty));
  } catch (e) {
    // quota exceeded / private mode: the choice still applies this visit
  }
}
