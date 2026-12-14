import { create } from 'zustand';

// Player preferences that survive reloads. Separate from game progress so
// clearing one never touches the other.
export const SETTINGS_KEY = 'stc:v1:settings';

function readMuted() {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Boolean(parsed && parsed.muted === true);
  } catch (e) {
    return false;
  }
}

function writeSettings(settings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    // storage unavailable: the setting still applies for this visit
  }
}

const useSettingsStore = create((set, get) => ({
  muted: readMuted(),
  setMuted: (muted) => {
    writeSettings({ muted });
    set({ muted });
  },
  toggleMuted: () => get().setMuted(!get().muted),
}));

export default useSettingsStore;
