import { useEffect, useRef } from 'react';
import { getElapsedNow } from '../stores/useTimerStore';
import useSettingsStore from '../stores/useSettingsStore';
import { shouldPlayBeatPulse } from '../utils/harmonicAudio';
import { getBeatPhase } from '../components/JourneyMode/stageMath';

// Triggers a soft rhythmic pulse on each :00 boundary (or .50 under Phantom Lord)
// while a run is actively ticking and a streak is underway.
// Runs independently of JourneyStageCanvas so audio pulse still works when
// prefers-reduced-motion disables visual canvas animation, and stops immediately
// when stopped, paused, hidden, or muted.
export default function useBeatPulse({
  running = false,
  paused = false,
  streak = 0,
  flowTier = 0,
  forceHalfSecond = false,
  playBeatPulse,
}) {
  const prevPhaseRef = useRef(null);
  const stateRef = useRef({ running, paused, streak, flowTier, forceHalfSecond, playBeatPulse });
  stateRef.current = { running, paused, streak, flowTier, forceHalfSecond, playBeatPulse };

  const active = running && !paused && (flowTier >= 2 || streak >= 2);

  useEffect(() => {
    if (!active || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      prevPhaseRef.current = null;
      return undefined;
    }

    // Seed phase from the current clock so enabling mid-second never fires falsely.
    prevPhaseRef.current = getBeatPhase(getElapsedNow(), stateRef.current.forceHalfSecond);
    let rafId = null;

    const tick = () => {
      const st = stateRef.current;
      if (!st.running || st.paused || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) {
        rafId = null;
        return;
      }

      const phase = getBeatPhase(getElapsedNow(), st.forceHalfSecond);
      const prev = prevPhaseRef.current;
      prevPhaseRef.current = phase;

      const crossed = prev !== null && prev > 0.7 && phase < 0.3;
      if (crossed) {
        const muted = useSettingsStore.getState().muted;
        if (
          typeof st.playBeatPulse === 'function'
          && shouldPlayBeatPulse({
            streak: st.streak,
            flowTier: st.flowTier,
            running: st.running,
            paused: st.paused,
            muted,
          })
        ) {
          st.playBeatPulse(st.flowTier, st.streak);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else if (rafId === null) {
        prevPhaseRef.current = getBeatPhase(getElapsedNow(), stateRef.current.forceHalfSecond);
        rafId = window.requestAnimationFrame(tick);
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    rafId = window.requestAnimationFrame(tick);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
      prevPhaseRef.current = null;
    };
  }, [active]);
}
