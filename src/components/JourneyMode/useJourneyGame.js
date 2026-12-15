import { useCallback, useEffect, useRef, useState } from 'react';
import useTimerStore, { getElapsedNow } from '../../stores/useTimerStore';
import useJourneyStore from '../../stores/useJourneyStore';
import useGameStore from '../../stores/useGameStore';
import { isRulesPanelOpen } from '../../stores/useRulesPanelStore';
import useSound from '../../hooks/useSound';
import { fireBossDefeatConfetti } from './BossVisuals';
import useJourneyPause, { freezeJourney, isJourneyFrozen } from './useJourneyPause';

// Journey's timers and input wiring: the 250 ms game loop, the power-up
// spawn loop, the handlers for HIT, orbs, start, reset and End Run, and
// (via useJourneyPause) pausing. While the run is frozen, presses do nothing.
export default function useJourneyGame({ resetTimerLoop }) {
  const { startTimer, stopTimer, resetTimer } = useTimerStore();
  const {
    journeyActive, journeyEnded,
    startJourney, journeyPress, endJourney,
    spawnFloatingTarget,
    clickReaperOrb,
    resetJourney,
  } = useJourneyStore();
  const {
    playFeverHit, playFeverPerfect, playMultiplierChime, playFeverEnd,
    playLifeLost, playBossDefeat, playPowerUp, playShieldBreak,
  } = useSound();

  const frozen = useJourneyStore((s) => s.pausedAt !== null);
  const journeyIntervalRef = useRef(null);
  const targetSpawnRef = useRef(null);
  const targetDueRef = useRef(null); // Date.now() the next power-up orb spawns
  const targetLeftRef = useRef(null); // ms left on that countdown when frozen
  const [shieldFlash, setShieldFlash] = useState(false);
  const [lifeLostFlash, setLifeLostFlash] = useState(false);
  const [escapedBoss, setEscapedBoss] = useState(null); // shown briefly

  useEffect(() => {
    if (journeyEnded) {
      const { finalScore } = useJourneyStore.getState();
      useGameStore.setState({ score: Math.round(finalScore) });
    }
  }, [journeyEnded]);

  useEffect(() => {
    return () => {
      if (journeyIntervalRef.current) clearInterval(journeyIntervalRef.current);
      if (targetSpawnRef.current) clearTimeout(targetSpawnRef.current);
    };
  }, []);

  // Feedback for anything that costs a life (or the shield instead).
  const flashShieldBreak = useCallback(() => {
    setShieldFlash(true);
    playShieldBreak();
    setTimeout(() => setShieldFlash(false), 500);
  }, [playShieldBreak]);

  const flashLifeLost = useCallback(() => {
    setLifeLostFlash(true);
    playLifeLost();
    setTimeout(() => setLifeLostFlash(false), 400);
  }, [playLifeLost]);

  const handleJourneyEnd = useCallback((ms) => {
    endJourney(ms);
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
        if (e.type === 'shieldBroken') flashShieldBreak();
        else if (e.type === 'lifeLost') flashLifeLost();
        else if (e.type === 'bossEscaped') {
          setEscapedBoss(e.boss);
          setTimeout(() => setEscapedBoss(null), 1800);
        }
      });
      if (ended) {
        handleJourneyEnd(tState.elapsedMs);
        return;
      }

      // The offer is a decision, not a test: freeze the run while it's open.
      if (useJourneyStore.getState().specialBossOffer) freezeJourney();
    }, 250);

    return () => {
      if (journeyIntervalRef.current) {
        clearInterval(journeyIntervalRef.current);
        journeyIntervalRef.current = null;
      }
    };
  }, [journeyActive, handleJourneyEnd, flashShieldBreak, flashLifeLost]);

  // Target spawning loop. Freezing stops the countdown to the next orb and
  // thawing picks it up with the time that was left.
  useEffect(() => {
    if (!journeyActive) {
      if (targetSpawnRef.current) {
        clearTimeout(targetSpawnRef.current);
        targetSpawnRef.current = null;
      }
      targetLeftRef.current = null;
      return;
    }
    if (frozen) return;

    const scheduleNext = (delay = 8000 + Math.random() * 4000) => {
      targetDueRef.current = Date.now() + delay;
      targetSpawnRef.current = setTimeout(() => {
        if (useJourneyStore.getState().journeyActive) {
          spawnFloatingTarget();
          scheduleNext();
        }
      }, delay);
    };
    scheduleNext(targetLeftRef.current ?? undefined);
    targetLeftRef.current = null;

    return () => {
      if (targetSpawnRef.current) {
        clearTimeout(targetSpawnRef.current);
        targetSpawnRef.current = null;
        targetLeftRef.current = Math.max(0, targetDueRef.current - Date.now());
      }
    };
  }, [journeyActive, frozen, spawnFloatingTarget]);

  const handleStart = useCallback(() => {
    // The rules panel is modal: nothing starts until it's closed.
    if (isRulesPanelOpen()) return;
    resetTimerLoop();
    resetTimer();
    setTimeout(() => {
      startTimer();
      const ms = useTimerStore.getState().elapsedMs;
      startJourney(ms);
    }, 50);
  }, [resetTimerLoop, resetTimer, startTimer, startJourney]);

  // Every timed press: HIT, or a click on a boss orb (`aim`).
  const press = useCallback((aim = null) => {
    if (!useJourneyStore.getState().journeyActive || isJourneyFrozen()) return null;

    // Judge the exact moment of input, not the last painted frame.
    const currentMs = getElapsedNow();
    const result = journeyPress(currentMs, aim);

    // Celebrate on the press that did it, whatever kind of press it was.
    const defeated = result.bossDefeated || result.specialBossDefeated;
    if (defeated) {
      fireBossDefeatConfetti(defeated.color || '#a855f7');
      playBossDefeat();
    }

    // A second press in the same window is not judged again: no hit, no
    // miss (an aimed one may still have taken its orb, above).
    if (result.outcome === 'ignored') return result;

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

    const { isPerfect, multiplier: newMultiplier, oldMultiplier } = result;

    if (isPerfect) {
      playFeverPerfect();
    } else {
      playFeverHit();
    }

    if (newMultiplier > oldMultiplier) {
      const wholeOld = Math.floor(oldMultiplier);
      const wholeNew = Math.floor(newMultiplier);
      if (wholeNew > wholeOld || newMultiplier >= 5) {
        setTimeout(() => playMultiplierChime(newMultiplier), 150);
      }
    }
    return result;
  }, [journeyPress, handleJourneyEnd, flashShieldBreak, flashLifeLost, playFeverHit, playFeverPerfect, playMultiplierChime, playBossDefeat]);

  const handleHit = useCallback(() => {
    if (!journeyActive) return;
    press();
  }, [journeyActive, press]);

  // A power-up orb is collected by a press on :00, which is also that
  // second's hit.
  const handleCollectTarget = useCallback((targetId) => {
    const result = press({ type: 'powerUp', id: targetId });
    if (result?.powerUp) playPowerUp();
  }, [press, playPowerUp]);

  const handleClickBossOrb = useCallback((orbId) => {
    press({ type: 'bossOrb', id: orbId });
  }, [press]);

  const handleClickReaperOrb = useCallback((orbId) => {
    if (!useJourneyStore.getState().journeyActive || isJourneyFrozen()) return;
    const defeated = clickReaperOrb(orbId);
    if (defeated) {
      fireBossDefeatConfetti(defeated.color || '#f87171');
      playBossDefeat();
    }
  }, [clickReaperOrb, playBossDefeat]);

  // End Run: finish now, through the same path as losing the last life, so
  // the end screen, local best and Submit treat it like any finished run.
  // The clock is frozen at the moment the run was paused.
  const handleEndRun = useCallback(() => {
    if (!useJourneyStore.getState().journeyActive) return;
    const ms = getElapsedNow();
    useJourneyStore.setState({ paused: false, pausedAt: null });
    handleJourneyEnd(ms);
  }, [handleJourneyEnd]);

  const pauseControls = useJourneyPause({ onEndRun: handleEndRun });

  const handleReset = useCallback(() => {
    resetJourney();
    resetTimerLoop();
    resetTimer();
  }, [resetJourney, resetTimerLoop, resetTimer]);

  return {
    shieldFlash,
    lifeLostFlash,
    escapedBoss,
    handleStart,
    handleHit,
    handleCollectTarget,
    handleClickBossOrb,
    handleClickReaperOrb,
    handleReset,
    frozen,
    ...pauseControls,
  };
}
