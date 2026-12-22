import { create } from 'zustand';
import {
  judgePress,
  shouldDecay,
  DEFAULT_FEVER_DIFFICULTY,
  normalizeFeverDifficulty,
  getFeverToleranceCs,
} from '../game/judge';
import { computeFeverScore } from '../game/feverScore';
import {
  FEVER_OVERDRIVE_POINT_FACTOR,
  applyFeverHeat,
  canAbsorbFeverSlip,
  getShieldDropMultiplier,
  isOverdriveActiveAt,
  resolveFeverHitOverdrive,
} from '../game/feverHeat';

// A Fever run ends when this long passes without a hit.
export const FEVER_INACTIVITY_MS = 5000;

const INITIAL_FEVER_2_STATE = {
  feverHeat: 0,
  feverOverdriveActive: false,
  feverOverdriveEndMs: 0,
  feverHeatShield: false,
  feverShieldSaves: 0,
};

const useGameStore = create((set, get) => ({
  mode: 'weenie', // 'weenie' (Casual) | 'classic' | 'fever' | 'journey'
  score: 0,
  personalBest: 0,
  runPreviousBest: null, // personalBest snapshot when a Casual/Classic streak begins
  bestStreak: 0,
  isNewBest: false,
  lastResult: null, // 'success' | 'fail' | null

  // Fever mode state
  currentMultiplier: 1,
  perfectStreak: 0,
  feverHitStreak: 0,
  totalHits: 0,
  totalSeconds: 0,
  feverTotal: 0,
  feverRunActive: false,
  feverEnded: false,
  feverRunDifficulty: DEFAULT_FEVER_DIFFICULTY,
  feverPreviousBest: null, // personalBest snapshot when a Fever run begins
  lastHitElapsedMs: 0,
  lastJudgedWindow: null, // window id of the last judged Fever press
  feverFinalScore: 0,
  feverEfficiency: 0,
  feverStartMs: 0,
  feverMultiplierResetNotified: false,
  ...INITIAL_FEVER_2_STATE,

  setMode: (mode) => set({
    mode,
    score: 0,
    runPreviousBest: null,
    lastResult: null,
    isNewBest: false,
    currentMultiplier: 1,
    perfectStreak: 0,
    feverHitStreak: 0,
    totalHits: 0,
    totalSeconds: 0,
    feverTotal: 0,
    feverRunActive: false,
    feverEnded: false,
    feverRunDifficulty: DEFAULT_FEVER_DIFFICULTY,
    feverPreviousBest: null,
    lastHitElapsedMs: 0,
    lastJudgedWindow: null,
    feverFinalScore: 0,
    feverEfficiency: 0,
    feverStartMs: 0,
    feverMultiplierResetNotified: false,
    ...INITIAL_FEVER_2_STATE,
  }),

  // An unranked hit (Weenie Hut Jr on Extra easy) grows the streak but
  // never counts toward the personal best.
  incrementScore: ({ ranked = true } = {}) => {
    const { score, personalBest } = get();
    const newScore = score + 1;
    const isNewBest = ranked && newScore > personalBest;
    set({
      score: newScore,
      lastResult: 'success',
      isNewBest,
      personalBest: isNewBest ? newScore : personalBest,
      bestStreak: isNewBest ? newScore : get().bestStreak,
    });
  },

  failAttempt: () => set({ lastResult: 'fail' }),

  resetGame: () => set({ score: 0, runPreviousBest: null, lastResult: null, isNewBest: false }),

  snapshotRunPreviousBest: () => set((s) => ({ runPreviousBest: s.personalBest })),

  setPersonalBest: (personalBest) => set({ personalBest }),
  setBestStreak: (bestStreak) => set({ bestStreak }),

  clearResult: () => set({ lastResult: null, isNewBest: false }),

  // Fever mode actions
  startFeverRun: (elapsedMs, difficulty = DEFAULT_FEVER_DIFFICULTY) => set((state) => ({
    feverRunActive: true,
    feverEnded: false,
    feverRunDifficulty: normalizeFeverDifficulty(difficulty),
    feverPreviousBest: state.personalBest,
    currentMultiplier: 1,
    perfectStreak: 0,
    feverHitStreak: 0,
    totalHits: 0,
    feverTotal: 0,
    feverFinalScore: 0,
    feverEfficiency: 0,
    feverStartMs: elapsedMs,
    lastHitElapsedMs: elapsedMs,
    lastJudgedWindow: null,
    lastResult: null,
    feverMultiplierResetNotified: false,
    ...INITIAL_FEVER_2_STATE,
  })),

  // Judges a Fever press at game-clock time `pressMs` and applies a hit,
  // Heat Charge, Overdrive 2× bonus beats, or a 1-slip Heat Shield save.
  // Returns the judgement:
  //   'ignored'      same target window as the last judged press (no-op)
  //   'shield-saved' mistimed press absorbed by Overdrive's Heat Shield
  //   'miss'         caller ends the run
  //   'hit'          hit applied (with Heat / Overdrive metadata)
  feverPress: (pressMs, { targetCs = 0 } = {}) => {
    const state = get();
    const chainReset = state.totalHits > 0 && shouldDecay(pressMs - state.lastHitElapsedMs);
    const overdriveNow = isOverdriveActiveAt(
      state.feverOverdriveActive,
      state.feverOverdriveEndMs,
      pressMs,
    );
    const pointFactor = overdriveNow ? FEVER_OVERDRIVE_POINT_FACTOR : 1;

    const result = judgePress({
      pressMs,
      lastHitMs: state.lastHitElapsedMs,
      lastWindowId: state.lastJudgedWindow,
      multiplier: state.currentMultiplier,
      perfectStreak: state.perfectStreak,
      toleranceCs: getFeverToleranceCs(state.feverRunDifficulty),
      targetCs,
      pointFactor,
    });

    if (result.outcome === 'ignored') return result;

    if (result.outcome === 'miss') {
      if (canAbsorbFeverSlip({
        overdriveActive: state.feverOverdriveActive,
        overdriveEndMs: state.feverOverdriveEndMs,
        heatShield: state.feverHeatShield,
        pressMs,
      })) {
        const dropMultiplier = getShieldDropMultiplier(state.currentMultiplier);
        set({
          currentMultiplier: dropMultiplier,
          feverHeat: 0,
          feverOverdriveActive: false,
          feverOverdriveEndMs: 0,
          feverHeatShield: false,
          feverShieldSaves: state.feverShieldSaves + 1,
          perfectStreak: 0,
          feverHitStreak: 0,
          lastHitElapsedMs: pressMs,
          lastJudgedWindow: result.windowId,
          lastResult: 'shield-saved',
          feverMultiplierResetNotified: false,
        });
        return {
          ...result,
          outcome: 'shield-saved',
          multiplier: dropMultiplier,
          shieldSaved: true,
        };
      }

      set({
        lastJudgedWindow: result.windowId,
        feverOverdriveActive: false,
        feverOverdriveEndMs: 0,
        feverHeatShield: false,
      });
      return result;
    }

    const heatStep = applyFeverHeat({
      heat: state.feverHeat,
      multiplierAfter: result.multiplier,
      isPerfect: result.isPerfect,
      chainReset,
    });

    const nextMultiplier = heatStep.multiplier;
    const overdriveNext = resolveFeverHitOverdrive({
      pressMs,
      oldMultiplier: result.oldMultiplier,
      newMultiplier: nextMultiplier,
      overdriveActive: state.feverOverdriveActive,
      overdriveEndMs: state.feverOverdriveEndMs,
      heatShield: state.feverHeatShield,
    });

    set({
      feverTotal: state.feverTotal + result.points,
      totalHits: state.totalHits + 1,
      currentMultiplier: nextMultiplier,
      feverHeat: heatStep.heat,
      feverOverdriveActive: overdriveNext.overdriveActive,
      feverOverdriveEndMs: overdriveNext.overdriveEndMs,
      feverHeatShield: overdriveNext.heatShield,
      perfectStreak: result.perfectStreak,
      feverHitStreak: chainReset ? 1 : state.feverHitStreak + 1,
      lastHitElapsedMs: pressMs,
      lastJudgedWindow: result.windowId,
      lastResult: result.isPerfect ? 'perfect' : 'success',
      feverMultiplierResetNotified: false,
    });

    return {
      ...result,
      multiplier: nextMultiplier,
      heat: heatStep.heat,
      heatCharged: heatStep.heatCharged,
      overdriveActive: overdriveNext.overdriveActive,
      overdriveBonus: overdriveNow,
      overdriveStarted: overdriveNext.overdriveStarted,
    };
  },

  // Display only: shows the multiplier at 1 (and Heat at 0) once the player
  // has gone long enough without a hit that their next hit will reset it
  // anyway. The judge makes the actual decision at hit time.
  feverResetMultiplier: () => {
    const { feverMultiplierResetNotified, currentMultiplier, feverHeat } = get();
    if (!feverMultiplierResetNotified || currentMultiplier > 1 || feverHeat > 0) {
      set({
        currentMultiplier: 1,
        feverHeat: 0,
        perfectStreak: 0,
        feverHitStreak: 0,
        feverMultiplierResetNotified: true,
      });
    }
  },

  // Clears Overdrive & Heat Shield once the 12 s wave has elapsed.
  feverExpireOverdrive: () => {
    const { feverOverdriveActive, feverHeatShield } = get();
    if (feverOverdriveActive || feverHeatShield) {
      set({
        feverOverdriveActive: false,
        feverOverdriveEndMs: 0,
        feverHeatShield: false,
      });
    }
  },

  endFeverRun: (elapsedMs) => {
    const { feverTotal, totalHits, feverStartMs } = get();
    const { totalSecs, efficiency, finalScore } = computeFeverScore({
      feverTotal,
      totalHits,
      durationMs: elapsedMs - feverStartMs,
    });

    set({
      feverRunActive: false,
      feverEnded: true,
      feverHitStreak: 0,
      feverHeat: 0,
      feverOverdriveActive: false,
      feverOverdriveEndMs: 0,
      feverHeatShield: false,
      totalSeconds: totalSecs,
      feverFinalScore: finalScore,
      feverEfficiency: efficiency,
      lastResult: 'fail',
      score: Math.round(finalScore),
    });
  },

  resetFever: () => set({
    currentMultiplier: 1,
    perfectStreak: 0,
    feverHitStreak: 0,
    totalHits: 0,
    totalSeconds: 0,
    feverTotal: 0,
    feverRunActive: false,
    feverEnded: false,
    feverRunDifficulty: DEFAULT_FEVER_DIFFICULTY,
    feverPreviousBest: null,
    lastHitElapsedMs: 0,
    lastJudgedWindow: null,
    feverFinalScore: 0,
    feverEfficiency: 0,
    feverStartMs: 0,
    lastResult: null,
    isNewBest: false,
    score: 0,
    feverMultiplierResetNotified: false,
    ...INITIAL_FEVER_2_STATE,
  }),
}));

export default useGameStore;
