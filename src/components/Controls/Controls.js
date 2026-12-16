import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Play, Square, RotateCcw, Trophy, Zap } from 'lucide-react';
import useTimerStore from '../../stores/useTimerStore';
import useGameStore from '../../stores/useGameStore';
import useAuthStore from '../../stores/useAuthStore';
import useSettingsStore from '../../stores/useSettingsStore';
import { UNRANKED_NOTE } from '../WeenieOptions/WeenieOptions';
import { countdownSeconds } from '../../game/countdown';
import { pressHandlers } from '../../utils/pressHandlers';
import { supabaseConfigured } from '../../lib/supabaseClient';

function ActionButton({ onClick, icon: Icon, label, variant = 'default', disabled = false, size = 'normal', onPress, primary = false }) {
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
      {...(onPress ? pressHandlers(onPress) : { onClick })}
      data-primary-action={primary ? '' : undefined}
      disabled={disabled}
      className={`flex items-center gap-2 ${sizeClass} border font-mono uppercase tracking-wider transition-all duration-200 disabled:opacity-30 disabled:cursor-not-allowed ${variants[variant]}`}
    >
      <Icon size={size === 'large' ? 22 : 18} />
      {label}
    </motion.button>
  );
}

// Weenie Hut Jr's start-gap countdown: the number of seconds left, in the
// Start button's place. Deliberately not a button and not the primary
// action, so presses and Space / Enter during the gap do nothing. The pop
// is a scale animation, which MotionConfig drops for reduced motion.
function CountdownDisplay({ remainingMs }) {
  const secs = countdownSeconds(remainingMs);
  return (
    <div
      role="timer"
      aria-live="assertive"
      aria-label={`Starting in ${secs}`}
      data-testid="start-countdown"
      className="flex items-center justify-center w-[64px] h-[52px] rounded-xl border border-amber-400/50 bg-amber-400/10 text-amber-300 font-display text-3xl tabular-nums"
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

export default function Controls({ onStop, onStart, onChain, onSubmit, onReset, onFeverHit, countdownMs = null }) {
  const { phase } = useTimerStore();
  const { score, mode, feverRunActive, feverEnded } = useGameStore();
  const { user } = useAuthStore();
  const extraEasy = useSettingsStore((s) => s.weenieExtraEasy);
  const isWeenie = mode === 'weenie';
  const isFever = mode === 'fever';
  // Extra easy Weenie runs are unranked: no Submit, and say why.
  const unranked = isWeenie && extraEasy;
  const canSubmit = Boolean(user) && score > 0 && !unranked;
  const unrankedNote = unranked && (phase === 'stopped-success' || phase === 'stopped-fail') && (
    <p data-testid="unranked-note" className="w-full text-center text-xs text-amber-400/70 font-mono">
      {UNRANKED_NOTE}
    </p>
  );

  if (isFever) {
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
          {phase === 'idle' && !feverRunActive && !feverEnded && (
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
          {feverRunActive && phase === 'running' && (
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
          {feverEnded && (
            <div className="absolute inset-0 flex items-center justify-center">
              <ActionButton
                onClick={onReset}
                icon={RotateCcw}
                label="Play Again"
                variant="start-fever"
                size="large"
              />
            </div>
          )}
        </div>

        {feverEnded && user && score > 0 && (
          <ActionButton onClick={onSubmit} icon={Trophy} label="Submit Score" variant="submit" />
        )}

        {supabaseConfigured && !user && !feverRunActive && (
          <p className="w-full text-center text-xs text-gray-600 font-mono mt-2">
            Sign in to save scores & compete on the leaderboard
          </p>
        )}
      </motion.div>
    );
  }

  return (
    <motion.div
      className="flex flex-wrap justify-center gap-3 mt-8"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.2 }}
    >
      {countdownMs !== null && phase === 'idle' && (
        <>
          <CountdownDisplay remainingMs={countdownMs} />
          <ActionButton onClick={onReset} icon={RotateCcw} label="Reset" variant="reset" />
        </>
      )}

      {countdownMs === null && phase === 'idle' && !feverRunActive && !feverEnded && (
        <ActionButton
          onClick={onStart}
          icon={Play}
          label="Start"
          variant={isWeenie ? 'start-weenie' : 'start'}
          primary
        />
      )}

      {!isFever && phase === 'running' && (
        <ActionButton onPress={onStop} icon={Square} label="Stop" variant="stop" primary />
      )}

      {!isFever && phase === 'stopped-success' && (
        <>
          {canSubmit && (
            <ActionButton onClick={onSubmit} icon={Trophy} label="Submit" variant="submit" />
          )}
          <ActionButton
            onClick={onChain}
            icon={Zap}
            label="Chain"
            variant={isWeenie ? 'chain-weenie' : 'chain'}
          />
          <ActionButton onClick={onReset} icon={RotateCcw} label="Reset" variant="reset" />
        </>
      )}

      {!isFever && phase === 'stopped-fail' && (
        <>
          {canSubmit && (
            <ActionButton onClick={onSubmit} icon={Trophy} label="Submit" variant="submit" />
          )}
          <ActionButton onClick={onReset} icon={RotateCcw} label="Reset" variant="reset" />
        </>
      )}

      {unrankedNote}

      {supabaseConfigured && !user && phase !== 'running' && !feverRunActive && !unranked && (
        <p className="w-full text-center text-xs text-gray-600 font-mono mt-2">
          Sign in to save scores & compete on the leaderboard
        </p>
      )}
    </motion.div>
  );
}
