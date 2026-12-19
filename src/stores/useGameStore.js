import { create } from 'zustand';
import {
  judgePress,
  shouldDecay,
  DEFAULT_FEVER_DIFFICULTY,
  normalizeFeverDifficulty,
  getFeverToleranceCs,
} from '../game/judge';

// A Fever run ends when this long passes without a hit.
export const FEVER_INACTIVITY_MS = 5000;

const useGameStore = create((set, get) => ({
  mode: 'classic', // 'classic' | 'weenie' | 'fever' | 'journey'
  score: 0,
  personalBest: 0,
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
  lastHitElapsedMs: 0,
  lastJudgedWindow: null, // window id of the last judged Fever press
  feverFinalScore: 0,
  feverEfficiency: 0,
  feverStartMs: 0,
  feverMultiplierResetNotified: false,

  setMode: (mode) => set({
    mode,
    score: 0,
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
    feverFinalScore: 0,
    feverEfficiency: 0,
    feverStartMs: 0,
    feverMultiplierResetNotified: false,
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

  resetGame: () => set({ score: 0, lastResult: null, isNewBest: false }),

  setPersonalBest: (personalBest) => set({ personalBest }),
  setBestStreak: (bestStreak) => set({ bestStreak }),

  clearResult: () => set({ lastResult: null, isNewBest: false }),

  // Fever mode actions
  startFeverRun: (elapsedMs, difficulty = DEFAULT_FEVER_DIFFICULTY) => set({
    feverRunActive: true,
    feverEnded: false,
    feverRunDifficulty: normalizeFeverDifficulty(difficulty),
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
  }),

  // Judges a Fever press at game-clock time `pressMs` and applies a hit.
  // Returns the judgement; on 'miss' the caller ends the run, and an
  // 'ignored' press (same :00 window as the last one) changes nothing.
  feverPress: (pressMs) => {
    const state = get();
    const result = judgePress({
      pressMs,
      lastHitMs: state.lastHitElapsedMs,
      lastWindowId: state.lastJudgedWindow,
      multiplier: state.currentMultiplier,
      perfectStreak: state.perfectStreak,
      toleranceCs: getFeverToleranceCs(state.feverRunDifficulty),
    });

    if (result.outcome === 'ignored') return result;
    if (result.outcome === 'miss') {
      set({ lastJudgedWindow: result.windowId });
      return result;
    }

    const chainReset = state.totalHits > 0 && shouldDecay(pressMs - state.lastHitElapsedMs);
    set({
      feverTotal: state.feverTotal + result.points,
      totalHits: state.totalHits + 1,
      currentMultiplier: result.multiplier,
      perfectStreak: result.perfectStreak,
      feverHitStreak: chainReset ? 1 : state.feverHitStreak + 1,
      lastHitElapsedMs: pressMs,
      lastJudgedWindow: result.windowId,
      lastResult: result.isPerfect ? 'perfect' : 'success',
      feverMultiplierResetNotified: false,
    });
    return result;
  },

  // Display only: shows the multiplier at 1 once the player has gone long
  // enough without a hit that their next hit will reset it anyway. The
  // judge makes the actual decision at hit time.
  feverResetMultiplier: () => {
    const { feverMultiplierResetNotified } = get();
    if (!feverMultiplierResetNotified) {
      set({
        currentMultiplier: 1,
        perfectStreak: 0,
        feverHitStreak: 0,
        feverMultiplierResetNotified: true,
      });
    }
  },

  endFeverRun: (elapsedMs) => {
    const { feverTotal, totalHits, feverStartMs } = get();
    const totalMs = elapsedMs - feverStartMs;
    const totalSecs = Math.max(totalMs / 1000, 0.1);
    const efficiency = totalHits / totalSecs;
    const finalScore = Math.round(feverTotal * efficiency * 100) / 100;

    set({
      feverRunActive: false,
      feverEnded: true,
      feverHitStreak: 0,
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
    lastHitElapsedMs: 0,
    lastJudgedWindow: null,
    feverFinalScore: 0,
    feverEfficiency: 0,
    feverStartMs: 0,
    lastResult: null,
    isNewBest: false,
    score: 0,
    feverMultiplierResetNotified: false,
  }),
}));

export default useGameStore;
