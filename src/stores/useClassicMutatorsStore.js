import { create } from 'zustand';
import {
  DEFAULT_CLASSIC_MUTATORS,
  normalizeMutators,
  pickNextMarkedTarget,
} from '../game/classicMutators';
import {
  loadMutators,
  saveMutators,
} from '../lib/classicMutatorsStorage';

function normalizeMode(mode) {
  if (mode === 'weenie') return 'weenie';
  if (mode === 'fever') return 'fever';
  return 'classic';
}

function loadAllSelected() {
  return {
    classic: loadMutators('classic'),
    weenie: loadMutators('weenie'),
    fever: loadMutators('fever'),
  };
}

// Classic, Weenie Hut Jr, and Fever mutators UI selection (persisted per mode)
// + active run snapshot.
//   selectedByMode     user's toggle state per mode ('classic' | 'weenie' | 'fever'),
//                      persisted to stc:v1:classicMutators / stc:v1:weenieMutators / stc:v1:feverMutators
//   selected           alias for selectedByMode.classic (backwards compatibility)
//   runMutators        snapshot of the mode's selected mutators taken when a run
//                      starts (null while idle), so mid-run / post-miss toggles
//                      never alter an already-started run
//   targetCs           current Marked Target centisecond (null when off/idle)
//   lastJudgedTargetCs target centisecond that the last stop was judged against
//                      (0 when vanilla or idle) so PressOffsetReadout stays exact
//                      even after `targetCs` advances to the next target on a hit
const initialSelected = loadAllSelected();

const useClassicMutatorsStore = create((set, get) => ({
  selectedByMode: initialSelected,
  selected: initialSelected.classic,
  runMutators: null,
  targetCs: null,
  lastJudgedTargetCs: 0,

  getSelected: (mode = 'classic') => {
    const m = normalizeMode(mode);
    return get().selectedByMode[m] || DEFAULT_CLASSIC_MUTATORS;
  },

  toggleMutator: (key, mode = 'classic') => {
    const m = normalizeMode(mode);
    const cur = get().selectedByMode[m];
    if (!(key in cur)) return cur;
    const next = normalizeMutators({ ...cur, [key]: !cur[key] });
    saveMutators(m, next);
    const selectedByMode = { ...get().selectedByMode, [m]: next };
    set({ selectedByMode, selected: selectedByMode.classic });
    return next;
  },

  setMutators: (patch, mode = 'classic') => {
    const m = normalizeMode(mode);
    const next = normalizeMutators({ ...get().selectedByMode[m], ...patch });
    saveMutators(m, next);
    const selectedByMode = { ...get().selectedByMode, [m]: next };
    set({ selectedByMode, selected: selectedByMode.classic });
    return next;
  },

  // Reload from localStorage (helpful in tests after localStorage changes).
  hydrateFromStorage: () => {
    const selectedByMode = loadAllSelected();
    set({
      selectedByMode,
      selected: selectedByMode.classic,
      runMutators: null,
      targetCs: null,
      lastJudgedTargetCs: 0,
    });
  },

  startRun: (modeOrRng = 'classic', maybeRng) => {
    const mode = typeof modeOrRng === 'string' ? normalizeMode(modeOrRng) : 'classic';
    const rng = typeof modeOrRng === 'function' ? modeOrRng : maybeRng;
    const runMutators = { ...get().selectedByMode[mode] };
    const targetCs = runMutators.marked ? pickNextMarkedTarget(null, rng) : null;
    set({
      runMutators,
      targetCs,
      lastJudgedTargetCs: 0,
    });
    return { runMutators, targetCs };
  },

  advanceTargetAfterHit: (judgedTargetCs, rng) => {
    const { runMutators } = get();
    const nextTarget = runMutators && runMutators.marked
      ? pickNextMarkedTarget(judgedTargetCs, rng)
      : null;
    set({
      lastJudgedTargetCs: judgedTargetCs || 0,
      targetCs: nextTarget,
    });
    return nextTarget;
  },

  recordMissTarget: (judgedTargetCs) => {
    set({ lastJudgedTargetCs: judgedTargetCs || 0 });
  },

  clearRun: () => set({
    runMutators: null,
    targetCs: null,
    lastJudgedTargetCs: 0,
  }),
}));

export default useClassicMutatorsStore;
