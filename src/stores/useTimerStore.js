import { create } from 'zustand';

// Exact clock bookkeeping for the running timer. `useTimer` writes these
// when the timer starts/stops/resets; `getElapsedNow()` reads them so input
// handlers can judge the real moment of input instead of the last painted
// frame (`elapsedMs` is only updated once per animation frame).
export const timerClock = {
  startTime: null, // performance.now() when the current run segment began
  baseElapsed: 0, // clock ms accumulated before the current run segment
  speedScale: 1, // clock-ms per real-ms (1 normally, 1.25 in Classic Overclock)
};

export function getElapsedNow() {
  if (timerClock.startTime === null) return timerClock.baseElapsed;
  return timerClock.baseElapsed + (performance.now() - timerClock.startTime) * timerClock.speedScale;
}

const useTimerStore = create((set) => ({
  elapsedMs: 0,
  running: false,
  phase: 'idle', // 'idle' | 'running' | 'stopped-success' | 'stopped-fail'

  setElapsedMs: (ms) => set({ elapsedMs: ms }),
  setRunning: (running) => set({ running }),
  setPhase: (phase) => set({ phase }),

  getElapsedNow,

  startTimer: (speedScale = 1) => {
    timerClock.speedScale = (typeof speedScale === 'number' && Number.isFinite(speedScale) && speedScale > 0)
      ? speedScale
      : 1;
    set({ running: true, phase: 'running' });
  },

  // Freezes the clock at `judgedMs` (the exact value that was scored) so the
  // frozen display matches the judgement. Defaults to the exact time now.
  stopTimer: (wasSuccess, judgedMs = getElapsedNow()) => {
    timerClock.baseElapsed = judgedMs;
    timerClock.startTime = null;
    set({
      elapsedMs: judgedMs,
      running: false,
      phase: wasSuccess ? 'stopped-success' : 'stopped-fail',
    });
  },

  // Freezes the clock without ending the run (Journey's pause): the time
  // shown and getElapsedNow() hold still until resumeClock(). `phase` is
  // left alone. useTimer restarts the segment when `running` turns back on,
  // so the clock continues from exactly where it stopped.
  pauseClock: () => {
    const frozenMs = getElapsedNow();
    timerClock.baseElapsed = frozenMs;
    timerClock.startTime = null;
    set({ elapsedMs: frozenMs, running: false });
  },

  resumeClock: () => set({ running: true }),

  resetTimer: () => {
    timerClock.speedScale = 1;
    set({ elapsedMs: 0, running: false, phase: 'idle' });
  },
}));

export default useTimerStore;
