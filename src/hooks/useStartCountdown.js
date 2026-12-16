import { useState, useRef, useCallback, useEffect } from 'react';
import { nextCountdownWaitMs } from '../game/countdown';

// A lead-in countdown before the clock starts. One timer at a time: start()
// replaces any countdown already running, cancel() clears it, and nothing
// is left behind on unmount. `remainingMs` is null when no countdown runs.
export default function useStartCountdown() {
  const [remainingMs, setRemainingMs] = useState(null);
  const timerRef = useRef(null);

  const clear = () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  const cancel = useCallback(() => {
    clear();
    setRemainingMs(null);
  }, []);

  const start = useCallback((gapMs, onDone) => {
    clear();
    const step = (left) => {
      if (left <= 0) {
        timerRef.current = null;
        setRemainingMs(null);
        onDone();
        return;
      }
      setRemainingMs(left);
      const wait = nextCountdownWaitMs(left);
      timerRef.current = setTimeout(() => step(left - wait), wait);
    };
    step(gapMs);
  }, []);

  useEffect(() => clear, []);

  return { remainingMs, active: remainingMs !== null, start, cancel };
}
