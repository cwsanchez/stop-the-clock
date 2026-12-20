import React, { useEffect, useRef, useState } from 'react';
import { POWERUPS } from '../../stores/useJourneyStore';
import { pressHandlers } from '../../utils/pressHandlers';
import { blurAfterPointerClick } from '../../utils/motion';
import OrbExpiryRing from './OrbExpiryRing';
import { replayClass, useOrbTop } from './orbBounds';

// How far the journey-target-float animation lifts an orb (index.css).
const FLOAT_PX = 8;

// Power-up UI: the two inventory slots, a pill per running effect, and the
// floating orbs that fill a slot.

/* ─── Inventory slots ─── */
// Tap a slot (or press its number key) to use what's in it.
// `fullNotice` counts presses on a power-up orb while every slot was full:
// each one shakes the slots (amber ring) and shows "Slots full — press …"
// for a moment, so a refused orb never looks like a dead click.
export const SLOTS_FULL_NOTICE_MS = 1600;
export function PowerUpSlots({ slots, onUse, fullNotice = 0 }) {
  const [showFull, setShowFull] = useState(false);
  useEffect(() => {
    if (!fullNotice) return undefined;
    setShowFull(true);
    const id = setTimeout(() => setShowFull(false), SLOTS_FULL_NOTICE_MS);
    return () => clearTimeout(id);
  }, [fullNotice]);
  const keys = slots.map((_, i) => i + 1).join(' or ');
  return (
    <div className="relative flex flex-col items-end">
      <div
        key={fullNotice}
        className={`flex items-center gap-1.5 rounded-xl ${showFull ? 'slots-full-shake ring-2 ring-amber-400/80' : ''}`}
        data-testid="powerup-slots"
      >
        {slots.map((id, i) => {
          const p = POWERUPS.find((x) => x.id === id);
          const key = i + 1;
          return (
            <button
              key={key}
              type="button"
              disabled={!p}
              onClick={(e) => { blurAfterPointerClick(e); onUse(i); }}
              aria-label={p ? `Use ${p.name} (key ${key})` : `Power-up slot ${key} (empty)`}
              title={p ? `${p.name}: press ${key}` : 'Tap an orb anytime to fill'}
              className="relative flex items-center justify-center w-11 h-11 rounded-xl border text-xl whitespace-nowrap transition-colors disabled:cursor-default"
              style={p
                ? { background: `${p.color}20`, borderColor: `${p.color}70` }
                : { background: 'rgba(31,41,55,0.4)', borderColor: 'rgba(75,85,99,0.4)', borderStyle: 'dashed' }}
            >
              {p ? p.emoji : ''}
              <span className="absolute bottom-0 right-1 text-[9px] font-mono text-gray-400">{key}</span>
            </button>
          );
        })}
      </div>
      {showFull && (
        <div
          role="status"
          data-testid="slots-full-notice"
          className="absolute right-full top-1/2 -translate-y-1/2 mr-2 z-20 whitespace-nowrap rounded-md border border-amber-400/60 bg-gray-950/90 px-2 py-0.5 text-[10px] font-mono uppercase tracking-wide text-amber-200 pointer-events-none"
        >
          Slots full — press {keys}
        </div>
      )}
    </div>
  );
}

/* ─── Power-up Indicator ─── */
export function PowerUpIndicator({ powerUpId, endMs, frozen = false }) {
  const [remaining, setRemaining] = useState(0);
  const powerUp = POWERUPS.find(p => p.id === powerUpId);

  // Frozen (paused): hold the last value; endMs moves on when play resumes.
  useEffect(() => {
    if (!endMs || frozen) return;
    const tick = () => setRemaining(Math.max(0, endMs - Date.now()));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [endMs, frozen]);

  if (!powerUp || !endMs || remaining <= 0) return null;

  // A compact pill (the name from sm up) floating in the HUD; see JourneyMode.
  return (
    <div
      data-testid={`powerup-active-${powerUp.id}`}
      title={powerUp.name}
      className="flex items-center gap-1.5 h-6 px-2 rounded-full border whitespace-nowrap"
      style={{
        backgroundColor: `${powerUp.color}15`,
        borderColor: `${powerUp.color}40`,
      }}
    >
      <span className="text-sm leading-none">{powerUp.emoji}</span>
      <span className="hidden sm:inline text-xs font-mono" style={{ color: powerUp.color }}>
        {powerUp.name}
      </span>
      <span className="text-[10px] font-mono text-gray-300 tabular-nums">
        {(remaining / 1000).toFixed(0)}s
      </span>
    </div>
  );
}

/* ─── Floating Target ─── */
// Collected anytime into a free slot (tapping on :00 also counts as that
// second's hit). With all slots full it stays put and is never a miss.
// Drawn below the HUD and never past the bottom of the window (useOrbTop).
export function FloatingTarget({ target, onCollect, frozen = false }) {
  const ref = useRef(null);
  const topPx = useOrbTop(ref, target.y, { floatPx: FLOAT_PX, avoidHud: true });
  const durationMs = target.expiresAt && target.spawnTime
    ? Math.max(100, target.expiresAt - target.spawnTime)
    : 6000;

  return (
    <button
      ref={ref}
      type="button"
      data-powerup-orb={target.id}
      {...pressHandlers((e) => {
        e?.stopPropagation?.();
        replayClass(e?.currentTarget?.querySelector('[data-orb-squash]'), 'orb-squash');
        onCollect(target.id);
      })}
      aria-label={`${target.powerUp.name} orb`}
      className="orb-tap-powerup absolute z-40 rounded-full flex items-center justify-center cursor-pointer group select-none"
      style={{
        [target.side]: '4%',
        top: topPx === null ? `${target.y}%` : `${topPx}px`,
        animation: 'journey-target-float 3s ease-in-out infinite',
      }}
    >
      <OrbExpiryRing
        durationMs={durationMs}
        spawnTime={target.spawnTime}
        color={target.powerUp.color}
        frozen={frozen}
      />
      <div className="orb-pop-in pointer-events-none">
        <div data-orb-squash="" className="pointer-events-none transition-transform group-hover:scale-110">
          <div
            className="orb-core-powerup rounded-full flex items-center justify-center border-2 pointer-events-none"
            style={{
              background: `radial-gradient(circle, ${target.powerUp.color}30, ${target.powerUp.color}10)`,
              borderColor: `${target.powerUp.color}60`,
              boxShadow: `0 0 20px ${target.powerUp.color}40, 0 0 40px ${target.powerUp.color}20`,
              animation: 'journey-target-glow 2s ease-in-out infinite',
            }}
          >
            <span className="text-3xl pointer-events-none">{target.powerUp.emoji}</span>
          </div>
        </div>
      </div>
      <span
        data-orb-label=""
        className="pointer-events-none absolute top-full -mt-1 left-1/2 -translate-x-1/2 whitespace-nowrap text-[9px] font-mono opacity-60"
        style={{ color: target.powerUp.color }}
      >
        {target.powerUp.name}
      </span>
    </button>
  );
}
