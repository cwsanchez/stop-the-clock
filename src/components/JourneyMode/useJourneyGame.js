import { useCallback, useEffect, useRef, useState } from 'react';
import useTimerStore, { getElapsedNow, timerClock } from '../../stores/useTimerStore';
import useJourneyStore, { INACTIVITY_PENALTY_MS } from '../../stores/useJourneyStore';
import useGameStore from '../../stores/useGameStore';
import { isRulesPanelOpen } from '../../stores/useRulesPanelStore';
import useSound from '../../hooks/useSound';
import useBeatPulse from '../../hooks/useBeatPulse';
import { fireBossDefeatConfetti } from './BossVisuals';
import { prefersReducedMotion } from '../../utils/motion';
import useJourneyPause, { freezeJourney, isJourneyFrozen, TYPING } from './useJourneyPause';
import useRunStatsStore from '../../stores/useRunStatsStore';
import { offsetEntry } from '../../game/accuracy';
import { perfectChainPoints } from '../../game/perks';
import { getDailyRun } from '../../game/daily';
import { recordDailyScore } from '../../lib/dailyBest';
import { emitStageFx } from './stageFx';
import { didFlowTierUp, getFlowTier } from './stageMath';

// Journey's timers and input wiring: the 250 ms game loop (the store's
// tick(), which also spawns bosses and power-ups), the handlers for HIT,
// orbs, start, reset and End Run, and (via useJourneyPause) pausing. While
// the run is frozen, presses do nothing.
export default function useJourneyGame({ resetTimerLoop }) {
  const { startTimer, stopTimer, resetTimer } = useTimerStore();
  const {
    journeyActive, journeyEnded,
    startJourney, journeyPress, endJourney,
    clickReaperOrb, activatePowerUp,
    resetJourney,
  } = useJourneyStore();
  const {
    playHitTier, playMultiplierChime, playFeverEnd,
    playLifeLost, playBossDefeat, playPowerUp, playShieldBreak, playPowerUpUse, playBossEscape, playOrbPop,
    playBeatPulse,
  } = useSound();

  const frozen = useJourneyStore((s) => s.pausedAt !== null);
  const hitsWithoutMiss = useJourneyStore((s) => s.hitsWithoutMiss);
  const forceHalfSecond = useJourneyStore((s) => s.forceHalfSecond);
  const journeyIntervalRef = useRef(null);
  const [shieldFlash, setShieldFlash] = useState(false);
  const [lifeLostFlash, setLifeLostFlash] = useState(false);
  const [escapedBoss, setEscapedBoss] = useState(null); // shown briefly
  const [inactivityNotice, setInactivityNotice] = useState(null);
  const inactivityNoticeTimerRef = useRef(null);
  // The last hit's tier label; `n` counts hits so the clock pulse restarts,
  // `motion` is false when the player asked for reduced motion.
  const [hitFeedback, setHitFeedback] = useState(null);
  const [multiplierBumps, setMultiplierBumps] = useState(0); // glow restarts
  const [tierSwell, setTierSwell] = useState({ n: 0, tier: 0 });

  useBeatPulse({
    running: journeyActive,
    paused: frozen,
    streak: hitsWithoutMiss,
    flowTier: getFlowTier(hitsWithoutMiss),
    forceHalfSecond,
    playBeatPulse,
  });

  useEffect(() => {
    if (journeyEnded) {
      const { finalScore } = useJourneyStore.getState();
      useGameStore.setState({ score: Math.round(finalScore) });
    }
  }, [journeyEnded]);

  useEffect(() => {
    return () => {
      if (journeyIntervalRef.current) clearInterval(journeyIntervalRef.current);
      if (inactivityNoticeTimerRef.current) clearTimeout(inactivityNoticeTimerRef.current);
    };
  }, []);

  const clearInactivityNotice = useCallback(() => {
    if (inactivityNoticeTimerRef.current) {
      clearTimeout(inactivityNoticeTimerRef.current);
      inactivityNoticeTimerRef.current = null;
    }
    setInactivityNotice(null);
  }, []);

  // Feedback for anything that costs a life (or the shield instead). With
  // reduced motion: the sound only, no flash or shake.
  const flashShieldBreak = useCallback(() => {
    playShieldBreak();
    emitStageFx({ type: 'shieldBroken', channel: 'journey' });
    if (prefersReducedMotion()) return;
    setShieldFlash(true);
    setTimeout(() => setShieldFlash(false), 500);
  }, [playShieldBreak]);

  const flashLifeLost = useCallback(() => {
    playLifeLost();
    emitStageFx({ type: 'lifeLost', channel: 'journey' });
    setHitFeedback(null);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(40);
    if (prefersReducedMotion()) return;
    setLifeLostFlash(true);
    setTimeout(() => setLifeLostFlash(false), 400);
  }, [playLifeLost]);

  const handleJourneyEnd = useCallback((ms) => {
    endJourney(ms);
    // A Daily Challenge run saves only to the daily bests (src/lib/dailyBest),
    // never to the normal Journey best or the leaderboards.
    const { daily, finalScore } = useJourneyStore.getState();
    if (daily) {
      useJourneyStore.setState({
        dailyResult: recordDailyScore(daily.date, finalScore, undefined, daily.mutators?.difficulty),
      });
    }
    stopTimer(false, ms);
    playFeverEnd();
  }, [endJourney, stopTimer, playFeverEnd]);

  // Main game loop
  useEffect(() => {
    if (!journeyActive) {
      if (journeyIntervalRef.current) {
        clearInterval(journeyIntervalRef.current);
        journeyIntervalRef.current = null;
      }
      return;
    }

    journeyIntervalRef.current = setInterval(() => {
      const tState = useTimerStore.getState();
      if (!useJourneyStore.getState().journeyActive || !tState.running) return;

      const { events, ended } = useJourneyStore.getState().tick(tState.elapsedMs);
      events.forEach((e) => {
        if (e.reason === 'inactivity') {
          const secs = INACTIVITY_PENALTY_MS / 1000;
          if (inactivityNoticeTimerRef.current) clearTimeout(inactivityNoticeTimerRef.current);
          setInactivityNotice((prev) => ({
            n: (prev?.n || 0) + 1,
            shielded: e.type === 'shieldBroken',
            text: e.type === 'shieldBroken'
              ? `No hit for ${secs}s — shield broken`
              : `No hit for ${secs}s — lost a life`,
          }));
          inactivityNoticeTimerRef.current = setTimeout(() => {
            setInactivityNotice(null);
            inactivityNoticeTimerRef.current = null;
          }, 2200);
        }
        if (e.type === 'shieldBroken') flashShieldBreak();
        else if (e.type === 'lifeLost') flashLifeLost();
        else if (e.type === 'bossEscaped') {
          playBossEscape();
          setEscapedBoss(e.boss);
          setTimeout(() => setEscapedBoss(null), 1800);
        }
      });
      if (ended) {
        handleJourneyEnd(tState.elapsedMs);
        return;
      }

      // The offer and the perk draft are decisions, not tests: freeze the
      // run while one is open.
      const s = useJourneyStore.getState();
      if (s.specialBossOffer || s.perkDraft) freezeJourney();
    }, 250);

    return () => {
      if (journeyIntervalRef.current) {
        clearInterval(journeyIntervalRef.current);
        journeyIntervalRef.current = null;
      }
    };
  }, [journeyActive, handleJourneyEnd, flashShieldBreak, flashLifeLost, playBossEscape]);

  // `daily`: a run description from getDailyRun() for a Daily Challenge run.
  const startRun = useCallback((daily = null) => {
    // The rules panel is modal: nothing starts until it's closed.
    if (isRulesPanelOpen()) return;
    setHitFeedback(null);
    setTierSwell({ n: 0, tier: 0 });
    clearInactivityNotice();
    useRunStatsStore.getState().clear('journey');
    resetTimerLoop();
    resetTimer();
    setTimeout(() => {
      startTimer();
      const ms = useTimerStore.getState().elapsedMs;
      const previousBest = daily ? 0 : useGameStore.getState().personalBest;
      startJourney(ms, { daily, previousBest });
    }, 50);
  }, [resetTimerLoop, resetTimer, startTimer, startJourney, clearInactivityNotice]);

  const handleStart = useCallback(() => startRun(null), [startRun]);
  // Today's run, fixed when it starts (a run begun before midnight counts
  // for the day it began).
  // `difficulty`: the Daily card's Easy / Normal toggle (same seed either way).
  const handleStartDaily = useCallback(
    (difficulty) => startRun(getDailyRun(undefined, typeof difficulty === 'string' ? difficulty : undefined)),
    [startRun],
  );

  // Every press: HIT, or a click on a power-up / boss orb (`aim`).
  const press = useCallback((aim = null) => {
    if (!useJourneyStore.getState().journeyActive || isJourneyFrozen()) return null;

    const prevHitsWithoutMiss = useJourneyStore.getState().hitsWithoutMiss;
    // Judge the exact moment of input, not the last painted frame.
    const currentMs = getElapsedNow();
    const result = journeyPress(currentMs, aim);
    // A special boss beaten on this press opened a perk draft: freeze at once.
    if (useJourneyStore.getState().perkDraft) freezeJourney();

    // Celebrate on the press that did it, whatever kind of press it was.
    const defeated = result.bossDefeated || result.specialBossDefeated;
    if (defeated) {
      fireBossDefeatConfetti(defeated.color || '#a855f7');
      playBossDefeat();
    }

    // Ignored press (same window, or an off-window orb click): no hit, no
    // miss, and not recorded in accuracy stats (an aimed one may still have
    // taken its orb, above).
    if (result.outcome === 'ignored') return result;
    // Accuracy stats only: recorded after judging, never read by it.
    useRunStatsStore.getState().record('journey', offsetEntry(result.offsetMs, result.outcome === 'hit'));

    if (result.outcome === 'miss') {
      if (result.shielded) {
        flashShieldBreak();
      } else {
        flashLifeLost();
        if (result.livesRemaining <= 0) {
          handleJourneyEnd(currentMs);
        }
      }
      return result;
    }

    const { tier, offsetMs, perfectStreak, points, multiplier: newMultiplier, oldMultiplier } = result;
    clearInactivityNotice();
    const chainBonus = perfectChainPoints(useJourneyStore.getState().perks, perfectStreak);
    const totalPoints = (points || 0) + chainBonus;
    const boostedPoints = totalPoints > oldMultiplier ? totalPoints : null;

    playHitTier(tier, perfectStreak);
    emitStageFx({ type: 'hit', channel: 'journey', tier, perfectStreak });
    const nextHitsWithoutMiss = useJourneyStore.getState().hitsWithoutMiss;
    const flowStep = didFlowTierUp(prevHitsWithoutMiss, nextHitsWithoutMiss);
    const motion = !prefersReducedMotion();
    if (flowStep.tieredUp) {
      emitStageFx({ type: 'tierUp', channel: 'journey', tier: flowStep.nextTier });
      if (motion) setTierSwell((prev) => ({ n: prev.n + 1, tier: flowStep.nextTier }));
    }
    setHitFeedback((prev) => ({
      n: (prev?.n || 0) + 1,
      tier,
      offsetMs,
      perfectStreak,
      boostedPoints,
      motion,
    }));

    if (newMultiplier > oldMultiplier) {
      if (motion) setMultiplierBumps((n) => n + 1);
      const wholeOld = Math.floor(oldMultiplier);
      const wholeNew = Math.floor(newMultiplier);
      if (wholeNew > wholeOld || newMultiplier >= 5) {
        setTimeout(() => playMultiplierChime(newMultiplier), 150);
      }
    }
    return result;
  }, [journeyPress, handleJourneyEnd, flashShieldBreak, flashLifeLost, playHitTier, playMultiplierChime, playBossDefeat, clearInactivityNotice]);

  const handleHit = useCallback(() => {
    if (!journeyActive) return;
    press();
  }, [journeyActive, press]);

  // A power-up orb can be collected into a free slot anytime; if tapped on
  // :00 it is also that second's hit.
  const handleCollectTarget = useCallback((targetId) => {
    const result = press({ type: 'powerUp', id: targetId });
    if (result?.powerUp) playPowerUp();
    return result;
  }, [press, playPowerUp]);

  // Using a slot is not a press: no judging, no hit, no miss.
  const handleUsePowerUp = useCallback((slot) => {
    if (!useJourneyStore.getState().journeyActive || isJourneyFrozen()) return;
    if (activatePowerUp(slot)) playPowerUpUse();
  }, [activatePowerUp, playPowerUpUse]);

  // Keys 1, 2 (3 with Extra Pocket), one per slot, use the slots (Space /
  // Enter stay HIT), unless the player is typing or a dialog (such as the
  // perk draft, whose own 1 / 2 / 3 pick a card) owns the keyboard.
  useEffect(() => {
    if (!journeyActive) return undefined;
    const onKey = (e) => {
      const slot = /^[1-9]$/.test(e.key) ? Number(e.key) - 1 : -1;
      if (slot < 0 || slot >= useJourneyStore.getState().powerUpSlots.length || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target && e.target.closest && e.target.closest(TYPING)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      handleUsePowerUp(slot);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [journeyActive, handleUsePowerUp]);

  // Every orb taken pops, on :00 or not (an off-:00 tap is otherwise silent).
  const handleClickBossOrb = useCallback((orbId) => {
    const result = press({ type: 'bossOrb', id: orbId });
    if (result?.took) playOrbPop();
    return result;
  }, [press, playOrbPop]);

  const handleClickReaperOrb = useCallback((orbId) => {
    const state = useJourneyStore.getState();
    if (!state.journeyActive || isJourneyFrozen()) return false;
    const hadOrb = state.currentSpecialBoss?.id === 'soulReaper'
      && state.reaperOrbs.some((o) => o.id === orbId);
    if (!hadOrb) return false;
    playOrbPop();
    const defeated = clickReaperOrb(orbId);
    if (useJourneyStore.getState().perkDraft) freezeJourney();
    if (defeated) {
      fireBossDefeatConfetti(defeated.color || '#f87171');
      playBossDefeat();
    }
    return true;
  }, [clickReaperOrb, playBossDefeat, playOrbPop]);

  // End Run: finish now, through the same path as losing the last life, so
  // the end screen, local best and Submit treat it like any finished run.
  // The clock is frozen at the moment the run was paused.
  const handleEndRun = useCallback(() => {
    if (!useJourneyStore.getState().journeyActive) return;
    const ms = getElapsedNow();
    useJourneyStore.setState({ paused: false, pausedAt: null });
    handleJourneyEnd(ms);
  }, [handleJourneyEnd]);

  // Quick Restart: abandon this run without recording it (no endJourney, no
  // local best, no Daily attempt) and start a fresh run immediately with the
  // same difficulty (or the same Daily seed).
  const handleQuickRestart = useCallback(() => {
    const { journeyActive: active, daily } = useJourneyStore.getState();
    if (!active) return;
    const nextDaily = daily ? getDailyRun(daily.date, daily.mutators?.difficulty) : null;
    const wasRunning = useTimerStore.getState().running;
    setHitFeedback(null);
    setTierSwell({ n: 0, tier: 0 });
    setEscapedBoss(null);
    setShieldFlash(false);
    setLifeLostFlash(false);
    clearInactivityNotice();
    useRunStatsStore.getState().clear('journey');
    resetTimerLoop();
    resetTimer();
    startTimer();
    if (wasRunning) timerClock.startTime = performance.now();
    const previousBest = nextDaily ? 0 : useGameStore.getState().personalBest;
    startJourney(0, { daily: nextDaily, previousBest });
  }, [resetTimerLoop, resetTimer, startTimer, startJourney, clearInactivityNotice]);

  const pauseControls = useJourneyPause({ onEndRun: handleEndRun, onRestart: handleQuickRestart });

  const handleReset = useCallback(() => {
    resetJourney();
    setHitFeedback(null);
    setTierSwell({ n: 0, tier: 0 });
    clearInactivityNotice();
    resetTimerLoop();
    resetTimer();
  }, [resetJourney, resetTimerLoop, resetTimer, clearInactivityNotice]);

  return {
    shieldFlash,
    lifeLostFlash,
    escapedBoss,
    inactivityNotice,
    hitFeedback,
    multiplierBumps,
    tierSwell,
    handleStart,
    handleStartDaily,
    handleHit,
    handleCollectTarget,
    handleUsePowerUp,
    handleClickBossOrb,
    handleClickReaperOrb,
    handleReset,
    frozen,
    ...pauseControls,
  };
}
