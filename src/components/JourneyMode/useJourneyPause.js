import { useCallback, useEffect, useRef, useState } from 'react';
import useTimerStore from '../../stores/useTimerStore';
import useJourneyStore from '../../stores/useJourneyStore';

// A Journey run is frozen while the player has paused it, the special-boss
// offer is open, or a perk draft is open. Frozen means: the game clock stops (so hits,
// inactivity and life loss stop), and every Date.now() timer in the store is
// pushed back by the time spent frozen when it thaws (useJourneyStore's
// settleWallClock). The 250 ms game loop skips its work while the clock is
// stopped.

export function isJourneyFrozen() {
  return useJourneyStore.getState().pausedAt !== null;
}

export function freezeJourney() {
  if (isJourneyFrozen()) return;
  useTimerStore.getState().pauseClock();
  useJourneyStore.getState().holdWallClock();
}

// Thaws only once nothing is holding the run: not paused, no offer or draft open.
export function thawJourney() {
  const s = useJourneyStore.getState();
  if (!s.journeyActive || s.paused || s.specialBossOffer || s.perkDraft || s.pausedAt === null) return;
  s.releaseWallClock();
  useTimerStore.getState().resumeClock();
}

export const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';

// Pause / resume / Quick Restart / End Run wiring: the Pause button, the P
// and Shift+R / R keys, hiding the tab, the End Run and Restart confirm
// steps, accepting / declining the offer, and picking a perk.
export default function useJourneyPause({ onEndRun, onRestart }) {
  const journeyActive = useJourneyStore((s) => s.journeyActive);
  const paused = useJourneyStore((s) => s.paused);
  // null | 'end' | 'restart'
  const [confirming, setConfirming] = useState(null);
  const confirmingRef = useRef(null);
  confirmingRef.current = confirming;

  const pause = useCallback(() => {
    if (!useJourneyStore.getState().journeyActive) return;
    useJourneyStore.setState({ paused: true });
    freezeJourney();
  }, []);

  const resume = useCallback(() => {
    setConfirming(null);
    useJourneyStore.setState({ paused: false });
    thawJourney();
  }, []);

  // End Run pauses first, so reading the confirm step costs nothing.
  const requestEndRun = useCallback(() => {
    if (!useJourneyStore.getState().journeyActive) return;
    pause();
    setConfirming('end');
  }, [pause]);

  // Back to the PAUSED screen; the player resumes from there.
  const cancelEndRun = useCallback(() => setConfirming(null), []);

  const confirmEndRun = useCallback(() => {
    setConfirming(null);
    onEndRun();
  }, [onEndRun]);

  // Corner Restart / Shift+R pauses first and asks to confirm.
  const requestRestart = useCallback(() => {
    if (!useJourneyStore.getState().journeyActive) return;
    pause();
    setConfirming('restart');
  }, [pause]);

  const cancelRestart = useCallback(() => setConfirming(null), []);

  const confirmRestart = useCallback(() => {
    setConfirming(null);
    onRestart();
  }, [onRestart]);

  // Pause dialog Restart button and R while paused restart immediately.
  const restartNow = useCallback(() => {
    if (!useJourneyStore.getState().journeyActive) return;
    setConfirming(null);
    onRestart();
  }, [onRestart]);

  // The offer was shown on a frozen run. Settle the pause before accepting
  // so the special boss's fresh timers start from now, not from the past.
  const acceptOffer = useCallback(() => {
    const store = useJourneyStore.getState();
    store.settleWallClock();
    store.acceptSpecialBoss();
    thawJourney();
  }, []);

  const declineOffer = useCallback(() => {
    useJourneyStore.getState().declineSpecialBoss();
    thawJourney();
  }, []);

  // The draft was opened on a frozen run; the pick resumes it (unless a
  // second draft is waiting, or the tab was hidden meanwhile: then PAUSED).
  const pickPerk = useCallback((id) => {
    const store = useJourneyStore.getState();
    store.settleWallClock();
    store.pickPerk(id);
    thawJourney();
  }, []);

  useEffect(() => {
    if (!journeyActive) setConfirming(null);
  }, [journeyActive]);

  // Hiding the tab pauses the run (it used to cost a life when the clock
  // jumped on return). It stays paused until the player resumes.
  useEffect(() => {
    if (!journeyActive) return undefined;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') pause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [journeyActive, pause]);

  // P toggles pause, Shift+R opens the Restart confirm during live play, and
  // R restarts immediately while the Pause dialog is open. Ignored while
  // typing, when another dialog (sign-in, rules, the offer, the perk draft)
  // owns the keyboard, or while either confirm dialog is open.
  useEffect(() => {
    if (!journeyActive) return undefined;
    const onKey = (e) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target && e.target.closest && e.target.closest(TYPING)) return;
      if (confirmingRef.current) return;
      const s = useJourneyStore.getState();
      if (!s.journeyActive || s.specialBossOffer || s.perkDraft) return;
      if (document.querySelector('[aria-modal="true"]:not([data-journey-pause])')) return;

      if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        if (s.paused) resume();
        else pause();
        return;
      }

      if (e.key === 'r' || e.key === 'R') {
        if (s.paused) {
          e.preventDefault();
          restartNow();
        } else if (e.shiftKey) {
          e.preventDefault();
          requestRestart();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [journeyActive, pause, resume, requestRestart, restartNow]);

  return {
    paused,
    confirmingEnd: confirming === 'end',
    confirmingRestart: confirming === 'restart',
    pause,
    resume,
    requestEndRun,
    cancelEndRun,
    confirmEndRun,
    requestRestart,
    cancelRestart,
    confirmRestart,
    restartNow,
    acceptOffer,
    declineOffer,
    pickPerk,
  };
}
