import { create } from 'zustand';
import { appendEntry } from '../game/accuracy';

// Each mode's judged presses for the current run (Fever / Journey) or
// streak (Classic / Weenie Hut Jr), for the accuracy histogram and the share
// card. Kept apart from the game stores so recording can never touch
// judging or scoring. Not saved: a reload starts a fresh log.
const EMPTY = Object.freeze({ classic: [], weenie: [], fever: [], journey: [] });

const useRunStatsStore = create((set, get) => ({
  offsets: EMPTY,

  // `entry` comes from pressEntry() in src/game/accuracy.js.
  record: (mode, entry) => {
    const { offsets } = get();
    if (!offsets[mode] || !entry) return;
    set({ offsets: { ...offsets, [mode]: appendEntry(offsets[mode], entry) } });
  },

  clear: (mode) => {
    const { offsets } = get();
    if (!offsets[mode] || offsets[mode].length === 0) return;
    set({ offsets: { ...offsets, [mode]: [] } });
  },

  clearAll: () => set({ offsets: EMPTY }),
}));

export default useRunStatsStore;
