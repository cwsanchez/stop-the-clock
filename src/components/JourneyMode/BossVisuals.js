import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { fireConfetti as confetti } from '../../utils/motion';
import { REAPER_ORB_LIFESPAN_MS, SPECIAL_BOSS_POINT_FACTOR } from '../../stores/useJourneyStore';
import { pressHandlers } from '../../utils/pressHandlers';
import OrbExpiryRing from './OrbExpiryRing';

// Milliseconds left until `endMs` (a Date.now() time), refreshed every
// 250 ms. Frozen (paused): holds the last value; endMs moves on when play
// resumes.
function useRemaining(endMs, frozen) {
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    if (!endMs || frozen) return undefined;
    const tick = () => setRemaining(Math.max(0, endMs - Date.now()));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [endMs, frozen]);
  return remaining;
}

// Mini-boss and special-boss visuals: the boss card, its orbs, the special
// bosses' screen effects and the ×3 banner.

export function fireBossDefeatConfetti(color) {
  const colors = [color, '#fbbf24', '#ffffff', color, '#a855f7'];
  confetti({ particleCount: 200, spread: 120, origin: { y: 0.45 }, colors });
  setTimeout(() => {
    confetti({ particleCount: 100, spread: 160, origin: { y: 0.3 }, colors });
  }, 200);
  setTimeout(() => {
    confetti({ particleCount: 60, spread: 90, origin: { y: 0.6 }, colors: ['#fbbf24', '#ffffff'] });
  }, 400);
}

/* ─── Boss Orb (for orbCollect bosses) ─── */
export function BossOrb({ orb, bossColor, lifespan, onClick, frozen = false }) {
  const elapsed = Date.now() - orb.spawnTime;
  const fadeStart = lifespan * 0.6;
  const startOpacity = elapsed > fadeStart ? Math.max(1 - (elapsed - fadeStart) / (lifespan - fadeStart), 0.2) : 1;

  return (
    <button
      type="button"
      data-boss-orb={orb.id}
      {...pressHandlers((e) => {
        e?.stopPropagation?.();
        onClick(orb.id);
      })}
      aria-label="Boss orb"
      className="absolute z-30 -translate-x-1/2 -translate-y-1/2 w-16 h-16 rounded-full flex items-center justify-center cursor-pointer group select-none"
      style={{
        left: `${orb.x}%`,
        top: `${orb.y}%`,
      }}
    >
      <OrbExpiryRing
        durationMs={lifespan || 3000}
        spawnTime={orb.spawnTime}
        color={bossColor}
        frozen={frozen}
      />
      <motion.div
        initial={{ opacity: 0, scale: 0 }}
        animate={{ opacity: startOpacity, scale: 1 }}
        exit={{ opacity: 0, scale: 0 }}
        transition={{ duration: 0.25 }}
        className="pointer-events-none"
      >
        <div className="pointer-events-none transition-transform group-hover:scale-125">
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center border-2 pointer-events-none"
            style={{
              background: `radial-gradient(circle, ${bossColor}50, ${bossColor}15)`,
              borderColor: `${bossColor}90`,
              boxShadow: `0 0 18px ${bossColor}60, 0 0 36px ${bossColor}30`,
              animation: 'journey-target-glow 1.5s ease-in-out infinite',
            }}
          >
            <div
              className="w-4 h-4 rounded-full pointer-events-none"
              style={{ background: bossColor, boxShadow: `0 0 10px ${bossColor}` }}
            />
          </div>
        </div>
      </motion.div>
    </button>
  );
}

/* ─── Boss slot ─── */
// The boss card's place in the layout: its own row between the HUD and the
// clock, never on top of the digits. The row keeps its height while a run is
// on, so the clock doesn't jump when a boss arrives or leaves.
export function BossSlot({ children }) {
  return (
    <div
      data-testid="boss-slot"
      className="relative z-20 flex items-center justify-center h-20 mb-2"
    >
      {children}
    </div>
  );
}

/* ─── Boss Encounter ─── */
export function BossEncounter({ boss, progress, defeated, deadline, frozen = false }) {
  const remaining = useRemaining(deadline, frozen);
  if (!boss) return null;
  const pct = Math.min(progress / boss.requirement, 1);
  const urgent = remaining > 0 && remaining <= 5000;

  return (
    <motion.div
      key={boss.id + '-' + boss.requirement}
      data-testid="boss-card"
      // Scales in but is fully opaque from the first frame, so the
      // countdown is readable the moment a boss arrives.
      initial={{ opacity: 1, scale: 0.8 }}
      animate={
        defeated
          ? { opacity: 0, scale: 0, rotate: 720, y: -200 }
          : { opacity: 1, scale: 1, y: 0 }
      }
      transition={defeated ? { duration: 1.2, ease: 'easeIn' } : { duration: 0.4 }}
      className="flex items-center gap-3 max-w-full px-3 py-2 rounded-2xl border bg-dark-900/80 backdrop-blur-sm"
      style={{ borderColor: boss.borderColor }}
    >
      <div
        className="shrink-0 w-14 h-14 rounded-xl flex items-center justify-center border-2"
        style={{
          background: boss.bgColor,
          borderColor: boss.borderColor,
          boxShadow: `0 0 20px ${boss.borderColor}`,
          animation: 'journey-boss-float 3s ease-in-out infinite',
        }}
      >
        <span className="text-3xl">{boss.emoji}</span>
      </div>

      <div className="flex flex-col min-w-0">
        <span className="text-xs font-display uppercase tracking-wider truncate" style={{ color: boss.color }}>
          {boss.name}
        </span>
        {!defeated && (
          <>
            <span className="text-[11px] font-mono text-gray-300 truncate">{boss.objectiveDesc}</span>
            <div className="flex items-center gap-2 mt-1">
              <div className="w-20 sm:w-28 h-1.5 rounded-full bg-gray-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ background: boss.color, width: `${pct * 100}%` }}
                />
              </div>
              <span className="text-[11px] font-mono text-gray-300 tabular-nums whitespace-nowrap">
                {Math.min(Math.floor(progress), boss.requirement)}/{boss.requirement}
              </span>
              {deadline > 0 && (
                <span
                  data-testid="boss-timer"
                  className={`text-[11px] font-mono tabular-nums whitespace-nowrap ${urgent ? 'text-red-400 font-bold' : 'text-amber-200'}`}
                >
                  ⏱ {Math.ceil(remaining / 1000)}s
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </motion.div>
  );
}

/* ─── Boss escaped (ran out of time) ─── */
export function BossEscapedBanner({ boss, overlay = false }) {
  if (!boss) return null;
  return (
    <div
      role="status"
      className={`px-4 py-1.5 rounded-full border border-red-500/40 bg-red-950/90 whitespace-nowrap ${
        overlay ? 'absolute top-0 left-1/2 -translate-x-1/2 z-10' : ''}`}
    >
      <span className="text-xs font-display uppercase tracking-wider text-red-300">
        {boss.emoji} {boss.name} escaped!
      </span>
    </div>
  );
}

/* ─── Special Boss Visual Effects ─── */
export function SpecialBossEffects({ boss }) {
  if (!boss) return null;

  if (boss.effect === 'psychedelic') {
    return (
      <div className="absolute inset-0 z-[5] pointer-events-none overflow-hidden rounded-3xl">
        <div
          className="absolute inset-0"
          style={{
            background: 'linear-gradient(45deg, rgba(232,121,249,0.15), rgba(168,85,247,0.12), rgba(56,189,248,0.15), rgba(232,121,249,0.15))',
            backgroundSize: '400% 400%',
            animation: 'journey-psychedelic 3s ease-in-out infinite',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background: 'radial-gradient(ellipse at 30% 50%, rgba(232,121,249,0.18), transparent 60%)',
            animation: 'journey-pulse 2s ease-in-out infinite',
          }}
        />
      </div>
    );
  }

  if (boss.effect === 'distortion') {
    return (
      <div className="absolute inset-0 z-[5] pointer-events-none overflow-hidden rounded-3xl">
        <div
          className="absolute inset-0"
          style={{
            background: 'linear-gradient(180deg, rgba(110,231,183,0.12) 0%, rgba(0,0,0,0) 40%, rgba(110,231,183,0.10) 100%)',
            animation: 'journey-distortion 2s steps(4) infinite',
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.08]"
          style={{
            backgroundImage: 'repeating-linear-gradient(0deg, #6ee7b7 0px, transparent 1px, transparent 3px)',
            backgroundSize: '100% 3px',
            animation: 'journey-scanlines 0.1s linear infinite',
          }}
        />
      </div>
    );
  }

  if (boss.effect === 'reaperOrbs') {
    return (
      <div className="absolute inset-0 z-[5] pointer-events-none overflow-hidden rounded-3xl">
        <div
          className="absolute inset-0"
          style={{
            background: 'radial-gradient(ellipse at center, rgba(248,113,113,0.12) 0%, transparent 70%)',
            animation: 'journey-pulse 1.8s ease-in-out infinite',
          }}
        />
        {[0, 1, 2].map(i => (
          <div
            key={i}
            className="absolute text-3xl opacity-30"
            style={{
              left: `${20 + i * 30}%`,
              top: `${30 + (i % 2) * 20}%`,
              animation: `journey-target-float ${2.5 + i * 0.5}s ease-in-out infinite`,
              animationDelay: `${i * 0.8}s`,
            }}
          >
            ☠️
          </div>
        ))}
      </div>
    );
  }

  return null;
}

/* ─── Special Boss x3 Multiplier Banner ─── */
export function SpecialMultiplierBanner({ boss, endMs, frozen = false }) {
  const remaining = useRemaining(endMs, frozen);

  if (!boss || remaining <= 0) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="absolute top-2 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-4 py-1.5 rounded-full border"
      style={{
        background: `${boss.color}15`,
        borderColor: `${boss.color}40`,
        boxShadow: `0 0 20px ${boss.color}25`,
      }}
    >
      <span
        className="text-xs font-display uppercase tracking-[0.2em]"
        style={{ color: boss.color, textShadow: `0 0 10px ${boss.color}` }}
      >
        ×{SPECIAL_BOSS_POINT_FACTOR} MULTIPLIER ACTIVE
      </span>
      <span className="text-[10px] font-mono text-gray-400 ml-2">
        {Math.ceil(remaining / 1000)}s
      </span>
    </motion.div>
  );
}

/* ─── Special boss goal (how close the win is) ─── */
export function SpecialBossGoal({ boss, progress }) {
  if (!boss?.goal) return null;
  return (
    <div
      data-testid="special-boss-goal"
      className="absolute top-[5.5rem] left-1/2 -translate-x-1/2 z-30 pointer-events-none px-3 py-1 rounded-full border text-[10px] font-mono"
      style={{ borderColor: `${boss.color}40`, background: `${boss.color}10`, color: boss.color }}
    >
      {boss.emoji} {boss.name}: {Math.min(progress, boss.goal)}/{boss.goal} {boss.goalLabel}
    </div>
  );
}

/* ─── Phantom Lord .50 Target Banner ─── */
export function PhantomTargetBanner() {
  return (
    <div
      className="absolute top-12 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-4 py-1.5 rounded-full border"
      style={{
        background: 'rgba(232,121,249,0.15)',
        borderColor: 'rgba(232,121,249,0.4)',
        animation: 'journey-pulse 0.6s ease-in-out infinite',
      }}
    >
      <span className="text-xs font-display uppercase tracking-[0.2em] text-fuchsia-300">
        ⚠️ TARGET: .50 ⚠️
      </span>
    </div>
  );
}

/* ─── Reaper Orb (Soul Reaper special boss) ─── */
export function ReaperOrb({ orb: o, onClick: handleClickReaperOrb, frozen = false }) {
  const durationMs = o.expiresAt && o.spawnTime
    ? Math.max(100, o.expiresAt - o.spawnTime)
    : REAPER_ORB_LIFESPAN_MS;

  return (
    <button
      type="button"
      data-reaper-orb={o.id}
      {...pressHandlers((e) => {
        e?.stopPropagation?.();
        handleClickReaperOrb(o.id);
      })}
      aria-label="Reaper orb"
      className="reaper-orb absolute z-30 -ml-8 -mt-8 w-16 h-16 rounded-full flex items-center justify-center cursor-pointer group select-none"
      style={{
        left: `${o.x}%`,
        top: `${o.y}%`,
      }}
    >
      <OrbExpiryRing
        durationMs={durationMs}
        spawnTime={o.spawnTime}
        color="#f87171"
        frozen={frozen}
      />
      <motion.div
        initial={{ opacity: 0, scale: 0 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0 }}
        transition={{ duration: 0.25 }}
        className="pointer-events-none"
      >
        <div
          className="w-12 h-12 rounded-full flex items-center justify-center border-2 group-hover:scale-125 transition-transform pointer-events-none"
          style={{
            background: 'radial-gradient(circle, rgba(248,113,113,0.5), rgba(248,113,113,0.15))',
            borderColor: 'rgba(248,113,113,0.9)',
            boxShadow: '0 0 18px rgba(248,113,113,0.6), 0 0 36px rgba(248,113,113,0.3)',
          }}
        >
          <span className="text-xl pointer-events-none">☠️</span>
        </div>
      </motion.div>
    </button>
  );
}
