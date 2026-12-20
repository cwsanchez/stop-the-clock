import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { fireConfetti as confetti } from '../../utils/motion';
import { REAPER_ORB_LIFESPAN_MS, SPECIAL_BOSS_POINT_FACTOR } from '../../stores/useJourneyStore';
import { pressHandlers } from '../../utils/pressHandlers';
import OrbExpiryRing from './OrbExpiryRing';
import { replayClass, useOrbTop } from './orbBounds';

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
  const ref = useRef(null);
  const topPx = useOrbTop(ref, orb.y, { centered: true });
  const elapsed = Date.now() - orb.spawnTime;
  const fadeStart = lifespan * 0.6;
  const startOpacity = elapsed > fadeStart ? Math.max(1 - (elapsed - fadeStart) / (lifespan - fadeStart), 0.2) : 1;

  return (
    <button
      ref={ref}
      type="button"
      data-boss-orb={orb.id}
      {...pressHandlers((e) => {
        e?.stopPropagation?.();
        replayClass(e?.currentTarget?.querySelector('[data-orb-squash]'), 'orb-squash');
        onClick(orb.id);
      })}
      aria-label="Boss orb"
      className="orb-tap-boss absolute z-30 -translate-x-1/2 -translate-y-1/2 rounded-full flex items-center justify-center cursor-pointer group select-none"
      style={{
        left: `${orb.x}%`,
        top: topPx === null ? `${orb.y}%` : `${topPx}px`,
      }}
    >
      <OrbExpiryRing
        durationMs={lifespan || 3000}
        spawnTime={orb.spawnTime}
        color={bossColor}
        frozen={frozen}
      />
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: startOpacity }}
        transition={{ duration: 0.12 }}
        className="orb-pop-in pointer-events-none"
      >
        <div data-orb-squash="" className="pointer-events-none transition-transform group-hover:scale-125">
          <div
            className="orb-core-boss rounded-full flex items-center justify-center border-2 pointer-events-none"
            style={{
              background: `radial-gradient(circle, ${bossColor}50, ${bossColor}15)`,
              borderColor: `${bossColor}90`,
              boxShadow: `0 0 18px ${bossColor}60, 0 0 36px ${bossColor}30`,
              animation: 'journey-target-glow 1.5s ease-in-out infinite',
            }}
          >
            <div
              className="w-5 h-5 rounded-full pointer-events-none"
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
      // Defeat: a clean lift-and-fade with a readable "Defeated" line
      // (no spin), so the moment reads at a glance on phones too.
      animate={
        defeated
          ? { opacity: [1, 1, 0], scale: [1, 1.06, 1.1], y: [0, 0, -16] }
          : { opacity: 1, scale: 1, y: 0 }
      }
      transition={defeated ? { duration: 1.1, times: [0, 0.55, 1], ease: 'easeOut' } : { duration: 0.4 }}
      data-defeated={defeated ? 'true' : 'false'}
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
        {defeated && (
          <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-300">
            ✓ Defeated
          </span>
        )}
        {!defeated && (
          <>
            <span className="text-[11px] font-mono text-gray-300 truncate">{boss.objectiveDesc}</span>
            {/* Pendulum / Veiled Clock: what the twist is, in one short line */}
            {boss.twist && (
              <span
                data-testid="boss-twist"
                title={boss.twist}
                className="text-[10px] font-mono tracking-tight truncate"
                style={{ color: boss.color }}
              >
                {boss.twist}
              </span>
            )}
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
// `compact`: the slimmer pill used inside the special-boss strip (when a
// special boss escapes while a mini-boss card holds the boss slot).
export function BossEscapedBanner({ boss, compact = false }) {
  if (!boss) return null;
  return (
    <div
      role="status"
      data-testid="boss-escaped"
      className={`max-w-full truncate whitespace-nowrap rounded-full border border-red-500/40 bg-red-950/90 ${
        compact ? 'px-2.5 py-0.5' : 'px-4 py-1.5'}`}
    >
      <span className={`font-display uppercase tracking-wider text-red-300 ${compact ? 'text-[10px]' : 'text-xs'}`}>
        {boss.emoji} {boss.name} escaped!
      </span>
    </div>
  );
}

/* ─── Special Boss Visual Effects ─── */
// The stage canvas now draws each special boss's arena (prism waves, frost
// curtains, eclipse + ash; see bossArenas.js), so this is only a faint
// static rim in the boss colour: no animated overlay doubling the backdrop.
export function SpecialBossEffects({ boss }) {
  if (!boss) return null;
  return (
    <div
      aria-hidden="true"
      data-testid="special-boss-effects"
      data-effect={boss.effect || 'none'}
      className="absolute inset-0 z-[5] pointer-events-none rounded-3xl"
      style={{ boxShadow: `inset 0 0 0 1px ${boss.color}33, inset 0 0 42px ${boss.color}1a` }}
    />
  );
}

/* ─── Special boss strip ─── */
// One compact row just above the boss slot holding everything a special
// boss needs to say: the ×3 window, the goal (with Phantom Lord's .50
// target folded in) and an escape notice. It sits in the layout flow (no
// absolute offsets), keeps its fixed height for the whole run (empty when
// it has nothing to show), and never wraps or overflows at 360px.
const PILL = 'shrink-0 inline-flex items-center gap-1 h-6 px-2.5 rounded-full border text-[10px] font-mono whitespace-nowrap';

export function SpecialMultiplierPill({ boss, endMs, frozen = false }) {
  const remaining = useRemaining(endMs, frozen);
  if (!boss || remaining <= 0) return null;
  return (
    <span
      data-testid="special-multiplier"
      className={PILL}
      style={{ background: `${boss.color}14`, borderColor: `${boss.color}40`, color: boss.color }}
    >
      <span className="font-display font-bold tracking-wider">×{SPECIAL_BOSS_POINT_FACTOR}</span>
      <span className="hidden sm:inline uppercase tracking-wider">multiplier</span>
      <span className="text-gray-400 tabular-nums">{Math.ceil(remaining / 1000)}s</span>
    </span>
  );
}

export function SpecialBossGoal({ boss, progress, halfSecond = false }) {
  if (!boss?.goal) return null;
  const done = Math.min(progress, boss.goal);
  const phantomTarget = boss.id === 'phantomLord' && halfSecond;
  return (
    <span
      data-testid="special-boss-goal"
      className={`${PILL} min-w-0 shrink`}
      style={{ background: `${boss.color}10`, borderColor: `${boss.color}40`, color: boss.color }}
    >
      {phantomTarget && (
        <span data-testid="phantom-target" className="font-display font-bold tracking-wider text-fuchsia-200">
          TARGET .50
        </span>
      )}
      <span aria-hidden="true">{boss.emoji}</span>
      <span className="tabular-nums">{done}/{boss.goal}</span>
      <span className="truncate text-gray-300">{phantomTarget ? 'hits' : boss.goalLabel}</span>
    </span>
  );
}

// True when the strip has a pill to show: a special boss (its goal), a ×3
// window still running, or an escape notice.
export function hasSpecialBossStripContent({ boss, bonusBoss, endMs, escapedBoss }) {
  return Boolean(boss || (bonusBoss && endMs > 0) || escapedBoss);
}

export function SpecialBossStrip({
  boss, bonusBoss, endMs, frozen = false, progress = 0, halfSecond = false, escapedBoss = null,
}) {
  // The row is always there during a run (empty when there is nothing to
  // say), so a special boss arriving or leaving never moves the clock or
  // the HIT! button below it.
  const show = hasSpecialBossStripContent({ boss, bonusBoss, endMs, escapedBoss });
  return (
    <div
      data-testid="special-boss-strip"
      data-empty={show ? 'false' : 'true'}
      className="relative z-20 flex items-center justify-center gap-1.5 h-6 mb-1 min-w-0 overflow-hidden pointer-events-none"
    >
      {show && (
        <>
          <SpecialMultiplierPill boss={boss || bonusBoss} endMs={endMs} frozen={frozen} />
          <SpecialBossGoal boss={boss} progress={progress} halfSecond={halfSecond} />
          {escapedBoss && <BossEscapedBanner boss={escapedBoss} compact />}
        </>
      )}
    </div>
  );
}

/* ─── Reaper Orb (Soul Reaper special boss) ─── */
export function ReaperOrb({ orb: o, onClick: handleClickReaperOrb, frozen = false }) {
  const ref = useRef(null);
  // The .reaper-orb float lifts it 20px.
  const topPx = useOrbTop(ref, o.y, { centered: true, floatPx: 20 });
  const durationMs = o.expiresAt && o.spawnTime
    ? Math.max(100, o.expiresAt - o.spawnTime)
    : REAPER_ORB_LIFESPAN_MS;

  return (
    <button
      ref={ref}
      type="button"
      data-reaper-orb={o.id}
      {...pressHandlers((e) => {
        e?.stopPropagation?.();
        replayClass(e?.currentTarget?.querySelector('[data-orb-squash]'), 'orb-squash');
        handleClickReaperOrb(o.id);
      })}
      aria-label="Reaper orb"
      className="reaper-orb orb-tap-reaper absolute z-30 rounded-full flex items-center justify-center cursor-pointer group select-none"
      style={{
        left: `${o.x}%`,
        top: topPx === null ? `${o.y}%` : `${topPx}px`,
      }}
    >
      <OrbExpiryRing
        durationMs={durationMs}
        spawnTime={o.spawnTime}
        color="#f87171"
        frozen={frozen}
      />
      <div className="orb-pop-in pointer-events-none">
        <div data-orb-squash="" className="pointer-events-none">
          <div
            className="orb-core-reaper rounded-full flex items-center justify-center border-2 group-hover:scale-125 transition-transform pointer-events-none"
            style={{
              background: 'radial-gradient(circle, rgba(248,113,113,0.5), rgba(248,113,113,0.15))',
              borderColor: 'rgba(248,113,113,0.9)',
              boxShadow: '0 0 18px rgba(248,113,113,0.6), 0 0 36px rgba(248,113,113,0.3)',
            }}
          >
            <span className="text-2xl pointer-events-none">☠️</span>
          </div>
        </div>
      </div>
    </button>
  );
}
