import { create } from 'zustand';
import { DEFAULT_FEVER_DIFFICULTY, normalizeFeverDifficulty } from '../game/judge';

// Player preferences that survive reloads. Separate from game progress so
// clearing one never touches the other.
export const SETTINGS_KEY = 'stc:v1:settings';

// Casual's Countdown before the clock starts: 0–5 s in 0.5 s steps.
// Stored as `weenieStartGapMs` (its pre-5e name); keep that field so saved
// values survive.
export const START_GAP_MAX_MS = 5000;
export const START_GAP_STEP_MS = 500;

// `muted` is the master mute (silences both SFX and music); `musicMuted`
// silences background music only while keeping SFX on. Unmuting `muted`
// restores whatever `musicMuted` preference was saved.
export const DEFAULT_SETTINGS = Object.freeze({
  muted: false,
  musicMuted: false,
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
    musicMuted: stored.musicMuted === true, // missing (older saves) = music on
    weenieExtraEasy: stored.weenieExtraEasy === true,
    weenieStartGapMs: normalizeStartGapMs(stored.weenieStartGapMs),
    feverDifficulty: normalizeFeverDifficulty(stored.feverDifficulty),
  };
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

const useSettingsStore = create((set, get) => ({
  ...readSettings(),
  setMuted: (muted) => {
    writeSettings({ muted });
    set({ muted });
  },
  toggleMuted: () => get().setMuted(!get().muted),
  setMusicMuted: (on) => {
    const musicMuted = on === true;
    writeSettings({ musicMuted });
    set({ musicMuted });
  },
  toggleMusicMuted: () => get().setMusicMuted(!get().musicMuted),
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
}));

export default useSettingsStore;
