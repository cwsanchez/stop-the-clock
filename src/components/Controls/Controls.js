import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Play, Square, RotateCcw, Trophy, Zap } from 'lucide-react';
import useTimerStore from '../../stores/useTimerStore';
import useGameStore from '../../stores/useGameStore';
import useAuthStore from '../../stores/useAuthStore';
import useSettingsStore from '../../stores/useSettingsStore';
import useClassicMutatorsStore from '../../stores/useClassicMutatorsStore';
import { UNRANKED_NOTE } from '../WeenieOptions/WeenieOptions';
import { FEVER_EASY_NOTE } from '../FeverDifficultySelect/FeverDifficultySelect';
import { MUTATORS_UNRANKED_NOTE } from '../ClassicMutators/ClassicMutators';
import { hasActiveMutators } from '../../game/classicMutators';
import { countdownSeconds } from '../../game/countdown';
import { pressHandlers } from '../../utils/pressHandlers';
import { prefersReducedMotion } from '../../utils/motion';
import { supabaseConfigured } from '../../lib/supabaseClient';

// Weenie Hut Jr's Stop and Chain share one spot on screen, so a quick
// second press (a double click, or Space twice) would land on the button
// that just replaced the one pressed. Each ignores presses for this long
// after it appears. Stop's first :00 is a second away, and a Chain within
// a quarter second of a hit is almost always that same press repeated.
export const SLOT_ARM_DELAY_MS = 250;

// After a miss (Classic / Weenie) or a Fever run's end, Reset / Play Again
// becomes the Space / Enter primary action (and R presses it too). It waits
// this long before accepting presses, so a second tap of the press that
// ended the run doesn't wipe the result before the player has seen it. (A
// held key never repeats into it: see handlePrimaryActionKey.)
export const RETRY_ARM_DELAY_MS = 400;

// `armDelayMs`: ignore presses (pointer, click or Space / Enter) for this
// long after the button mounts.
// `resetAction`: the button R presses (Reset / Play Again).
function ActionButton({ onClick, icon: Icon, label, variant = 'default', disabled = false, size = 'normal', onPress, primary = false, resetAction = false, armDelayMs = 0, className = '', testId }) {
  const armedRef = useRef(armDelayMs === 0);
  const [rippleCount, setRippleCount] = useState(0);
  useEffect(() => {
    if (!armDelayMs) return undefined;
    armedRef.current = false;
    const timer = setTimeout(() => { armedRef.current = true; }, armDelayMs);
    return () => clearTimeout(timer);
  }, [armDelayMs]);

  const guard = (fn) => fn && ((e) => {
    if (!armedRef.current || disabled) return;
    if (!prefersReducedMotion()) setRippleCount((c) => c + 1);
    fn(e);
  });

  const variants = {
    start: 'bg-neon-cyan/10 border-neon-cyan/50 text-neon-cyan hover:bg-neon-cyan/20 hover:shadow-neon-cyan',
    'start-weenie': 'bg-amber-400/10 border-amber-400/50 text-amber-400 hover:bg-amber-400/20',
    'start-fever': 'bg-red-500/10 border-red-500/50 text-red-400 hover:bg-red-500/20 hover:shadow-neon-red',
    stop: 'bg-neon-pink/10 border-neon-pink/50 text-neon-pink hover:bg-neon-pink/20 hover:shadow-neon-pink',
    'fever-hit': 'bg-red-500/20 border-red-500/60 text-red-300 hover:bg-red-500/30 hover:shadow-neon-fire',
    chain: 'bg-neon-green/10 border-neon-green/50 text-neon-green hover:bg-neon-green/20 hover:shadow-neon-green',
    'chain-weenie': 'bg-amber-400/10 border-amber-400/50 text-amber-400 hover:bg-amber-400/20',
    submit: 'bg-neon-yellow/10 border-neon-yellow/50 text-neon-yellow hover:bg-neon-yellow/20',
    reset: 'bg-gray-500/10 border-gray-500/50 text-gray-400 hover:bg-gray-500/20',
    default: 'bg-dark-600 border-gray-600 text-gray-300 hover:bg-dark-500',
  };

  const sizeClass = size === 'large'
    ? 'px-8 py-4 text-base rounded-2xl'
    : 'px-5 py-3 text-sm rounded-xl';

  return (
    <motion.button
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.95 }}
      {...(onPress ? pressHandlers(guard(onPress)) : { onClick: guard(onClick) })}
      data-primary-action={primary ? '' : undefined}
      data-reset-action={resetAction ? '' : undefined}
      data-testid={testId}
      data-ripple-count={rippleCount}
      disabled={disabled}
      className={`relative overflow-hidden flex items-center gap-2 ${sizeClass} border font-mono uppercase tracking-wider transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current focus-visible:ring-offset-2 focus-visible:ring-offset-dark-900 disabled:opacity-30 disabled:cursor-not-allowed ${variants[variant]} ${className}`}
    >
      {rippleCount > 0 && (
        <span
          key={rippleCount}
          aria-hidden="true"
          data-testid="btn-ripple"
          className="btn-ripple-wave"
        />
      )}
      <Icon size={size === 'large' ? 22 : 18} className="relative z-10" />
      <span className="relative z-10">{label}</span>
    </motion.button>
  );
}

// Every button in Weenie Hut Jr / Classic's main slot has this size, so Start,
// the countdown, Stop, Chain, and Try Again all cover the same rectangle.
const SLOT_SIZE = 'w-44 h-[46px] justify-center whitespace-nowrap';

// Weenie Hut Jr's countdown: the number of seconds left, in the
// Start button's place. Deliberately not a button and not the primary
// action, so presses and Space / Enter during the countdown do nothing. The pop
// is a scale animation, which MotionConfig drops for reduced motion.
function CountdownDisplay({ remainingMs }) {
  const secs = countdownSeconds(remainingMs);
  return (
    <div
      role="timer"
      aria-live="assertive"
      aria-label={`Starting in ${secs}`}
      data-testid="start-countdown"
      className={`${SLOT_SIZE} flex items-center justify-center rounded-xl border border-amber-400/50 bg-amber-400/10 text-amber-300 font-display text-2xl tabular-nums`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={secs}
          initial={{ scale: 1.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          {secs}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

export default function Controls({ onStop, onStart, onChain, onRetry, onSubmit, onReset, onFeverHit, countdownMs = null }) {
  const { phase } = useTimerStore();
  const { score, mode, feverRunActive, feverEnded, feverRunDifficulty } = useGameStore();
  const { user } = useAuthStore();
  const extraEasy = useSettingsStore((s) => s.weenieExtraEasy);
  const feverDifficulty = useSettingsStore((s) => s.feverDifficulty);
  const isWeenie = mode === 'weenie';
  const isFever = mode === 'fever';
  const isStreakMode = mode === 'classic' || isWeenie;
  const activeMutators = useClassicMutatorsStore((s) => s.runMutators || s.selectedByMode[mode] || s.selected);
  const isMutated = isStreakMode && hasActiveMutators(activeMutators);
  // Extra easy Weenie runs and Classic / Weenie mutator runs are unranked: no Submit, and say why.
  const unranked = (isWeenie && extraEasy) || isMutated;
  const canSubmit = Boolean(user) && score > 0 && !unranked;
  const stopped = phase === 'stopped-success' || phase === 'stopped-fail';
  const unrankedNote = isWeenie && extraEasy && !isMutated && stopped && (
    <p data-testid="unranked-note" className="w-full text-center text-xs text-amber-400/70 font-mono">
      {UNRANKED_NOTE}
    </p>
  );
  const mutatorUnrankedNote = isMutated && stopped && (
    <p
      data-testid="mutator-unranked-note"
      className={`w-full text-center text-xs font-mono ${isWeenie ? 'text-amber-400/70' : 'text-neon-cyan/70'}`}
    >
      {MUTATORS_UNRANKED_NOTE}
    </p>
  );

  if (isFever) {
    const isFeverEasyRun = feverRunDifficulty === 'easy';
    const isEasySelected = feverEnded ? isFeverEasyRun : feverDifficulty === 'easy';
    const isFeverMutated = hasActiveMutators(activeMutators);
    const isFeverUnranked = isFeverEasyRun || isFeverMutated;
    const isFeverRunning = feverRunActive && phase === 'running';
    const isFeverIdleStart = phase === 'idle' && !feverRunActive && !feverEnded;
    // Harden Fever controls: any non-running state that isn't a clean idle start
    // always renders Play Again so Fever can never be stuck without a button.
    const showPlayAgain = !isFeverRunning && !isFeverIdleStart;

    return (
      <motion.div
        className="flex flex-col items-center gap-3 mt-8"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
      >
        {/*
          Fixed-height container: START FEVER, HIT!, and PLAY AGAIN are all absolutely
          centered here so they never shift position or change the container size.
        */}
        <div className="relative h-[64px] w-full">
          {isFeverIdleStart && (
            <div className="absolute inset-0 flex items-center justify-center">
              <ActionButton
                onClick={onStart}
                icon={Play}
                label="Start Fever"
                variant="start-fever"
                size="large"
                primary
              />
            </div>
          )}
          {isFeverRunning && (
            <div className="absolute inset-0 flex items-center justify-center">
              <ActionButton
                onPress={onFeverHit}
                icon={Zap}
                label="HIT!"
                variant="fever-hit"
                size="large"
                primary
              />
            </div>
          )}
          {showPlayAgain && (
            <div className="absolute inset-0 flex items-center justify-center">
              <ActionButton
                onClick={onReset}
                icon={RotateCcw}
                label="Play Again"
                variant="start-fever"
                size="large"
                armDelayMs={RETRY_ARM_DELAY_MS}
                testId="fever-play-again"
                primary
                resetAction
              />
            </div>
          )}
        </div>

        {feverEnded && user && score > 0 && !isFeverUnranked && (
          <ActionButton onClick={onSubmit} icon={Trophy} label="Submit Score" variant="submit" />
        )}

        {feverEnded && isFeverEasyRun && (
          <p data-testid="fever-easy-note" className="w-full text-center text-xs text-green-300/80 font-mono">
            {FEVER_EASY_NOTE}
          </p>
        )}

        {feverEnded && isFeverMutated && (
          <p data-testid="mutator-unranked-note" className="w-full text-center text-xs text-red-300/80 font-mono">
            {MUTATORS_UNRANKED_NOTE}
          </p>
        )}

        {supabaseConfigured && !user && !feverRunActive && !isEasySelected && !isFeverMutated && (
          <p className="w-full text-center text-xs text-gray-600 font-mono mt-2">
            Sign in to save scores & compete on the leaderboard
          </p>
        )}
      </motion.div>
    );
  }

  const signInHint = supabaseConfigured && !user && phase !== 'running' && !feverRunActive && !unranked && (
    <p className="w-full text-center text-xs text-gray-600 font-mono mt-2">
      Sign in to save scores & compete on the leaderboard
    </p>
  );
  const submitButton = canSubmit && (
    <ActionButton onClick={onSubmit} icon={Trophy} label="Submit" variant="submit" />
  );
  // After a miss, Try Again sits in the main slot as the Space / Enter primary
  // action (one-press retry into a fresh attempt, after RETRY_ARM_DELAY_MS).
  // Reset stays below as a secondary action (and R shortcut) to return to idle.
  const failed = phase === 'stopped-fail';
  const resetButton = (
    <ActionButton
      onClick={onReset}
      icon={RotateCcw}
      label="Reset"
      variant="reset"
      armDelayMs={failed ? RETRY_ARM_DELAY_MS : 0}
      testId="reset-button"
      resetAction
    />
  );

  // Classic and Weenie Hut Jr share one layout: one fixed slot for Start,
  // (Weenie's countdown,) Stop, Chain, and Try Again. After a hit, Chain
  // appears where Stop was; after a miss, Try Again appears in that same slot
  // so Space / Enter (or clicking it) starts a fresh attempt in one press.
  // Submit / Reset sit in the row below.
  const slotPrefix = isWeenie ? 'weenie' : 'classic';
  return (
    <motion.div
      className="flex flex-col items-center gap-3 mt-8"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.2 }}
    >
      <div className="relative h-[46px] w-full" data-testid={`${slotPrefix}-main-slot`}>
        <div className="absolute inset-0 flex items-center justify-center">
          {phase === 'idle' && countdownMs !== null && <CountdownDisplay remainingMs={countdownMs} />}
          {phase === 'idle' && countdownMs === null && (
            <ActionButton
              onClick={onStart}
              icon={Play}
              label="Start"
              variant={isWeenie ? 'start-weenie' : 'start'}
              className={SLOT_SIZE}
              primary
            />
          )}
          {phase === 'running' && (
            <ActionButton
              onPress={onStop}
              icon={Square}
              label="Stop"
              variant="stop"
              className={SLOT_SIZE}
              armDelayMs={SLOT_ARM_DELAY_MS}
              testId={`${slotPrefix}-stop`}
              primary
            />
          )}
          {phase === 'stopped-success' && (
            <ActionButton
              onPress={onChain}
              icon={Zap}
              label="Chain"
              variant={isWeenie ? 'chain-weenie' : 'chain'}
              className={SLOT_SIZE}
              armDelayMs={SLOT_ARM_DELAY_MS}
              testId={`${slotPrefix}-chain`}
              primary
            />
          )}
          {phase === 'stopped-fail' && (
            <ActionButton
              onClick={onRetry || onReset}
              icon={RotateCcw}
              label="Try Again"
              variant={isWeenie ? 'start-weenie' : 'start'}
              className={SLOT_SIZE}
              armDelayMs={RETRY_ARM_DELAY_MS}
              testId={`${slotPrefix}-try-again`}
              primary
            />
          )}
        </div>
      </div>

      <div className="flex flex-wrap justify-center gap-3 min-h-[46px]">
        {stopped && submitButton}
        {(stopped || countdownMs !== null) && resetButton}
      </div>

      {unrankedNote}
      {mutatorUnrankedNote}
      {signInHint}
    </motion.div>
  );
}
