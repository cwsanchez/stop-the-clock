import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Shield, Zap } from 'lucide-react';
import useTimerStore from '../../stores/useTimerStore';
import useGameStore from '../../stores/useGameStore';
import useClassicMutatorsStore from '../../stores/useClassicMutatorsStore';
import { formatTime } from '../../utils/formatTime';
import { prefersReducedMotion } from '../../utils/motion';
import {
  formatTargetCs,
  isBlindFinishHidden,
} from '../../game/classicMutators';
import { MAX_MULTIPLIER } from '../../game/judge';
import {
  FEVER_HEAT_MAX,
  getOverdriveRemainingMs,
  isOverdriveActiveAt,
} from '../../game/feverHeat';

function TimerDigit({ value, label }) {
  return (
    <div className="flex flex-col items-center" data-testid={`timer-${label}`} data-value={value}>
      <div className="relative overflow-hidden">
        <AnimatePresence mode="popLayout">
          <motion.span
            key={value}
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -20, opacity: 0 }}
            transition={{ duration: 0.1 }}
            className="inline-block tabular-nums"
          >
            {value}
          </motion.span>
        </AnimatePresence>
      </div>
      <span className="text-xs text-gray-500 uppercase tracking-widest mt-1 font-mono">
        {label}
      </span>
    </div>
  );
}

function TimerSeparator({ colorClass }) {
  return (
    <span className={`text-4xl sm:text-5xl md:text-6xl font-display mx-1 self-start mt-1 ${colorClass}`}>
      :
    </span>
  );
}

function WeenieBadge() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.8, rotate: -5 }}
      animate={{ opacity: 1, scale: 1, rotate: [-5, 5, -3, 3, 0] }}
      transition={{ duration: 0.5 }}
      className="absolute -top-4 -right-4 sm:-top-6 sm:-right-8 z-20"
    >
      <div className="bg-amber-400/20 border-2 border-amber-400/50 rounded-xl px-2 py-1 sm:px-3 sm:py-1.5 transform rotate-12 shadow-lg shadow-amber-400/10">
        <span className="text-[10px] sm:text-xs font-display uppercase tracking-wider text-amber-400 whitespace-nowrap">
          🧽 Weenie Hut Jr
        </span>
      </div>
    </motion.div>
  );
}

function FeverBadge({ multiplier, overdriveActive = false, reducedMotion = false }) {
  const intensity = Math.min((multiplier - 1) / 4, 1);
  const isMax = multiplier >= 4;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.8, rotate: -5 }}
      animate={{
        opacity: 1,
        scale: !reducedMotion && (isMax || overdriveActive) ? [1, 1.05, 1] : 1,
        rotate: reducedMotion ? 0 : [-5, 5, -3, 3, 0],
      }}
      transition={{
        duration: 0.5,
        scale: !reducedMotion && (isMax || overdriveActive) ? { repeat: Infinity, duration: 0.4 } : undefined,
      }}
      className="absolute -top-4 -right-4 sm:-top-6 sm:-right-8 z-20"
    >
      <div
        data-testid="fever-badge"
        className="rounded-xl px-2 py-1 sm:px-3 sm:py-1.5 transform rotate-12"
        style={overdriveActive ? {
          background: 'rgba(251, 191, 36, 0.22)',
          border: '2px solid rgba(253, 224, 71, 0.8)',
          boxShadow: '0 0 18px rgba(251, 191, 36, 0.55), 0 0 34px rgba(245, 158, 11, 0.3)',
        } : {
          background: `rgba(255, ${Math.floor(68 - intensity * 68)}, 0, ${0.15 + intensity * 0.15})`,
          border: `2px solid rgba(255, ${Math.floor(68 - intensity * 68)}, 0, ${0.4 + intensity * 0.3})`,
          boxShadow: isMax
            ? '0 0 15px rgba(255, 34, 0, 0.4), 0 0 30px rgba(255, 0, 68, 0.2)'
            : `0 0 10px rgba(255, 68, 0, ${intensity * 0.3})`,
        }}
      >
        <span
          className={`text-[10px] sm:text-xs font-display uppercase tracking-wider whitespace-nowrap ${
            overdriveActive ? 'text-amber-200' : 'text-red-400'
          }`}
        >
          {overdriveActive
            ? `⚡ OVERDRIVE ${multiplier.toFixed(1)}×`
            : `🔥 FEVER ${multiplier.toFixed(1)}×`}
        </span>
      </div>
    </motion.div>
  );
}

function FeverHeatHud({
  heat,
  multiplier,
  overdriveActive,
  overdriveRemainingMs,
  heatShield,
}) {
  if (overdriveActive) {
    const remainingSecs = (overdriveRemainingMs / 1000).toFixed(1);
    return (
      <div
        data-testid="fever-overdrive-hud"
        role="status"
        aria-label={`Overdrive ${remainingSecs} seconds remaining${heatShield ? ', Heat Shield ready' : ''}`}
        className="mt-4 flex flex-wrap items-center justify-center gap-2"
      >
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-amber-300/70 bg-amber-400/15 text-amber-200 font-mono text-[11px] uppercase tracking-wider shadow-[0_0_12px_rgba(251,191,36,0.35)]">
          <Zap size={12} className="text-amber-300 shrink-0" aria-hidden="true" />
          <span>OVERDRIVE</span>
          <span className="text-amber-300 font-bold">2×</span>
          <span data-testid="fever-overdrive-timer" className="tabular-nums text-amber-100">
            {remainingSecs}s
          </span>
        </span>
        {heatShield && (
          <span
            data-testid="fever-heat-shield"
            aria-label="Heat Shield ready"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-cyan-300/60 bg-cyan-400/15 text-cyan-200 font-mono text-[11px] uppercase tracking-wider shadow-[0_0_10px_rgba(34,211,238,0.3)]"
          >
            <Shield size={12} className="text-cyan-300 shrink-0" aria-hidden="true" />
            <span>Shield</span>
          </span>
        )}
      </div>
    );
  }

  const isMax = multiplier >= MAX_MULTIPLIER;
  return (
    <div
      data-testid="fever-heat-pips"
      data-heat={heat}
      role="status"
      aria-label={isMax ? 'Heat max' : `Heat ${heat}/${FEVER_HEAT_MAX}`}
      className="mt-4 flex items-center justify-center gap-2"
    >
      <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-orange-300/80">
        Heat
      </span>
      <div className="flex items-center gap-1" aria-hidden="true">
        {Array.from({ length: FEVER_HEAT_MAX }).map((_, i) => {
          const filled = isMax || i < heat;
          return (
            <span
              key={i}
              data-testid={`fever-heat-pip-${i}`}
              data-filled={filled ? 'true' : 'false'}
              className={`h-1.5 w-5 rounded-full transition-all duration-150 ${
                filled
                  ? 'bg-gradient-to-r from-amber-400 to-orange-500 shadow-[0_0_8px_rgba(251,146,60,0.65)]'
                  : 'bg-gray-800/80 border border-orange-500/20'
              }`}
            />
          );
        })}
      </div>
      <span className="text-[10px] font-mono tabular-nums text-orange-300/70">
        {isMax ? 'MAX' : `${heat}/${FEVER_HEAT_MAX}`}
      </span>
    </div>
  );
}

function getFeverTimerColor(phase, multiplier, overdriveActive = false) {
  if (phase === 'stopped-fail') {
    return 'text-red-500 drop-shadow-[0_0_20px_rgba(255,50,50,0.5)]';
  }

  if (overdriveActive) {
    return 'text-amber-300 text-shadow-fever-overdrive';
  }

  if (multiplier >= 4) {
    return 'text-red-400 text-shadow-fever-inferno';
  }
  if (multiplier >= 3) {
    return 'text-orange-400 text-shadow-fever-fire';
  }
  if (multiplier >= 2) {
    return 'text-orange-300 text-shadow-fever-hot';
  }
  if (multiplier >= 1.5) {
    return 'text-yellow-400 text-shadow-fever-warm';
  }
  return 'text-red-400 drop-shadow-[0_0_20px_rgba(255,68,0,0.4)]';
}

function getFeverSeparatorColor(multiplier, overdriveActive = false) {
  if (overdriveActive) return 'text-amber-300/60';
  if (multiplier >= 4) return 'text-red-400/60';
  if (multiplier >= 3) return 'text-orange-400/50';
  if (multiplier >= 2) return 'text-orange-300/40';
  return 'text-red-400/40';
}

function MarkedTargetBadge({ targetCs }) {
  return (
    <div
      data-testid="marked-target-badge"
      className="pointer-events-none absolute -bottom-[4.25rem] right-0 sm:-top-7 sm:bottom-auto sm:left-2 z-20"
    >
      <div
        className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 rounded-full border font-display text-[10px] sm:text-xs uppercase tracking-[0.14em] sm:tracking-[0.16em] whitespace-nowrap"
        style={{
          color: '#f9a8d4',
          borderColor: 'rgba(244, 114, 182, 0.7)',
          background: 'rgba(244, 114, 182, 0.16)',
          boxShadow: '0 0 14px rgba(244, 114, 182, 0.45), inset 0 0 8px rgba(244, 114, 182, 0.22)',
        }}
      >
        <span>TARGET {formatTargetCs(targetCs)}</span>
      </div>
    </div>
  );
}

export default function Timer() {
  const { elapsedMs, phase } = useTimerStore();
  const {
    mode,
    score,
    totalHits,
    currentMultiplier,
    feverRunActive,
    feverHeat,
    feverOverdriveActive,
    feverOverdriveEndMs,
    feverHeatShield,
  } = useGameStore();
  const isClassic = mode === 'classic';
  const isWeenie = mode === 'weenie';
  const isFever = mode === 'fever';
  const isMutatorMode = isClassic || isWeenie || isFever;
  const mutatorsSelected = useClassicMutatorsStore((s) => s.selectedByMode[mode] || s.selected);
  const mutatorsRun = useClassicMutatorsStore((s) => s.runMutators);
  const targetCs = useClassicMutatorsStore((s) => s.targetCs);
  const { minutes, seconds, centiseconds } = formatTime(elapsedMs);
  const multiplier = currentMultiplier;
  const reducedMotion = prefersReducedMotion();

  const overdriveNow = isFever && feverRunActive && isOverdriveActiveAt(
    feverOverdriveActive,
    feverOverdriveEndMs,
    elapsedMs,
  );
  const overdriveRemainingMs = overdriveNow
    ? getOverdriveRemainingMs(feverOverdriveActive, feverOverdriveEndMs, elapsedMs)
    : 0;

  const activeMutators = isMutatorMode ? (mutatorsRun || mutatorsSelected) : null;
  const showMarkedTarget = Boolean(
    isMutatorMode && activeMutators?.marked && targetCs !== null,
  );
  const blindTargetCs = activeMutators?.marked && targetCs !== null ? targetCs : 0;
  const blindHidden = isMutatorMode && isBlindFinishHidden(elapsedMs, {
    blind: Boolean(activeMutators?.blind),
    running: phase === 'running',
    targetCs: blindTargetCs,
  });

  // Crisp, brief lock-in pop on a hit (Classic / Weenie stop-success, or Fever hit).
  // Zero layout shift; disabled when prefers-reduced-motion is enabled.
  const isLockInActive = !reducedMotion && (
    phase === 'stopped-success'
    || (isFever && feverRunActive && totalHits > 0)
  );
  const lockInParity = isFever ? totalHits % 2 : score % 2;
  const lockInClass = isLockInActive ? `timer-lock-in-${lockInParity}` : '';

  const getTimerColor = () => {
    if (isFever && (feverRunActive || phase === 'running')) {
      return getFeverTimerColor(phase, multiplier, overdriveNow);
    }

    switch (phase) {
      case 'stopped-success':
        return isWeenie
          ? 'text-amber-400 drop-shadow-[0_0_20px_rgba(251,191,36,0.5)]'
          : isFever
            ? 'text-red-400 drop-shadow-[0_0_20px_rgba(255,68,0,0.5)]'
            : 'text-neon-green drop-shadow-[0_0_20px_rgba(57,255,20,0.5)]';
      case 'stopped-fail':
        return 'text-red-500 drop-shadow-[0_0_20px_rgba(255,50,50,0.5)]';
      case 'running':
        return isWeenie
          ? 'text-amber-300 drop-shadow-[0_0_20px_rgba(251,191,36,0.4)]'
          : isFever
            ? getFeverTimerColor('running', multiplier, overdriveNow)
            : 'text-neon-cyan drop-shadow-[0_0_20px_rgba(0,240,255,0.4)]';
      default:
        return isWeenie
          ? 'text-amber-400/70'
          : isFever
            ? 'text-red-400/70'
            : 'text-neon-cyan/70';
    }
  };

  const getSeparatorColor = () => {
    if (isFever && feverRunActive) return getFeverSeparatorColor(multiplier, overdriveNow);
    if (isWeenie) return 'text-amber-400/40';
    if (isFever) return 'text-red-400/40';
    return 'text-neon-cyan/40';
  };

  const timerSizeClass = isFever && feverRunActive && multiplier >= 3
    ? 'text-7xl sm:text-8xl md:text-9xl lg:text-[10rem]'
    : 'text-6xl sm:text-7xl md:text-8xl lg:text-9xl';

  const shakeIntensity = !reducedMotion && isFever && feverRunActive && multiplier >= 4;

  return (
    <motion.div
      className="relative select-none"
      animate={
        phase === 'stopped-fail' && !isFever
          ? { x: [0, -6, 6, -4, 4, 0] }
          : shakeIntensity
            ? { x: [0, -1, 1, -1, 1, 0] }
            : {}
      }
      transition={
        shakeIntensity
          ? { duration: 0.15, repeat: Infinity }
          : { duration: 0.4 }
      }
    >
      {isWeenie && <WeenieBadge />}
      {isFever && feverRunActive && (
        <FeverBadge
          multiplier={multiplier}
          overdriveActive={overdriveNow}
          reducedMotion={reducedMotion}
        />
      )}
      {showMarkedTarget && <MarkedTargetBadge targetCs={targetCs} />}

      <div className="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl opacity-[0.03]">
        <div className="w-full h-[200%] bg-repeating-linear animate-scanline"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(255,255,255,0.03) 2px, rgba(255,255,255,0.03) 4px)',
          }}
        />
      </div>

      <div
        data-testid="timer-digits"
        data-lock-in={isLockInActive ? 'true' : 'false'}
        data-overdrive={overdriveNow ? 'true' : 'false'}
        className={`flex items-baseline justify-center font-display ${timerSizeClass} tracking-tight transition-colors duration-300 ${getTimerColor()} ${lockInClass}`}
      >
        <TimerDigit value={minutes} label="min" />
        <TimerSeparator colorClass={getSeparatorColor()} />
        <TimerDigit value={seconds} label="sec" />
        <TimerSeparator colorClass={getSeparatorColor()} />
        <motion.div
          data-testid="timer-centiseconds-col"
          data-blind-hidden={blindHidden ? 'true' : 'false'}
          style={blindHidden ? { opacity: 0 } : undefined}
          className="flex flex-col items-center"
          animate={
            phase === 'stopped-success'
              ? { scale: [1, 1.2, 1] }
              : {}
          }
          transition={{ duration: 0.3 }}
        >
          {/*
            Centiseconds change every 10ms, faster than any transition can
            finish, so animating each value stacks half-faded copies and
            blurs the digits. Render them as plain static text instead.
          */}
          <span className="inline-block tabular-nums" data-testid="timer-centiseconds">
            {centiseconds}
          </span>
          <span className="text-xs text-gray-500 uppercase tracking-widest mt-1 font-mono">
            cs
          </span>
        </motion.div>
      </div>

      {phase === 'running' && !isFever && (
        <motion.div
          className={`absolute -bottom-2 left-1/2 -translate-x-1/2 w-16 h-0.5 rounded-full ${
            isWeenie ? 'bg-amber-400' : 'bg-neon-cyan'
          }`}
          animate={{ opacity: [0.3, 1, 0.3] }}
          transition={{ duration: 1, repeat: Infinity }}
        />
      )}

      {isFever && feverRunActive && (
        <>
          <motion.div
            className="mx-auto mt-2 h-1 rounded-full"
            style={{
              width: `${Math.min(multiplier / 5 * 100, 100)}%`,
              maxWidth: '200px',
              background: overdriveNow
                ? 'linear-gradient(90deg, #fbbf24, #fde047, #f59e0b)'
                : multiplier >= 4
                  ? 'linear-gradient(90deg, #ff4400, #ff0044, #ff4400)'
                  : multiplier >= 2
                    ? 'linear-gradient(90deg, #ff9500, #ff4400)'
                    : '#ff9500',
              boxShadow: overdriveNow
                ? '0 0 12px rgba(251, 191, 36, 0.7)'
                : multiplier >= 3
                  ? '0 0 10px rgba(255, 68, 0, 0.5)'
                  : 'none',
            }}
            animate={reducedMotion ? { opacity: 0.9 } : { opacity: [0.5, 1, 0.5] }}
            transition={reducedMotion ? undefined : { duration: 0.3, repeat: Infinity }}
          />
          <FeverHeatHud
            heat={feverHeat}
            multiplier={multiplier}
            overdriveActive={overdriveNow}
            overdriveRemainingMs={overdriveRemainingMs}
            heatShield={feverHeatShield}
          />
        </>
      )}
    </motion.div>
  );
}
