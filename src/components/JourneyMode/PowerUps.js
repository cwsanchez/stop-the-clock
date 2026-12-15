import React, { useEffect, useState } from 'react';
import { POWERUPS } from '../../stores/useJourneyStore';
import { pressHandlers } from '../../utils/pressHandlers';

// Power-up UI: the active power-up pill and the floating orbs that grant one.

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

  if (!powerUp || remaining <= 0) return null;

  return (
    <div
      className="flex items-center gap-2 px-3 py-1.5 rounded-full border"
      style={{
        background: `${powerUp.color}15`,
        borderColor: `${powerUp.color}40`,
      }}
    >
      <span className="text-base">{powerUp.emoji}</span>
      <span className="text-xs font-mono" style={{ color: powerUp.color }}>
        {powerUp.name}
      </span>
      <span className="text-[10px] font-mono text-gray-400">
        {(remaining / 1000).toFixed(0)}s
      </span>
    </div>
  );
}

/* ─── Floating Target ─── */
// Collected only by a press on :00 (the store removes it then); a press off
// :00 is a miss and leaves it where it is.
export function FloatingTarget({ target, onCollect }) {
  return (
    <button
      {...pressHandlers(() => onCollect(target.id))}
      aria-label={`${target.powerUp.name} orb`}
      className="absolute z-30 flex flex-col items-center cursor-pointer group"
      style={{
        [target.side]: '4%',
        top: `${target.y}%`,
        animation: 'journey-target-float 3s ease-in-out infinite',
      }}
    >
      <div
        className="w-14 h-14 rounded-full flex items-center justify-center border-2 transition-transform group-hover:scale-110"
        style={{
          background: `radial-gradient(circle, ${target.powerUp.color}30, ${target.powerUp.color}10)`,
          borderColor: `${target.powerUp.color}60`,
          boxShadow: `0 0 20px ${target.powerUp.color}40, 0 0 40px ${target.powerUp.color}20`,
          animation: 'journey-target-glow 2s ease-in-out infinite',
        }}
      >
        <span className="text-2xl">{target.powerUp.emoji}</span>
      </div>
      <span className="text-[9px] font-mono mt-1 opacity-60" style={{ color: target.powerUp.color }}>
        {target.powerUp.name}
      </span>
    </button>
  );
}
