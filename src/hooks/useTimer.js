import { useRef, useCallback, useEffect } from 'react';
import useTimerStore, { timerClock, getElapsedNow } from '../stores/useTimerStore';

export default function useTimer() {
  const { running, setElapsedMs } = useTimerStore();
  const rafRef = useRef(null);

  const tick = useCallback(() => {
    if (timerClock.startTime !== null) {
      setElapsedMs(getElapsedNow());
    }
    rafRef.current = requestAnimationFrame(tick);
  }, [setElapsedMs]);

  useEffect(() => {
    if (running) {
      timerClock.startTime = performance.now();
      rafRef.current = requestAnimationFrame(tick);
    } else {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      // stopTimer() normally freezes the clock already; this covers any
      // path that flips `running` off without going through it.
      if (timerClock.startTime !== null) {
        timerClock.baseElapsed = getElapsedNow();
        timerClock.startTime = null;
      }
    }

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [running, tick]);

  const reset = useCallback(() => {
    timerClock.startTime = null;
    timerClock.baseElapsed = 0;
    timerClock.speedScale = 1;
    setElapsedMs(0);
  }, [setElapsedMs]);

  return { reset };
}
