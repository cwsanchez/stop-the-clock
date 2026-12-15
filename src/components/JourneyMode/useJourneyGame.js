import { useCallback, useEffect, useRef, useState } from 'react';
import useTimerStore, { getElapsedNow } from '../../stores/useTimerStore';
import useJourneyStore, { INACTIVITY_PENALTY_MS } from '../../stores/useJourneyStore';
import useGameStore from '../../stores/useGameStore';
import { isRulesPanelOpen } from '../../stores/useRulesPanelStore';
import useSound from '../../hooks/useSound';
import { shouldDecay } from '../../game/judge';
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
    spawnFloatingTarget, collectTarget,
    clickBossOrb, clickReaperOrb,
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
      const jState = useJourneyStore.getState();
      const tState = useTimerStore.getState();
      if (!jState.journeyActive || !tState.running) return;

      const msSinceLastHit = tState.elapsedMs - jState.lastHitElapsedMs;
      const msSinceLastPenalty = tState.elapsedMs - jState.lastInactivityPenaltyMs;

      if (msSinceLastHit >= INACTIVITY_PENALTY_MS && msSinceLastPenalty >= INACTIVITY_PENALTY_MS) {
        const result = jState.journeyMiss();
        // lastHitElapsedMs is left alone: it is the real last hit, which the
        // judge uses for multiplier decay.
        useJourneyStore.setState({ lastInactivityPenaltyMs: tState.elapsedMs });

        if (result.shielded) {
          flashShieldBreak();
        } else {
          flashLifeLost();
          if (result.livesRemaining <= 0) {
            handleJourneyEnd(tState.elapsedMs);
            return;
          }
        }
      }

      // Display only: the judge decides decay at the next hit; this just
      // stops the HUD showing a multiplier that hit will not keep.
      if (shouldDecay(msSinceLastHit) && jState.currentMultiplier > 1) {
        useJourneyStore.setState({ currentMultiplier: 1, perfectStreak: 0 });
      }

      if (!jState.currentBoss && !jState.bossDefeatedAnimation && Date.now() >= jState.bossSpawnTime && jState.bossSpawnTime > 0) {
        jState.spawnBoss(tState.elapsedMs);
      }

      if (jState.currentBoss && jState.currentBoss.objective === 'orbCollect' && !jState.bossDefeatedAnimation) {
        const interval = jState.currentBoss.orbSpawnInterval || 2000;
        if (Date.now() - jState.lastBossOrbSpawnTime >= interval) {
          jState.spawnBossOrb();
        }
        jState.removeExpiredBossOrbs();
      }

      jState.removeExpiredTargets();

      if (jState.activePowerUp && Date.now() >= jState.powerUpEndMs) {
        useJourneyStore.setState({ activePowerUp: null, powerUpEndMs: 0, shieldActive: false });
      }

      if (jState.currentSpecialBoss?.id === 'soulReaper') {
        const loss = jState.removeExpiredReaperOrbs();
        if (loss.shielded > 0) flashShieldBreak();
        if (loss.livesLost > 0) {
          flashLifeLost();
          if (loss.livesRemaining <= 0) {
            handleJourneyEnd(tState.elapsedMs);
            return;
          }
        }
        const reaperState = useJourneyStore.getState();
        if (reaperState.reaperOrbs.length === 0 && reaperState.currentSpecialBoss?.id === 'soulReaper') {
          reaperState.spawnReaperOrbs();
        }
      }

      if (jState.currentSpecialBoss && Date.now() >= jState.specialBossMultiplierEndMs) {
        useJourneyStore.setState({
          currentSpecialBoss: null,
          specialBossMultiplierEndMs: 0,
          specialBonusBoss: null,
          lastSpecialBossDefeatedTime: Date.now(),
          forceHalfSecond: false,
          specialBossStreak: 0,
          reaperOrbs: [],
        });
      } else if (!jState.currentSpecialBoss && jState.specialBonusBoss && Date.now() >= jState.specialBossMultiplierEndMs) {
        // The ×3 from a special boss beaten early has now run out.
        useJourneyStore.setState({ specialBonusBoss: null, specialBossMultiplierEndMs: 0 });
      }

      const totalPlaytime = (tState.elapsedMs - jState.journeyStartMs) / 1000;
      jState.tryOfferSpecialBoss(totalPlaytime);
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

  const handleHit = useCallback(() => {
    if (!journeyActive || isJourneyFrozen()) return;

    // Judge the exact moment of input, not the last painted frame.
    const currentMs = getElapsedNow();
    const result = journeyPress(currentMs);

    // A second press in the same window is ignored: no hit, no miss.
    if (result.outcome === 'ignored') return;

    if (result.outcome === 'miss') {
      if (result.shielded) {
        flashShieldBreak();
      } else {
        flashLifeLost();
        if (result.livesRemaining <= 0) {
          handleJourneyEnd(currentMs);
        }
      }
      return;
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

    if (result.bossDefeated) {
      fireBossDefeatConfetti(result.bossDefeated.color || '#a855f7');
      playBossDefeat();
    }
  }, [journeyActive, journeyPress, handleJourneyEnd, flashShieldBreak, flashLifeLost, playFeverHit, playFeverPerfect, playMultiplierChime, playBossDefeat]);

  const handleCollectTarget = useCallback((targetId) => {
    if (isJourneyFrozen()) return;
    const currentMs = getElapsedNow();
    const result = collectTarget(targetId, currentMs);
    if (result) {
      playPowerUp();
    }
  }, [collectTarget, playPowerUp]);

  const handleClickBossOrb = useCallback((orbId) => {
    if (isJourneyFrozen()) return;
    const defeated = clickBossOrb(orbId);
    if (defeated) {
      fireBossDefeatConfetti(defeated.color || '#a855f7');
      playBossDefeat();
    }
  }, [clickBossOrb, playBossDefeat]);

  const handleClickReaperOrb = useCallback((orbId) => {
    if (isJourneyFrozen()) return;
    clickReaperOrb(orbId);
  }, [clickReaperOrb]);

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
