import { create } from 'zustand';
import { DEFAULT_FEVER_DIFFICULTY, normalizeFeverDifficulty } from '../game/judge';
import { normalizeThemePreset, applyThemePreset } from '../lib/themePresets';

// Player preferences that survive reloads. Separate from game progress so
// clearing one never touches the other.
export const SETTINGS_KEY = 'stc:v1:settings';

// Weenie Hut Jr's Countdown before the clock starts: 0–5 s in 0.5 s steps.
// Stored as `weenieStartGapMs` (its pre-5e name); keep that field so saved
// values survive.
export const START_GAP_MAX_MS = 5000;
export const START_GAP_STEP_MS = 500;

export const DEFAULT_SETTINGS = Object.freeze({
  muted: false,
  weenieExtraEasy: false,
  weenieStartGapMs: 0,
  feverDifficulty: DEFAULT_FEVER_DIFFICULTY,
});

// A stored countdown is used only if it is one of the slider's own values.
export function normalizeStartGapMs(value) {
  const n = Number(value);
  if (typeof value !== 'number' || !Number.isFinite(n)) return DEFAULT_SETTINGS.weenieStartGapMs;
  if (n < 0 || n > START_GAP_MAX_MS || n % START_GAP_STEP_MS !== 0) return DEFAULT_SETTINGS.weenieStartGapMs;
  return n;
}

function readStored() {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    return {};
  }
}

// Always a complete, valid settings object: anything missing or of the
// wrong type falls back to its default.
export function readSettings() {
  const stored = readStored();
  return {
    muted: stored.muted === true,
    weenieExtraEasy: stored.weenieExtraEasy === true,
    weenieStartGapMs: normalizeStartGapMs(stored.weenieStartGapMs),
    feverDifficulty: normalizeFeverDifficulty(stored.feverDifficulty),
  };
}

// The background colour preset lives under the same key but is read on its
// own, so the gameplay settings above keep their exact shape.
export function readThemePreset() {
  return normalizeThemePreset(readStored().themePreset);
}

// Saves only the keys in `patch`, keeping whatever else is stored, so
// changing one setting never drops the others.
function writeSettings(patch) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...readStored(), ...patch }));
  } catch (e) {
    // storage unavailable: the setting still applies for this visit
  }
}

const initialThemePreset = readThemePreset();
// Applied as the store loads (before React's first render), so a saved
// preset shows without a flash of the default colours.
applyThemePreset(initialThemePreset);

const useSettingsStore = create((set, get) => ({
  ...readSettings(),
  themePreset: initialThemePreset,
  setMuted: (muted) => {
    writeSettings({ muted });
    set({ muted });
  },
  toggleMuted: () => get().setMuted(!get().muted),
  setWeenieExtraEasy: (on) => {
    const weenieExtraEasy = on === true;
    writeSettings({ weenieExtraEasy });
    set({ weenieExtraEasy });
  },
  setWeenieStartGapMs: (ms) => {
    const weenieStartGapMs = normalizeStartGapMs(ms);
    writeSettings({ weenieStartGapMs });
    set({ weenieStartGapMs });
  },
  setFeverDifficulty: (difficulty) => {
    const feverDifficulty = normalizeFeverDifficulty(difficulty);
    writeSettings({ feverDifficulty });
    set({ feverDifficulty });
  },
  setThemePreset: (preset) => {
    const themePreset = normalizeThemePreset(preset);
    writeSettings({ themePreset });
    applyThemePreset(themePreset);
    set({ themePreset });
  },
}));

export default useSettingsStore;
