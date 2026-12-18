import React, { useRef } from 'react';

// SVG countdown ring around floating Journey orbs (power-up, boss, reaper).
// Depletes via CSS stroke-dashoffset over `durationMs`, shifts toward amber/red
// in the final ~30%, starts from the right offset if mounted late via negative
// animation-delay, and pauses while the run is frozen.
// Every element keeps `pointer-events-none` (PR #51 full-circle hitbox contract).
export default function OrbExpiryRing({
  durationMs,
  spawnTime,
  color = '#a855f7',
  frozen = false,
}) {
  const safeDuration = Math.max(100, durationMs || 6000);
  const initialDelayRef = useRef(null);
  if (initialDelayRef.current === null) {
    const elapsed = typeof spawnTime === 'number'
      ? Math.max(0, Math.min(Date.now() - spawnTime, safeDuration))
      : 0;
    initialDelayRef.current = -elapsed;
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      data-testid="orb-expiry-ring"
      className="pointer-events-none absolute inset-0 w-full h-full -rotate-90"
    >
      <circle
        cx="50"
        cy="50"
        r="45"
        fill="none"
        stroke="rgba(255,255,255,0.12)"
        strokeWidth="3.5"
        className="pointer-events-none"
      />
      <circle
        cx="50"
        cy="50"
        r="45"
        fill="none"
        pathLength="100"
        strokeDasharray="100"
        strokeLinecap="round"
        strokeWidth="4"
        className="pointer-events-none"
        style={{
          '--orb-ring-color': color,
          stroke: color,
          animationName: 'orb-expiry-ring',
          animationDuration: `${safeDuration}ms`,
          animationTimingFunction: 'linear',
          animationFillMode: 'forwards',
          animationDelay: `${initialDelayRef.current}ms`,
          animationPlayState: frozen ? 'paused' : 'running',
        }}
      />
    </svg>
  );
}
