import React, { useCallback, useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'framer-motion';
import { Timer as TimerIcon, Trophy, Flame, Github, Shield } from 'lucide-react';

import Timer from '../Timer/Timer';
import Controls from '../Controls/Controls';
import ScoreDisplay from '../ScoreDisplay/ScoreDisplay';
import Leaderboard from '../Leaderboard/Leaderboard';
import ModeSwitcher from '../ModeSwitcher/ModeSwitcher';
import UserHeader from '../UserHeader/UserHeader';
import AuthModal from '../AuthModal/AuthModal';
import ChallengeModal from '../ChallengeModal/ChallengeModal';
import FeverParticles from '../FeverParticles/FeverParticles';
import FeverRulesPanel from '../FeverRulesPanel/FeverRulesPanel';
import ClassicRulesPanel from '../ClassicRulesPanel/ClassicRulesPanel';
import FeverEndScreen from '../FeverEndScreen/FeverEndScreen';
import JourneyMode from '../JourneyMode/JourneyMode';
import JourneyStageCanvas from '../JourneyMode/JourneyStageCanvas';
import { HitTierLabel } from '../JourneyMode/JourneyHud';
import { emitStageFx } from '../JourneyMode/stageFx';
import {
  streakToStageMultiplier,
  getFlowTier,
  didFlowTierUp,
  getFlowGlowColor,
} from '../JourneyMode/stageMath';
import CelebrationBadge from '../CelebrationBadge/CelebrationBadge';
import MuteToggle from '../MuteToggle/MuteToggle';
import MusicToggle from '../MusicToggle/MusicToggle';
import WeenieOptions from '../WeenieOptions/WeenieOptions';
import FeverDifficultySelect from '../FeverDifficultySelect/FeverDifficultySelect';
import ClassicMutators from '../ClassicMutators/ClassicMutators';

import useTimerStore, { getElapsedNow } from '../../stores/useTimerStore';
import useGameStore, { FEVER_INACTIVITY_MS } from '../../stores/useGameStore';
import useLeaderboardStore from '../../stores/useLeaderboardStore';
import useAuthStore from '../../stores/useAuthStore';
import useJourneyStore from '../../stores/useJourneyStore';
import useSettingsStore from '../../stores/useSettingsStore';
import useClassicMutatorsStore from '../../stores/useClassicMutatorsStore';
import useRulesPanelStore, { isRulesPanelOpen } from '../../stores/useRulesPanelStore';
import useTimer from '../../hooks/useTimer';
import useSound from '../../hooks/useSound';
import useBeatPulse from '../../hooks/useBeatPulse';
import useMusic from '../../hooks/useMusic';
import useStartCountdown from '../../hooks/useStartCountdown';
import { isStopSuccess, csToSeconds, getStopToleranceCs } from '../../utils/formatTime';
import { shouldDecay, FEVER_TOLERANCE_CS, FEVER_EASY_TOLERANCE_CS } from '../../game/judge';
import { feverRunBeatsBest } from '../../game/feverScore';
import { formatBestDelta } from '../../game/bestDelta';
import { isOverdriveActiveAt } from '../../game/feverHeat';
import { getFeverCardGlowAnimation } from '../../game/feverVisuals';
import {
  formatTargetCs,
  getActiveMutatorLabels,
  getMutatorComboKey,
  hasActiveMutators,
} from '../../game/classicMutators';
import { checkAndRecoverHealth, supabaseConfigured } from '../../lib/supabaseClient';
import { handlePrimaryActionKey, handlePrimaryActionKeyUp, handleResetKey } from '../../utils/pressHandlers';
import { fireConfetti as launchConfetti, prefersReducedMotion } from '../../utils/motion';
import { formatPressOffset, getPressOffset } from '../../utils/pressOffset';
import { pickStreakCelebration } from '../../utils/celebrations';
import { getModeProgress, recordStreak, recordScore } from '../../lib/localProgress';
import {
  feverMutatorBestsMode,
  getModeMutatorBest,
  recordModeMutatorBest,
} from '../../lib/classicMutatorsStorage';
import useRunStatsStore from '../../stores/useRunStatsStore';
import { offsetEntry, pressEntry } from '../../game/accuracy';
import RunSummary from '../RunSummary/RunSummary';

const STREAK_MODES = ['classic', 'weenie'];
const MUTATOR_MODES = ['classic', 'weenie', 'fever'];

// Local best/streak storage is used when there is no account to save to:
// Supabase isn't configured, or the player is a guest.
function usesLocalProgress() {
  return !supabaseConfigured || !useAuthStore.getState().user;
}

// Easy Fever keeps its own local best ('feverEasy') separate from Normal
// Fever ('fever'), for both guests and signed-in players.
function progressKeyFor(mode, feverDifficulty = 'normal') {
  return mode === 'fever' && feverDifficulty === 'easy' ? 'feverEasy' : mode;
}

// Weenie Hut Jr with Extra easy on: a wider window, so the run is unranked
// (no leaderboard submit, no personal best, no saved streak).
function isExtraEasyRun(mode) {
  return mode === 'weenie' && useSettingsStore.getState().weenieExtraEasy;
}

// Classic / Weenie / Fever with any mutator active: unranked, separate local
// combo best, never touches vanilla PB or saved streak.
function isMutatorRun(mode) {
  if (!MUTATOR_MODES.includes(mode)) return false;
  const st = useClassicMutatorsStore.getState();
  return hasActiveMutators(st.runMutators || st.getSelected(mode));
}

// The streak shown when a mode is opened: a guest's saved Weenie / Classic
// streak carries on, but an Extra easy or mutator run always starts from 0.
function savedStreak(mode) {
  return isExtraEasyRun(mode) || isMutatorRun(mode) ? 0 : getModeProgress(mode).streak;
}

// After a Classic / Weenie stop: how far the judged press was from the target
// (:00 normally, or the Marked Target when active).
function PressOffsetReadout() {
  const phase = useTimerStore((s) => s.phase);
  const elapsedMs = useTimerStore((s) => s.elapsedMs);
  const mode = useGameStore((s) => s.mode);
  const lastJudgedTargetCs = useClassicMutatorsStore((s) => s.lastJudgedTargetCs);
  const stopped = phase === 'stopped-success' || phase === 'stopped-fail';

  if (!stopped || !STREAK_MODES.includes(mode)) {
    return <div className="h-5 mt-1" aria-hidden="true" />;
  }

  const targetCs = lastJudgedTargetCs;
  // elapsedMs is frozen on the judged time when the timer stops.
  const { kind } = getPressOffset(elapsedMs, targetCs);
  return (
    <p
      role="status"
      data-testid="press-offset"
      className={`h-5 mt-1 text-sm font-mono tabular-nums tracking-wide ${
        kind === 'perfect' ? 'text-neon-green' : 'text-gray-400'
      }`}
    >
      {formatPressOffset(elapsedMs, targetCs)}
    </p>
  );
}
// Subtle one-line mode hint shown inside the card while idle (replaces the
// old auto-opening rules modal; full rules stay one click away via (i)).
function ModeInlineHint({ mode, phase, countingDown, feverRunActive, feverEnded, extraEasy, feverDifficulty }) {
  const isIdle = mode === 'fever'
    ? phase === 'idle' && !feverRunActive && !feverEnded
    : phase === 'idle' && !countingDown;
  if (!isIdle) return null;

  let text = '';
  let colorClass = 'text-gray-400';
  if (mode === 'weenie') {
    const tol = csToSeconds(getStopToleranceCs('weenie', { extraEasy }));
    text = `Stop within ±${tol}s of :00 to build a streak.`;
    colorClass = 'text-amber-200/70';
  } else if (mode === 'classic') {
    text = 'Stop on exact :00 to build a streak — one miss resets it.';
    colorClass = 'text-cyan-200/70';
  } else if (mode === 'fever') {
    const tol = feverDifficulty === 'easy'
      ? (FEVER_EASY_TOLERANCE_CS / 100).toFixed(2)
      : csToSeconds(FEVER_TOLERANCE_CS);
    text = `Nonstop clock — hit within ±${tol}s of :00 to build multiplier & Overdrive.`;
    colorClass = 'text-red-200/70';
  } else {
    return null;
  }

  return (
    <p
      data-testid="mode-inline-hint"
      className={`mt-1.5 px-2 text-center text-xs font-mono leading-relaxed max-w-md mx-auto ${colorClass}`}
    >
      {text}
    </p>
  );
}

// Casual / Classic: local personal-best delta shown after a miss when a
// previous best existed (never shown on the very first run or Extra easy).
function StreakBestDelta({ phase, mode, score, extraEasy }) {
  const runPreviousBest = useGameStore((s) => s.runPreviousBest);
  const runMutators = useClassicMutatorsStore((s) => s.runMutators);
  if (phase !== 'stopped-fail' || !STREAK_MODES.includes(mode)) return null;
  const mutated = hasActiveMutators(runMutators);
  if (mode === 'weenie' && extraEasy && !mutated) return null;

  const delta = formatBestDelta({ score, previousBest: runPreviousBest, decimals: 0 });
  if (!delta) return null;

  return (
    <p
      data-testid="best-delta"
      role="status"
      className={`mt-1.5 text-center text-xs font-mono ${
        delta.kind === 'newBest'
          ? 'text-neon-yellow font-semibold'
          : delta.kind === 'tied'
            ? (mode === 'weenie' ? 'text-amber-300' : 'text-neon-cyan')
            : 'text-gray-400'
      }`}
    >
      {delta.kind === 'newBest' ? `★ ${delta.text} ★` : delta.text}
    </p>
  );
}

// Classic / Weenie: after the miss that ends a streak, how the streak's
// stops landed and a Share button.
// Takes the phase / mode / score App already reads, so it adds no store
// subscriptions of its own beyond the press log.
function StreakSummary({ phase, mode, score, extraEasy }) {
  const entries = useRunStatsStore((s) => s.offsets[mode]);
  const runMutators = useClassicMutatorsStore((s) => s.runMutators);
  if (phase !== 'stopped-fail' || !STREAK_MODES.includes(mode) || !entries || entries.length === 0) return null;
  const mutators = getActiveMutatorLabels(runMutators);
  const centerLabel = runMutators?.marked ? 'target' : ':00';
  return (
    <RunSummary
      className="mt-6"
      mode={mode}
      score={score}
      entries={entries}
      extraEasy={mode === 'weenie' && extraEasy}
      mutators={mutators}
      centerLabel={centerLabel}
    />
  );
}

function GameMessage({ countingDown = false }) {
  const { phase } = useTimerStore();
  const {
    lastResult, mode, score, feverRunActive, feverEnded, currentMultiplier, feverOverdriveActive,
  } = useGameStore();
  const user = useAuthStore((s) => s.user);
  const extraEasy = useSettingsStore((s) => s.weenieExtraEasy);
  const selectedMutators = useClassicMutatorsStore((s) => s.selectedByMode[mode] || s.selected);
  const runMutators = useClassicMutatorsStore((s) => s.runMutators);
  const targetCs = useClassicMutatorsStore((s) => s.targetCs);
  const isWeenie = mode === 'weenie';
  const isFever = mode === 'fever';
  const activeMutators = runMutators || selectedMutators;
  const isMutated = STREAK_MODES.includes(mode) && hasActiveMutators(activeMutators);
  const canSubmit = Boolean(user) && score > 0 && !(isWeenie && extraEasy) && !isMutated;
  const markedRunningTarget = MUTATOR_MODES.includes(mode) && runMutators?.marked && targetCs !== null
    ? formatTargetCs(targetCs)
    : null;

  if (isFever && feverRunActive) {
    const targetLabel = markedRunningTarget || ':00';
    const urgency = feverOverdriveActive
      ? markedRunningTarget
        ? `OVERDRIVE! Hit at ${targetLabel} for 2× gold beats! ⚡`
        : 'OVERDRIVE! 2× GOLD BEATS! ⚡'
      : currentMultiplier >= 4
        ? 'NEON FIRE MODE! 🔥🔥🔥'
        : currentMultiplier >= 3
          ? 'ON FIRE! Keep going! 🔥🔥'
          : currentMultiplier >= 2
            ? `Heating up! Hit at ${targetLabel}! 🔥`
            : `Hit when centiseconds reach ${targetLabel}!`;

    return (
      <AnimatePresence mode="wait">
        <motion.p
          key={`fever-${currentMultiplier}-${feverOverdriveActive ? 'od' : 'base'}-${targetLabel}`}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -5 }}
          className={`text-sm font-mono tracking-wide mt-4 ${
            feverOverdriveActive
              ? 'text-amber-300 font-semibold'
              : currentMultiplier >= 4
                ? 'text-red-400'
                : currentMultiplier >= 2
                  ? 'text-orange-400'
                  : 'text-yellow-400'
          }`}
        >
          {urgency}
        </motion.p>
      </AnimatePresence>
    );
  }

  if (isFever && feverEnded) {
    return <div className="mt-4 h-5" />;
  }

  const messages = {
    idle: {
      text: isFever ? 'Ready for Fever Mode? Press Start!' : 'Press Start to begin',
      color: isFever ? 'text-red-400/70' : 'text-gray-500',
    },
    running: {
      text: isWeenie
        ? `Stop near ${markedRunningTarget || ':00'} — you have ±${csToSeconds(getStopToleranceCs(mode, { extraEasy }))}s forgiveness!`
        : markedRunningTarget
          ? `Stop when centiseconds hit ${markedRunningTarget}!`
          : 'Stop when centiseconds hit 00!',
      color: isWeenie ? 'text-amber-400' : 'text-neon-cyan',
    },
    'stopped-success': {
      text: isWeenie ? 'Nice one! Keep it going! ✨' : 'Perfect! Chain to keep going!',
      color: isWeenie ? 'text-amber-400' : 'text-neon-green',
    },
    'stopped-fail': {
      text: canSubmit ? 'Missed! Submit your score or try again.' : 'Missed! Try again.',
      color: 'text-red-400',
    },
  };

  const msg = countingDown
    ? { text: 'Get ready… the clock starts at 0', color: 'text-amber-400' }
    : messages[phase] || messages.idle;

  // Classic and Weenie keep their Start / Stop / Chain slot in one place: on
  // a phone a message can wrap to two lines, so it always reserves two.
  return (
    <div className={STREAK_MODES.includes(mode) ? 'min-h-[2.5rem] sm:min-h-0' : undefined}>
    <AnimatePresence mode="wait">
      <motion.p
        key={phase + (lastResult || '') + mode + (countingDown ? '-countdown' : '')}
        initial={{ opacity: 0, y: 5 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -5 }}
        className={`text-sm font-mono tracking-wide mt-4 ${msg.color}`}
      >
        {msg.text}
      </motion.p>
    </AnimatePresence>
    </div>
  );
}

export default function App() {
  const { startTimer, stopTimer, resetTimer, phase } = useTimerStore();
  const {
    mode, score, incrementScore, failAttempt, resetGame, setPersonalBest, setBestStreak,
    isNewBest, clearResult,
    feverRunActive, feverEnded, feverRunDifficulty, currentMultiplier, perfectStreak, feverHitStreak, lastHitElapsedMs,
    feverOverdriveActive,
    startFeverRun, feverPress, feverResetMultiplier, feverExpireOverdrive, endFeverRun, resetFever,
  } = useGameStore();
  const {
    submitScore,
    fetchAllLeaderboards,
    fetchUserScores,
    setActiveLeaderboardTab,
    flushPendingSubmit,
    hasPendingSubmit,
  } = useLeaderboardStore();
  const { user, profile, initialize } = useAuthStore();
  const { reset: resetTimerLoop } = useTimer();
  // Weenie Hut Jr's optional countdown (see WeenieOptions).
  const countdown = useStartCountdown();
  const { start: startCountdown, cancel: cancelCountdown } = countdown;
  const {
    playSuccess, playFail, playNewBest,
    playFeverHit, playFeverPerfect, playMultiplierChime, playFeverEnd, playBeatPulse,
    playOverdriveStart, playHeatShieldSave, playShieldBreak,
  } = useSound();

  const [activeTab, setActiveTab] = useState('leaderboard');
  const [showChallenge, setShowChallenge] = useState(false);
  const [rateLimitMsg, setRateLimitMsg] = useState('');
  const [tierSwell, setTierSwell] = useState({ n: 0, tier: 0 });
  // Fever's live hit timing ("GREAT · 12ms early"), shown under the clock
  // while a run is on. Cosmetic: set after judging, never read by it.
  const [feverHitFeedback, setFeverHitFeedback] = useState(null);
  const [feverShieldSaved, setFeverShieldSaved] = useState(null);
  const feverIntervalRef = useRef(null);
  const shieldSavedTimeoutRef = useRef(null);
  // The Fever "NEW BEST!" badge shows once per run (later PERFECTs get theirs).
  const feverBestCelebratedRef = useRef(false);

  const isClassic = mode === 'classic';
  const isFever = mode === 'fever';
  const isWeenie = mode === 'weenie';
  const isJourney = mode === 'journey';
  const isStreakMode = isClassic || isWeenie;
  const isMutatorMode = isClassic || isWeenie || isFever;
  const rulesOpen = useRulesPanelStore((s) => s.open);
  const weenieExtraEasy = useSettingsStore((s) => s.weenieExtraEasy);
  const feverDifficulty = useSettingsStore((s) => s.feverDifficulty);
  const mutatorSelected = useClassicMutatorsStore((s) => s.selectedByMode[mode] || s.selected);
  const mutatorRun = useClassicMutatorsStore((s) => s.runMutators);
  // Active / finished runs stay bound to the mutators they started on.
  const mutatorBestScope = isMutatorMode
    ? getMutatorComboKey(mutatorRun || mutatorSelected)
    : '';
  const mutatorsLocked = isFever
    ? feverRunActive || phase === 'running' || (phase === 'idle' && !feverEnded && Boolean(mutatorRun))
    : phase === 'running'
      || phase === 'stopped-success'
      || countdown.active
      || (phase === 'idle' && Boolean(mutatorRun));
  // Active / finished Fever runs stay bound to the difficulty they started on.
  const feverBestScope = isFever
    ? (feverRunActive || feverEnded ? feverRunDifficulty : feverDifficulty)
    : null;

  useEffect(() => {
    initialize();
  }, [initialize]);

  // Switching mode cancels a Weenie Hut Jr countdown (the cleanup runs on every
  // mode change and on unmount).
  useEffect(() => cancelCountdown, [mode, cancelCountdown]);

  // Accuracy stats describe the run / streak on screen: a new mode starts
  // a fresh log, and any mutator run snapshot & Fever feedback clear.
  useEffect(() => {
    useRunStatsStore.getState().clearAll();
    useClassicMutatorsStore.getState().clearRun();
    setTierSwell({ n: 0, tier: 0 });
    setFeverHitFeedback(null);
    setFeverShieldSaved(null);
    if (shieldSavedTimeoutRef.current) {
      clearTimeout(shieldSavedTimeoutRef.current);
      shieldSavedTimeoutRef.current = null;
    }
  }, [mode]);

  useEffect(() => () => {
    if (shieldSavedTimeoutRef.current) clearTimeout(shieldSavedTimeoutRef.current);
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) return;
    fetchAllLeaderboards();
  }, [fetchAllLeaderboards]);

  // Space / Enter press the on-screen primary action (Start / Stop / Chain /
  // HIT!, or Reset / Play Again once a run has ended); R presses Reset /
  // Play Again.
  useEffect(() => {
    window.addEventListener('keydown', handlePrimaryActionKey);
    window.addEventListener('keyup', handlePrimaryActionKeyUp);
    window.addEventListener('keydown', handleResetKey);
    return () => {
      window.removeEventListener('keydown', handlePrimaryActionKey);
      window.removeEventListener('keyup', handlePrimaryActionKeyUp);
      window.removeEventListener('keydown', handleResetKey);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const isEasyFever = mode === 'fever' && feverBestScope === 'easy';
    if (STREAK_MODES.includes(mode) && mutatorBestScope) {
      // Classic & Weenie mutator combos keep a separate local best per mode+combo
      // (for both guests and signed-in players) and never touch vanilla PB or saved streak.
      const comboBest = getModeMutatorBest(mode, mutatorBestScope);
      setPersonalBest(comboBest);
      setBestStreak(comboBest);
      if (useTimerStore.getState().phase === 'idle') {
        useGameStore.setState({ score: 0 });
      }
      return () => { cancelled = true; };
    }
    if (mode === 'fever' && mutatorBestScope) {
      // Fever mutator combos keep a separate local best per difficulty+combo
      // (for both guests and signed-in players) and never touch vanilla Fever / feverEasy bests.
      const comboBest = getModeMutatorBest(feverMutatorBestsMode(feverBestScope), mutatorBestScope);
      setPersonalBest(comboBest);
      setBestStreak(comboBest);
      return () => { cancelled = true; };
    }
    if (user && !isEasyFever) {
      fetchUserScores(user.id, mode).then(({ highScore }) => {
        if (!cancelled) setPersonalBest(highScore);
      });
    } else {
      // Offline, guest, or Easy Fever (kept locally even when signed in).
      const saved = getModeProgress(progressKeyFor(mode, feverBestScope));
      setPersonalBest(saved.best);
      setBestStreak(saved.bestStreak);
      if (STREAK_MODES.includes(mode) && useTimerStore.getState().phase === 'idle') {
        useGameStore.setState({ score: savedStreak(mode) });
      }
    }
    return () => { cancelled = true; };
  }, [user, mode, feverBestScope, mutatorBestScope, fetchUserScores, setPersonalBest, setBestStreak]);

  // Save finished Fever / Journey runs locally when there's no account.
  // Easy Fever and Fever mutator runs are always stored locally (never on the Normal leaderboard).
  const journeyEnded = useJourneyStore((s) => s.journeyEnded);
  useEffect(() => {
    if (!feverEnded) return;
    const runDifficulty = useGameStore.getState().feverRunDifficulty;
    const runMutators = useClassicMutatorsStore.getState().runMutators;
    const comboKey = getMutatorComboKey(runMutators);
    const finalScore = useGameStore.getState().score;
    if (comboKey) {
      recordModeMutatorBest(feverMutatorBestsMode(runDifficulty), comboKey, finalScore);
    } else if (runDifficulty === 'easy') {
      recordScore('feverEasy', finalScore);
    } else if (usesLocalProgress()) {
      recordScore('fever', finalScore);
    }
  }, [feverEnded]);
  useEffect(() => {
    if (!journeyEnded || !usesLocalProgress()) return;
    if (useJourneyStore.getState().daily) return; // daily bests are kept apart
    const saved = recordScore('journey', Math.round(useJourneyStore.getState().finalScore));
    // Journey has no App-level Reset, so show the new Best right away.
    if (useGameStore.getState().mode === 'journey') setPersonalBest(saved.best);
  }, [journeyEnded, setPersonalBest]);

  // Recover from tab-idle / suspension induced Supabase client freezes.
  //
  // The Supabase JS client can deadlock its internal auth lock after a
  // long tab-idle period, after which every query hangs forever. We:
  //   1. Periodically probe health with a short-timeout getSession call
  //      and rebuild the client if it hangs.
  //   2. Re-probe whenever the tab becomes visible again or is restored
  //      from the bfcache (pageshow).
  //   3. Refetch leaderboards + flush any queued score submission after
  //      a successful health check.
  useEffect(() => {
    // Offline mode: nothing to probe or recover.
    if (!supabaseConfigured) return undefined;

    let timerId = null;
    let cancelled = false;

    const recover = async (reason) => {
      if (cancelled) return;
      const { recreated } = await checkAndRecoverHealth(reason);
      if (cancelled) return;
      // Always refetch on focus/resume; only force-clear-and-refetch
      // if the client was actually rebuilt.
      fetchAllLeaderboards();
      if (recreated) {
        flushPendingSubmit().then((res) => {
          if (res?.flushed && res.isNewHigh) {
            setRateLimitMsg('Your pending score was submitted!');
            setTimeout(() => setRateLimitMsg(''), 4000);
          }
        });
      } else if (useLeaderboardStore.getState().hasPendingSubmit) {
        flushPendingSubmit();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        recover('visibilitychange');
      }
    };

    const handlePageShow = (e) => {
      // `persisted === true` means we were restored from bfcache — the
      // JS runtime was frozen the whole time we were away.
      if (e.persisted || document.visibilityState === 'visible') {
        recover('pageshow');
      }
    };

    const handleFocus = () => recover('focus');

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', handleFocus);

    // Periodic health probe — catches freezes even if the user never
    // switches tabs (e.g. they're just idle on the page).
    timerId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        recover('interval');
      }
    }, 60_000);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', handleFocus);
      if (timerId) clearInterval(timerId);
    };
  }, [fetchAllLeaderboards, flushPendingSubmit]);

  // One-shot flush of any queued submission left over from a previous
  // session that died before we could write to Supabase.
  const didFlushOnMountRef = useRef(false);
  useEffect(() => {
    if (!supabaseConfigured || didFlushOnMountRef.current) return;
    didFlushOnMountRef.current = true;
    if (hasPendingSubmit) {
      flushPendingSubmit();
    }
  }, [hasPendingSubmit, flushPendingSubmit]);

  useEffect(() => {
    if (!feverRunActive) {
      if (feverIntervalRef.current) {
        clearInterval(feverIntervalRef.current);
        feverIntervalRef.current = null;
      }
      return;
    }

    feverIntervalRef.current = setInterval(() => {
      const state = useGameStore.getState();
      const timerState = useTimerStore.getState();

      if (!state.feverRunActive || !timerState.running) return;

      const nowMs = Math.max(timerState.elapsedMs, getElapsedNow());
      const msSinceLastHit = nowMs - state.lastHitElapsedMs;

      if (msSinceLastHit >= FEVER_INACTIVITY_MS) {
        endFeverRun(nowMs);
        stopTimer(false, nowMs);
        playFeverEnd();
        return;
      }

      if (
        state.feverOverdriveActive
        && !isOverdriveActiveAt(state.feverOverdriveActive, state.feverOverdriveEndMs, nowMs)
      ) {
        feverExpireOverdrive();
      }

      // Display only: the judge decides decay at the next hit; this just
      // stops the HUD showing a multiplier / heat that hit will not keep.
      if (shouldDecay(msSinceLastHit) && (state.currentMultiplier > 1 || state.feverHeat > 0)) {
        feverResetMultiplier();
      }
    }, 250);

    return () => {
      if (feverIntervalRef.current) {
        clearInterval(feverIntervalRef.current);
        feverIntervalRef.current = null;
      }
    };
  }, [feverRunActive, endFeverRun, stopTimer, feverResetMultiplier, feverExpireOverdrive, playFeverEnd]);

  const fireConfetti = useCallback(() => {
    const colors = isFever
      ? ['#ff4400', '#ff0044', '#ff9500', '#ffcc00', '#ff2200']
      : isWeenie
        ? ['#fbbf24', '#f59e0b', '#f97316', '#fcd34d', '#fef08a']
        : ['#00f0ff', '#39ff14', '#f0ff00', '#ff00e5'];

    launchConfetti({
      particleCount: isFever ? 120 : isWeenie ? 150 : 80,
      spread: isFever ? 90 : isWeenie ? 100 : 70,
      origin: { y: 0.6 },
      colors,
    });

    if (isWeenie) {
      setTimeout(() => {
        launchConfetti({
          particleCount: 60,
          spread: 120,
          origin: { y: 0.4 },
          colors: ['#fbbf24', '#fde68a', '#f59e0b'],
        });
      }, 200);
    }

    if (isFever) {
      setTimeout(() => {
        launchConfetti({
          particleCount: 80,
          spread: 140,
          origin: { y: 0.5 },
          colors: ['#ff0044', '#ff4400', '#ffcc00'],
        });
      }, 150);
    }
  }, [isWeenie, isFever]);

  const handleStart = useCallback(() => {
    // The rules panel is modal: nothing starts until it's closed.
    if (isRulesPanelOpen()) return;
    if (isFever) {
      const difficulty = useSettingsStore.getState().feverDifficulty;
      feverBestCelebratedRef.current = false;
      setFeverHitFeedback(null);
      setFeverShieldSaved(null);
      if (shieldSavedTimeoutRef.current) {
        clearTimeout(shieldSavedTimeoutRef.current);
        shieldSavedTimeoutRef.current = null;
      }
      resetFever();
      useRunStatsStore.getState().clear('fever');
      useClassicMutatorsStore.getState().startRun('fever');
      resetTimerLoop();
      resetTimer();
      setTimeout(() => {
        startTimer();
        const currentMs = useTimerStore.getState().elapsedMs;
        startFeverRun(currentMs, difficulty);
      }, 50);
    } else if (isClassic) {
      clearResult();
      if (useGameStore.getState().runPreviousBest === null) {
        useGameStore.getState().snapshotRunPreviousBest();
      }
      useClassicMutatorsStore.getState().startRun('classic');
      startTimer();
    } else {
      clearResult();
      if (useGameStore.getState().runPreviousBest === null) {
        useGameStore.getState().snapshotRunPreviousBest();
      }
      useClassicMutatorsStore.getState().startRun('weenie');
      const gapMs = isWeenie ? useSettingsStore.getState().weenieStartGapMs : 0;
      // Presses during the countdown do nothing: there is no Stop button (or
      // primary action) until the clock is running.
      if (gapMs > 0) startCountdown(gapMs, startTimer);
      else startTimer();
    }
  }, [isClassic, isFever, isWeenie, startCountdown, clearResult, startTimer, resetFever, resetTimerLoop, resetTimer, startFeverRun]);

  const handleStop = useCallback(() => {
    if (!useTimerStore.getState().running) return;
    // Judge the exact moment of input, not the last painted frame, and
    // freeze the display on that same value.
    const judgedMs = getElapsedNow();
    const isStreak = STREAK_MODES.includes(mode);
    const mutatorsState = isStreak ? useClassicMutatorsStore.getState() : null;
    const activeRunMutators = mutatorsState?.runMutators;
    const mutated = isStreak && hasActiveMutators(activeRunMutators);
    const targetCs = isStreak && activeRunMutators?.marked && mutatorsState.targetCs !== null
      ? mutatorsState.targetCs
      : 0;
    const extraEasy = isExtraEasyRun(mode);
    const ranked = !extraEasy && !mutated;
    const success = isStopSuccess(judgedMs, mode, { extraEasy, targetCs });
    stopTimer(success, judgedMs);
    // Accuracy stats only: recorded after judging, never read by it.
    useRunStatsStore.getState().record(mode, pressEntry(judgedMs, { hit: success, targetCs }));

    if (success) {
      const prevScore = useGameStore.getState().score;
      if (mutated) {
        // Mutator runs track a separate local best per mode+combo and never touch
        // vanilla PB or saved streak. Extra easy keeps its no-Best behavior.
        incrementScore({ ranked: false });
        if (!extraEasy) {
          const afterScore = useGameStore.getState().score;
          const comboKey = getMutatorComboKey(activeRunMutators);
          const { best, isNewBest: newComboBest } = recordModeMutatorBest(mode, comboKey, afterScore);
          useGameStore.setState({
            personalBest: best,
            bestStreak: best,
            isNewBest: newComboBest,
          });
        }
        mutatorsState.advanceTargetAfterHit(targetCs);
      } else {
        incrementScore({ ranked });
        const after = useGameStore.getState();
        if (ranked && usesLocalProgress() && isStreak) {
          recordStreak(mode, after.score);
        }
        if (isStreak) {
          mutatorsState.advanceTargetAfterHit(0);
        }
      }
      const after = useGameStore.getState();
      playSuccess(after.score);
      // Stage FX and celebration badges: decided after judging and scoring,
      // never read by either. Classic only scores exact target stops, so its
      // hits are all 'perfect'; in Weenie a dead-on target stop is a PERFECT
      // among its forgiving 'good' hits.
      const perfect = mode === 'weenie' && getPressOffset(judgedMs, targetCs).kind === 'perfect';
      emitStageFx({ type: 'hit', channel: mode, tier: mode === 'classic' || perfect ? 'perfect' : 'good' });
      const flowStep = didFlowTierUp(prevScore, after.score);
      if (flowStep.tieredUp) {
        emitStageFx({ type: 'tierUp', channel: mode, tier: flowStep.nextTier });
        if (!prefersReducedMotion()) {
          setTierSwell((prev) => ({ n: prev.n + 1, tier: flowStep.nextTier }));
        }
      }
      const celebration = pickStreakCelebration({ streak: after.score, newBest: after.isNewBest, perfect });
      if (celebration) emitStageFx({ type: 'celebrate', channel: mode, ...celebration });
      // incrementScore() (or mutator combo best) has already updated isNewBest.
      // fireConfetti skips confetti when the OS asks for reduced motion; the
      // sound still plays.
      if (useGameStore.getState().isNewBest) {
        setTimeout(() => {
          fireConfetti();
          playNewBest();
        }, 200);
      }
    } else {
      failAttempt();
      if (isStreak) {
        mutatorsState.recordMissTarget(targetCs);
      }
      // A miss ends the streak (the score stays on screen until Reset).
      if (ranked && usesLocalProgress() && isStreak) {
        recordStreak(mode, 0);
      }
      emitStageFx({ type: 'miss', channel: mode });
      playFail();
    }
  }, [mode, stopTimer, incrementScore, failAttempt, playSuccess, playFail, playNewBest, fireConfetti]);

  const handleFeverHit = useCallback(() => {
    if (!feverRunActive) return;

    const prevFeverStreak = useGameStore.getState().feverHitStreak;
    const currentMs = getElapsedNow();
    const mutatorsState = useClassicMutatorsStore.getState();
    const activeRunMutators = mutatorsState.runMutators;
    const targetCs = activeRunMutators?.marked && mutatorsState.targetCs !== null
      ? mutatorsState.targetCs
      : 0;
    const result = feverPress(currentMs, { targetCs });

    // A second press in the same target window is ignored: no hit, no miss.
    if (result.outcome === 'ignored') return;
    useRunStatsStore.getState().record('fever', offsetEntry(result.offsetMs, result.outcome === 'hit'));

    // Heat Shield absorbed a mistimed press during Overdrive: keep running at 3×.
    if (result.outcome === 'shield-saved') {
      setFeverHitFeedback(null);
      setFeverShieldSaved((prev) => ({
        n: (prev?.n || 0) + 1,
        multiplier: result.multiplier,
        motion: !prefersReducedMotion(),
      }));
      if (shieldSavedTimeoutRef.current) clearTimeout(shieldSavedTimeoutRef.current);
      shieldSavedTimeoutRef.current = setTimeout(() => {
        setFeverShieldSaved(null);
        shieldSavedTimeoutRef.current = null;
      }, 1400);
      emitStageFx({ type: 'miss', channel: 'fever' });
      if (playHeatShieldSave) {
        playHeatShieldSave();
      } else if (playShieldBreak) {
        playShieldBreak();
      }
      return;
    }

    if (result.outcome === 'miss') {
      mutatorsState.recordMissTarget(targetCs);
      endFeverRun(currentMs);
      stopTimer(false, currentMs);
      playFeverEnd();
      return;
    }

    if (activeRunMutators?.marked) {
      mutatorsState.advanceTargetAfterHit(targetCs);
    }

    if (shieldSavedTimeoutRef.current) {
      clearTimeout(shieldSavedTimeoutRef.current);
      shieldSavedTimeoutRef.current = null;
    }
    setFeverShieldSaved(null);

    const { isPerfect, multiplier: newMultiplier, oldMultiplier, overdriveStarted } = result;
    const nextFeverStreak = useGameStore.getState().feverHitStreak;
    const withMotion = !prefersReducedMotion();
    setFeverHitFeedback((prev) => ({
      n: (prev?.n || 0) + 1,
      tier: result.tier,
      offsetMs: result.offsetMs,
      perfectStreak: result.perfectStreak,
      motion: withMotion,
    }));

    emitStageFx({
      type: 'hit',
      channel: 'fever',
      tier: isPerfect ? 'perfect' : 'great',
      perfectStreak: result.perfectStreak,
    });

    const flowStep = didFlowTierUp(prevFeverStreak, nextFeverStreak);
    if (flowStep.tieredUp) {
      emitStageFx({ type: 'tierUp', channel: 'fever', tier: flowStep.nextTier });
      if (!prefersReducedMotion()) {
        setTierSwell((prev) => ({ n: prev.n + 1, tier: flowStep.nextTier }));
      }
    }

    if (isPerfect) {
      playFeverPerfect(result.perfectStreak, nextFeverStreak);
    } else {
      playFeverHit(nextFeverStreak);
    }

    if (overdriveStarted) {
      if (playOverdriveStart) {
        setTimeout(() => playOverdriveStart(), 120);
      } else if (playMultiplierChime) {
        setTimeout(() => playMultiplierChime(newMultiplier), 120);
      }
    } else if (newMultiplier > oldMultiplier && newMultiplier !== oldMultiplier) {
      const wholeOld = Math.floor(oldMultiplier);
      const wholeNew = Math.floor(newMultiplier);
      if (wholeNew > wholeOld || newMultiplier >= 5) {
        setTimeout(() => playMultiplierChime(newMultiplier), 150);
      }
    }

    if (isPerfect) {
      const state = useGameStore.getState();
      // personalBest is a final (efficiency-weighted) score, so compare it
      // with what this run would score if it ended now, never the raw total.
      const beatsBest = feverRunBeatsBest({
        feverTotal: state.feverTotal,
        totalHits: state.totalHits,
        durationMs: currentMs - state.feverStartMs,
        personalBest: state.personalBest,
      });
      if (beatsBest) {
        fireConfetti();
      }
      // Badge (and, for a new best, a gold ring burst on the stage).
      if (beatsBest && !feverBestCelebratedRef.current) {
        feverBestCelebratedRef.current = true;
        emitStageFx({ type: 'celebrate', channel: 'fever', kind: 'newBest', value: state.feverTotal });
      } else {
        emitStageFx({ type: 'celebrate', channel: 'fever', kind: 'perfect', value: result.perfectStreak });
      }
    }
  }, [
    feverRunActive, feverPress, endFeverRun, stopTimer,
    playFeverHit, playFeverPerfect, playMultiplierChime, playFeverEnd,
    playOverdriveStart, playHeatShieldSave, playShieldBreak, fireConfetti,
  ]);

  const handleChain = useCallback(() => {
    clearResult();
    resetTimerLoop();
    resetTimer();
    setTimeout(() => startTimer(), 50);
  }, [clearResult, resetTimerLoop, resetTimer, startTimer]);

  const handleSubmit = useCallback(() => {
    if (!user || score === 0) return;
    if (isExtraEasyRun(mode)) return; // unranked: Controls hides Submit too
    if (isMutatorRun(mode)) return; // unranked: Controls hides Submit too
    // Easy Fever runs are local only: Controls hides Submit too.
    if (mode === 'fever' && useGameStore.getState().feverRunDifficulty === 'easy') return;
    // Daily Challenge runs are local only: the end screen hides Submit too.
    if (mode === 'journey' && useJourneyStore.getState().daily) return;

    const { lastSubmitTime } = useLeaderboardStore.getState();
    if (lastSubmitTime && Date.now() - lastSubmitTime < 5000) {
      setRateLimitMsg('Wait 5s between submissions');
      setTimeout(() => setRateLimitMsg(''), 3000);
      return;
    }

    setShowChallenge(true);
  }, [user, score, mode]);

  const handleChallengeSuccess = useCallback(async () => {
    setShowChallenge(false);

    let bestStreak;
    if (mode === 'journey') {
      const jState = useJourneyStore.getState();
      bestStreak = jState.bossesDefeated;
    }

    const result = await submitScore(user.id, mode, score, bestStreak);

    if (result?.rateLimited) {
      setRateLimitMsg('Wait 5s between submissions');
      setTimeout(() => setRateLimitMsg(''), 3000);
      return;
    }

    if (result?.failed) {
      // The Supabase client was wedged. The score is queued to
      // localStorage and will auto-retry on focus / reconnect — no
      // need to make the user refresh.
      setRateLimitMsg(
        result?.queued
          ? 'Connection issue — score saved and will submit automatically.'
          : 'Submission failed. Please try again.',
      );
      setTimeout(() => setRateLimitMsg(''), 5000);
      // Kick off an immediate recovery attempt in the background.
      checkAndRecoverHealth('submit-failed').then(() => {
        useLeaderboardStore.getState().flushPendingSubmit();
      });
      return;
    }

    setActiveLeaderboardTab(mode);

    if (user) {
      const { highScore } = await fetchUserScores(user.id, mode);
      setPersonalBest(highScore);
    }

    const isNew = result?.isNewHigh ?? result;
    if (isNew) {
      fireConfetti();
      playNewBest();
    }
  }, [user, score, mode, submitScore, fetchUserScores, fireConfetti, playNewBest, setPersonalBest, setActiveLeaderboardTab]);

  const handleChallengeCancel = useCallback(() => {
    setShowChallenge(false);
  }, []);

  const handleReset = useCallback(() => {
    cancelCountdown();
    setTierSwell({ n: 0, tier: 0 });
    const chosenFeverDiff = useSettingsStore.getState().feverDifficulty;
    const isStreak = STREAK_MODES.includes(mode);
    const isMutMode = MUTATOR_MODES.includes(mode);
    const wasMutated = isMutMode && hasActiveMutators(useClassicMutatorsStore.getState().runMutators);
    if (isMutMode) {
      useClassicMutatorsStore.getState().clearRun();
    }
    if (isFever) {
      resetFever();
      setFeverHitFeedback(null);
      setFeverShieldSaved(null);
      if (shieldSavedTimeoutRef.current) {
        clearTimeout(shieldSavedTimeoutRef.current);
        shieldSavedTimeoutRef.current = null;
      }
    }
    resetTimerLoop();
    resetTimer();
    resetGame();
    useRunStatsStore.getState().clear(mode);
    if (isStreak) {
      const nextComboKey = getMutatorComboKey(useClassicMutatorsStore.getState().getSelected(mode));
      if (nextComboKey) {
        const best = getModeMutatorBest(mode, nextComboKey);
        setPersonalBest(best);
        setBestStreak(best);
      } else if (usesLocalProgress()) {
        if (!wasMutated && !isExtraEasyRun(mode)) recordStreak(mode, 0);
        const saved = getModeProgress(mode);
        setPersonalBest(saved.best);
        setBestStreak(saved.bestStreak);
        if (wasMutated || isExtraEasyRun(mode)) {
          useGameStore.setState({ score: savedStreak(mode) });
        }
      }
    } else if (isFever) {
      const nextComboKey = getMutatorComboKey(useClassicMutatorsStore.getState().getSelected('fever'));
      if (nextComboKey) {
        const best = getModeMutatorBest(feverMutatorBestsMode(chosenFeverDiff), nextComboKey);
        setPersonalBest(best);
        setBestStreak(best);
      } else if (chosenFeverDiff === 'easy') {
        // Easy Fever best is always local (even when signed in).
        setPersonalBest(getModeProgress('feverEasy').best);
      } else if (usesLocalProgress()) {
        // The finished run was saved when it ended; show it as the new Best.
        setPersonalBest(getModeProgress(mode).best);
      }
    } else if (usesLocalProgress()) {
      setPersonalBest(getModeProgress(mode).best);
    }
  }, [isFever, mode, cancelCountdown, resetFever, resetTimerLoop, resetTimer, resetGame, setPersonalBest, setBestStreak]);

  // One-press post-miss retry in Casual / Classic: clears the finished attempt
  // and immediately starts a fresh run (respecting Casual's optional countdown).
  const handleRetry = useCallback(() => {
    if (isRulesPanelOpen()) return;
    handleReset();
    handleStart();
  }, [handleReset, handleStart]);

  // Only offered while idle. Ranked and Extra easy streaks never mix: the
  // shown streak restarts from the saved one (ranked) or from 0.
  const handleExtraEasyChange = useCallback((on) => {
    useSettingsStore.getState().setWeenieExtraEasy(on);
    resetGame();
    useRunStatsStore.getState().clear('weenie');
    if (usesLocalProgress()) useGameStore.setState({ score: savedStreak('weenie') });
  }, [resetGame]);

  // Toggle a Classic / Weenie / Fever mutator between runs (idle or after a run ends).
  // When idle, swaps immediately between vanilla PB/streak and the chosen
  // mutator combo's local best without touching vanilla progress.
  const handleMutatorToggle = useCallback((key) => {
    if (!MUTATOR_MODES.includes(mode)) return;
    const currentPhase = useTimerStore.getState().phase;
    if (mode === 'fever') {
      const gState = useGameStore.getState();
      if (gState.feverRunActive || currentPhase === 'running') return;
      if (currentPhase === 'idle' && !gState.feverEnded && useClassicMutatorsStore.getState().runMutators) return;
      const next = useClassicMutatorsStore.getState().toggleMutator(key, 'fever');
      if (currentPhase === 'idle' && !gState.feverEnded) {
        const diff = useSettingsStore.getState().feverDifficulty;
        const comboKey = getMutatorComboKey(next);
        if (comboKey) {
          const best = getModeMutatorBest(feverMutatorBestsMode(diff), comboKey);
          setPersonalBest(best);
          setBestStreak(best);
        } else if (diff === 'easy' || usesLocalProgress()) {
          const saved = getModeProgress(progressKeyFor('fever', diff));
          setPersonalBest(saved.best);
          setBestStreak(saved.bestStreak);
        }
      }
      return;
    }
    if (currentPhase === 'running' || currentPhase === 'stopped-success' || countdown.active) return;
    if (currentPhase === 'idle' && useClassicMutatorsStore.getState().runMutators) return;
    const next = useClassicMutatorsStore.getState().toggleMutator(key, mode);
    if (currentPhase === 'idle') {
      resetGame();
      useRunStatsStore.getState().clear(mode);
      const comboKey = getMutatorComboKey(next);
      if (comboKey) {
        const best = getModeMutatorBest(mode, comboKey);
        setPersonalBest(best);
        setBestStreak(best);
      } else if (usesLocalProgress()) {
        const saved = getModeProgress(mode);
        setPersonalBest(saved.best);
        setBestStreak(saved.bestStreak);
        useGameStore.setState({ score: savedStreak(mode) });
      }
    }
  }, [mode, countdown.active, resetGame, setPersonalBest, setBestStreak]);

  const feverBgIntensity = feverRunActive ? Math.min((currentMultiplier - 1) / 4, 1) : 0;
  const showScreenPulse = feverRunActive && currentMultiplier >= 3;

  // Classic / Weenie stage: live from Start (or Weenie's countdown) until
  // Reset; idle shows the calm static backdrop. The beat follows the clock
  // only while it runs, breathes softly during the countdown, and rests
  // while the clock is stopped.
  const streakStageActive = phase !== 'idle' || countdown.active;
  const streakStageBeat = phase === 'running' ? 'clock' : countdown.active ? 'ambient' : 'off';
  const activeFlowStreak = isFever
    ? (feverRunActive ? feverHitStreak : 0)
    : STREAK_MODES.includes(mode)
      ? (phase === 'stopped-fail' ? 0 : score)
      : 0;
  const activeFlowTier = getFlowTier(activeFlowStreak);

  // Subtle rhythmic :00 audio pulse while Classic / Weenie / Fever clock is ticking.
  useBeatPulse({
    running: !isJourney && phase === 'running' && (!isFever || feverRunActive),
    paused: false,
    streak: activeFlowStreak,
    flowTier: activeFlowTier,
    playBeatPulse,
  });

  // Adaptive background music, following the run in every mode.
  useMusic();

  return (
    // reducedMotion="user": with the OS "reduce motion" setting on, framer
    // drops transform animations (clock shake, pulses, slides) and keeps
    // opacity/colour changes, so results are still clearly signalled.
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-dark-900 text-white overflow-x-hidden">
      <div className="fixed inset-0 pointer-events-none">
        {isFever && feverRunActive ? (
          <>
            <div
              className="absolute top-1/4 left-1/4 w-96 h-96 rounded-full blur-3xl transition-all duration-500"
              style={{
                background: feverOverdriveActive
                  ? 'rgba(251, 191, 36, 0.11)'
                  : `rgba(255, ${Math.floor(68 - feverBgIntensity * 68)}, 0, ${0.02 + feverBgIntensity * 0.06})`,
              }}
            />
            <div
              className="absolute bottom-1/4 right-1/4 w-96 h-96 rounded-full blur-3xl transition-all duration-500"
              style={{
                background: feverOverdriveActive
                  ? 'rgba(245, 158, 11, 0.09)'
                  : `rgba(255, 0, ${Math.floor(68 + feverBgIntensity * 32)}, ${0.02 + feverBgIntensity * 0.04})`,
              }}
            />
            {showScreenPulse && (
              <div
                className="absolute inset-0 animate-screen-pulse"
                style={{
                  background: feverOverdriveActive
                    ? 'radial-gradient(ellipse at center, rgba(251, 191, 36, 0.09) 0%, transparent 70%)'
                    : `radial-gradient(ellipse at center, rgba(255, 34, 0, ${0.03 + feverBgIntensity * 0.05}) 0%, transparent 70%)`,
                }}
              />
            )}
          </>
        ) : (
          <>
            <div className={`absolute top-1/4 left-1/4 w-96 h-96 rounded-full blur-3xl transition-colors duration-1000 ${
              isJourney ? 'bg-purple-500/[0.03]' : isWeenie ? 'bg-amber-400/[0.03]' : isFever ? 'bg-red-500/[0.02]' : 'bg-neon-cyan/[0.02]'
            }`} />
            <div className={`absolute bottom-1/4 right-1/4 w-96 h-96 rounded-full blur-3xl transition-colors duration-1000 ${
              isJourney ? 'bg-violet-600/[0.03]' : isWeenie ? 'bg-orange-500/[0.03]' : isFever ? 'bg-orange-600/[0.02]' : 'bg-neon-pink/[0.02]'
            }`} />
          </>
        )}
      </div>

      <div className="relative z-10 max-w-6xl mx-auto px-4 py-6 sm:py-10">
        <motion.header
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-6 sm:mb-8"
        >
          <div className="flex items-center gap-3">
            <TimerIcon size={24} className={isJourney ? 'text-purple-400' : isFever ? 'text-red-400' : isWeenie ? 'text-amber-400' : 'text-neon-cyan'} />
            <h1 className="text-xl sm:text-2xl font-display uppercase tracking-[0.2em] text-white">
              Stop the Clock
            </h1>
          </div>
          {/* Wraps rather than overflowing on a 360px phone with a long signed-in name. */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <MuteToggle />
            <MusicToggle />
            <UserHeader />
          </div>
        </motion.header>

        <ModeSwitcher resetTimerLoop={resetTimerLoop} />

        {isJourney ? (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col items-center">
              <JourneyMode onSubmit={handleSubmit} resetTimerLoop={resetTimerLoop} />
              {supabaseConfigured && (
                <div className="w-full mt-6">
                  <Leaderboard />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className={
            supabaseConfigured
              ? 'grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6 lg:gap-8'
              : 'w-full max-w-[800px] mx-auto'
          }>
            <div className="flex flex-col items-center">
              <motion.div
                data-flow-tier={activeFlowTier}
                data-overdrive={isFever && feverRunActive && feverOverdriveActive ? 'true' : 'false'}
                className={`relative w-full border rounded-3xl p-6 sm:p-10 backdrop-blur-sm transition-all duration-500 ${
                  isFever
                    ? `${
                      feverRunActive
                        ? feverOverdriveActive
                          ? 'bg-amber-950/25 border-amber-400/50'
                          : 'bg-red-950/20 border-red-500/20'
                        : 'bg-red-950/10 border-red-500/10'
                    } ${rulesOpen ? 'overflow-visible' : 'overflow-hidden'}`
                    : isWeenie
                      ? 'bg-amber-900/10 border-amber-400/10'
                      : 'bg-dark-800/30 border-gray-800/50'
                }`}
                style={(() => {
                  // A slow box-shadow breath (feverVisuals.js); never a transform,
                  // so the card itself never moves.
                  const glow = isFever && getFeverCardGlowAnimation({
                    active: feverRunActive,
                    multiplier: currentMultiplier,
                    overdriveActive: feverOverdriveActive,
                    reducedMotion: prefersReducedMotion(),
                  });
                  return glow ? { animation: glow } : {};
                })()}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.5 }}
              >
                {isFever && feverShieldSaved && feverShieldSaved.motion && (
                  <div
                    key={feverShieldSaved.n}
                    aria-hidden="true"
                    data-testid="fever-shield-flash"
                    className="pointer-events-none absolute inset-0 rounded-3xl z-20"
                    style={{
                      background: 'radial-gradient(ellipse at center, rgba(251, 191, 36, 0.28) 0%, rgba(56, 189, 248, 0.14) 55%, transparent 80%)',
                      animation: 'journey-flash 0.7s ease-out forwards',
                    }}
                  />
                )}
                {tierSwell.n > 0 && (
                  <div
                    key={tierSwell.n}
                    aria-hidden="true"
                    data-testid="tier-swell-glow"
                    data-tier={tierSwell.tier}
                    className={`pointer-events-none absolute inset-0 rounded-3xl z-0 card-tier-swell-${tierSwell.n % 2}`}
                    style={{ '--flow-glow': getFlowGlowColor(mode, tierSwell.tier, 0.36) }}
                  />
                )}
                {isFever && (
                  <JourneyStageCanvas
                    theme="fever"
                    channel="fever"
                    multiplier={currentMultiplier}
                    tempoLevel={0}
                    active={feverRunActive}
                    frozen={false}
                    perfectStreak={perfectStreak}
                    streak={activeFlowStreak}
                  />
                )}
                {STREAK_MODES.includes(mode) && (
                  <JourneyStageCanvas
                    key={`stage-${mode}`}
                    theme={mode}
                    channel={mode}
                    multiplier={streakToStageMultiplier(score)}
                    active={streakStageActive}
                    beat={streakStageBeat}
                    streak={activeFlowStreak}
                  />
                )}
                <CelebrationBadge key={`badge-${mode}`} channel={mode} />

                {isFever && <FeverRulesPanel />}
                {STREAK_MODES.includes(mode) && <ClassicRulesPanel key={mode} mode={mode} />}

                <FeverParticles
                  multiplier={currentMultiplier}
                  active={feverRunActive}
                />

                <div className="relative z-10">
                  {/* The Classic / Weenie stage centres its halo on this. */}
                  <div data-stage-anchor>
                    <Timer />
                  </div>
                  <GameMessage countingDown={countdown.active} />
                  <ModeInlineHint
                    mode={mode}
                    phase={phase}
                    countingDown={countdown.active}
                    feverRunActive={feverRunActive}
                    feverEnded={feverEnded}
                    extraEasy={weenieExtraEasy}
                    feverDifficulty={feverDifficulty}
                  />
                  {isFever ? (
                    feverRunActive && feverShieldSaved ? (
                      <div className="h-7 mt-1 flex items-center justify-center">
                        <span
                          role="status"
                          data-testid="fever-shield-saved"
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-amber-300/60 bg-amber-400/15 text-amber-200 font-display text-xs uppercase tracking-wider shadow-[0_0_12px_rgba(251,191,36,0.35)]"
                        >
                          <Shield size={12} aria-hidden="true" />
                          <span>SHIELD SAVED! → {feverShieldSaved.multiplier.toFixed(1)}×</span>
                        </span>
                      </div>
                    ) : (
                      <HitTierLabel feedback={feverRunActive ? feverHitFeedback : null} />
                    )
                  ) : (
                    <>
                      <PressOffsetReadout />
                      <StreakBestDelta phase={phase} mode={mode} score={score} extraEasy={weenieExtraEasy} />
                    </>
                  )}

                  <AnimatePresence>
                    {rateLimitMsg && (
                      <motion.p
                        initial={{ opacity: 0, y: -5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className="text-xs text-red-400 font-mono text-center mt-2 bg-red-400/5 border border-red-400/10 rounded-lg py-2 px-3"
                      >
                        {rateLimitMsg}
                      </motion.p>
                    )}
                  </AnimatePresence>

                  <Controls
                    onStart={handleStart}
                    onStop={handleStop}
                    onChain={handleChain}
                    onRetry={handleRetry}
                    onSubmit={handleSubmit}
                    onReset={handleReset}
                    onFeverHit={handleFeverHit}
                    countdownMs={countdown.remainingMs}
                  />
                  {isMutatorMode && (
                    <ClassicMutators
                      mode={mode}
                      locked={mutatorsLocked}
                      onToggle={handleMutatorToggle}
                    />
                  )}
                  <StreakSummary phase={phase} mode={mode} score={score} extraEasy={weenieExtraEasy} />
                  {isWeenie && phase === 'idle' && !countdown.active && (
                    <WeenieOptions onExtraEasyChange={handleExtraEasyChange} />
                  )}
                  {isFever && phase === 'idle' && !feverRunActive && !feverEnded && (
                    <FeverDifficultySelect />
                  )}
                  {feverEnded ? <FeverEndScreen /> : <ScoreDisplay />}
                </div>
              </motion.div>

              {supabaseConfigured && (
                <div className="w-full mt-6 lg:hidden">
                  <Leaderboard iconsOnly />
                </div>
              )}
            </div>

            {supabaseConfigured && (
              <div className="hidden lg:flex flex-col gap-6">
                <Leaderboard iconsOnly />
              </div>
            )}
          </div>
        )}

        <motion.footer
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
          className="text-center mt-12 text-xs text-gray-700 font-mono"
        >
          <div>
            Stop the Clock &mdash; {
              mode === 'journey'
                ? 'Journey Mode — survive, defeat mini-bosses, complete objectives'
                : mode === 'fever'
                  ? 'Fever Mode — nonstop timer + multiplier madness'
                  : mode === 'weenie'
                    ? `Stop near :00 (±${csToSeconds(getStopToleranceCs('weenie', { extraEasy: weenieExtraEasy }))}s)`
                    : 'Stop exactly on :00'
            } to score
          </div>
          <a
            href="https://github.com/cwsanchez/stop-the-clock"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 mt-2 text-purple-500/30 hover:text-purple-400/70 transition-colors"
          >
            <Github size={11} />
            <span>View source</span>
          </a>
        </motion.footer>
      </div>

      <AuthModal />
      <ChallengeModal
        isOpen={showChallenge}
        onSuccess={handleChallengeSuccess}
        onCancel={handleChallengeCancel}
      />
    </div>
    </MotionConfig>
  );
}
