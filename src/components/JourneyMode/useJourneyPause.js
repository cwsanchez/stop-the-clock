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

// Pause / resume / End Run wiring: the Pause button, the P key, hiding the
// tab, the End Run confirm step, accepting / declining the offer, and
// picking a perk.
export default function useJourneyPause({ onEndRun }) {
  const journeyActive = useJourneyStore((s) => s.journeyActive);
  const paused = useJourneyStore((s) => s.paused);
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  const confirmingRef = useRef(false);
  confirmingRef.current = confirmingEnd;

  const pause = useCallback(() => {
    if (!useJourneyStore.getState().journeyActive) return;
    useJourneyStore.setState({ paused: true });
    freezeJourney();
  }, []);

  const resume = useCallback(() => {
    setConfirmingEnd(false);
    useJourneyStore.setState({ paused: false });
    thawJourney();
  }, []);

  // End Run pauses first, so reading the confirm step costs nothing.
  const requestEndRun = useCallback(() => {
    if (!useJourneyStore.getState().journeyActive) return;
    pause();
    setConfirmingEnd(true);
  }, [pause]);

  // Back to the PAUSED screen; the player resumes from there.
  const cancelEndRun = useCallback(() => setConfirmingEnd(false), []);

  const confirmEndRun = useCallback(() => {
    setConfirmingEnd(false);
    onEndRun();
  }, [onEndRun]);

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
    if (!journeyActive) setConfirmingEnd(false);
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

  // P toggles pause, unless the player is typing, another dialog (sign-in,
  // rules, the offer, the perk draft) owns the keyboard, or the End Run
  // confirm is open.
  useEffect(() => {
    if (!journeyActive) return undefined;
    const onKey = (e) => {
      if (e.key !== 'p' && e.key !== 'P') return;
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target && e.target.closest && e.target.closest(TYPING)) return;
      if (confirmingRef.current) return;
      const s = useJourneyStore.getState();
      if (!s.journeyActive || s.specialBossOffer || s.perkDraft) return;
      if (document.querySelector('[aria-modal="true"]:not([data-journey-pause])')) return;
      e.preventDefault();
      if (s.paused) resume();
      else pause();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [journeyActive, pause, resume]);

  return {
    paused,
    confirmingEnd,
    pause,
    resume,
    requestEndRun,
    cancelEndRun,
    confirmEndRun,
    acceptOffer,
    declineOffer,
    pickPerk,
  };
}
