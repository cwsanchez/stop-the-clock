import { create } from 'zustand';
import {
  normalizeMutators,
  pickNextMarkedTarget,
} from '../game/classicMutators';
import {
  loadClassicMutators,
  saveClassicMutators,
} from '../lib/classicMutatorsStorage';

// Classic mutators UI selection (persisted) + active run snapshot.
//   selected           user's current toggle state, persisted to stc:v1:classicMutators
//   runMutators        snapshot of `selected` taken when a Classic run starts
//                      (null while idle), so mid-run / post-miss toggles never
//                      alter an already-started run
//   targetCs           current Marked Target centisecond (null when off/idle)
//   lastJudgedTargetCs target centisecond that the last stop was judged against
//                      (0 when vanilla or idle) so PressOffsetReadout stays exact
//                      even after `targetCs` advances to the next target on a hit
const useClassicMutatorsStore = create((set, get) => ({
  selected: loadClassicMutators(),
  runMutators: null,
  targetCs: null,
  lastJudgedTargetCs: 0,

  toggleMutator: (key) => {
    const cur = get().selected;
    if (!(key in cur)) return cur;
    const next = normalizeMutators({ ...cur, [key]: !cur[key] });
    saveClassicMutators(next);
    set({ selected: next });
    return next;
  },

  setMutators: (patch) => {
    const next = normalizeMutators({ ...get().selected, ...patch });
    saveClassicMutators(next);
    set({ selected: next });
    return next;
  },

  // Reload from localStorage (helpful in tests after localStorage changes).
  hydrateFromStorage: () => {
    set({
      selected: loadClassicMutators(),
      runMutators: null,
      targetCs: null,
      lastJudgedTargetCs: 0,
    });
  },

  startRun: (rng) => {
    const runMutators = { ...get().selected };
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
