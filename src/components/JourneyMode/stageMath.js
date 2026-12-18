// Pure math for the reactive stage canvas (Journey & Fever):
// beat phase, continuous energy score, 4-band tier mapping, and palette lerping.
// Kept pure with no DOM or React dependencies so it can be unit tested directly.

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function lerp(a, b, t) {
  return a + (b - a) * clamp(t, 0, 1);
}

export function lerpRgb(a, b, t) {
  const k = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

export function rgba(rgb, alpha) {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
}

// 4-band Journey palettes matching VISUAL-PLAN.md section 4.2 B:
//   1. Deep Orbit   (1.0–1.5×, Tempo 0–2)  indigo / violet
//   2. Aurora Flow  (2.0–2.5×, Tempo 3–5)  electric violet + cyan
//   3. Prism Surge  (3.0–3.5×, Tempo 6–9)  fuchsia + violet + gold
//   4. Supernova    (4.0–5.0×, Tempo 10+)  prismatic violet/cyan/gold/rose
export const JOURNEY_PALETTES = [
  {
    tier: 1,
    name: 'Deep Orbit',
    primary: [49, 46, 129],    // #312e81
    secondary: [124, 58, 237], // #7c3aed
    accent: [129, 140, 248],   // #818cf8
    glow: [99, 102, 241],      // #6366f1
  },
  {
    tier: 2,
    name: 'Aurora Flow',
    primary: [139, 92, 246],   // #8b5cf6
    secondary: [34, 211, 238], // #22d3ee
    accent: [167, 139, 250],   // #a78bfa
    glow: [56, 189, 248],      // #38bdf8
  },
  {
    tier: 3,
    name: 'Prism Surge',
    primary: [217, 70, 239],   // #d946ef
    secondary: [168, 85, 247], // #a855f7
    accent: [251, 191, 36],    // #fbbf24
    glow: [232, 121, 249],     // #e879f9
  },
  {
    tier: 4,
    name: 'Supernova',
    primary: [192, 132, 252],  // #c084fc
    secondary: [56, 189, 248], // #38bdf8
    accent: [253, 224, 71],    // #fde047
    glow: [251, 113, 133],     // #fb7185
  },
];

// 4-band Fever fire palettes (warm amber -> orange -> crimson -> neon inferno).
export const FEVER_PALETTES = [
  {
    tier: 1,
    name: 'Ember',
    primary: [154, 52, 18],    // #9a3412
    secondary: [234, 88, 12],  // #ea580c
    accent: [251, 146, 60],    // #fb923c
    glow: [249, 115, 22],      // #f97316
  },
  {
    tier: 2,
    name: 'Blaze',
    primary: [234, 88, 12],    // #ea580c
    secondary: [245, 158, 11], // #f59e0b
    accent: [251, 191, 36],    // #fbbf24
    glow: [255, 68, 0],        // #ff4400
  },
  {
    tier: 3,
    name: 'Wildfire',
    primary: [220, 38, 38],    // #dc2626
    secondary: [249, 115, 22], // #f97316
    accent: [253, 224, 71],    // #fde047
    glow: [255, 0, 68],        // #ff0044
  },
  {
    tier: 4,
    name: 'Inferno',
    primary: [255, 0, 68],     // #ff0044
    secondary: [255, 68, 0],   // #ff4400
    accent: [254, 240, 138],   // #fef08a
    glow: [255, 149, 0],       // #ff9500
  },
];

export function getPalettesForTheme(theme = 'journey') {
  return theme === 'fever' ? FEVER_PALETTES : JOURNEY_PALETTES;
}

// Maps tempo level onto [0, 1] so tier boundaries match the design table:
//   Tempo 0–2  -> [0.00, 0.25)  Band 1
//   Tempo 3–5  -> [0.25, 0.50)  Band 2
//   Tempo 6–9  -> [0.50, 0.75)  Band 3
//   Tempo 10+  -> [0.75, 1.00]  Band 4
function tempoToNorm(tempoLevel) {
  const t = Math.max(0, tempoLevel || 0);
  if (t <= 6) return (t / 6) * 0.5;
  if (t <= 10) return 0.5 + ((t - 6) / 4) * 0.25;
  return clamp(0.75 + ((t - 10) / 4) * 0.25, 0, 1);
}

// Continuous stage energy in [0, 1] combining multiplier (1..5) and tempoLevel.
export function computeStageEnergy({ multiplier = 1, tempoLevel = 0, active = true } = {}) {
  if (!active) return 0;
  const multNorm = clamp(((multiplier || 1) - 1) / 4, 0, 1);
  const tempoNorm = tempoToNorm(tempoLevel);
  const dominant = Math.max(multNorm, tempoNorm);
  const secondary = Math.min(multNorm, tempoNorm);
  return clamp(dominant + secondary * 0.08, 0, 1);
}

// Maps continuous energy [0, 1] into energy tier 1..4.
export function getEnergyTier(energy) {
  const e = clamp(energy || 0, 0, 1);
  if (e < 0.25) return 1;
  if (e < 0.5) return 2;
  if (e < 0.75) return 3;
  return 4;
}

export function getPaletteForTier(tier, theme = 'journey') {
  const palettes = getPalettesForTheme(theme);
  const idx = clamp((tier || 1) - 1, 0, palettes.length - 1);
  return palettes[idx];
}

export function clonePalette(p) {
  return {
    primary: [...p.primary],
    secondary: [...p.secondary],
    accent: [...p.accent],
    glow: [...p.glow],
  };
}

export function lerpPalette(from, to, t) {
  return {
    primary: lerpRgb(from.primary, to.primary, t),
    secondary: lerpRgb(from.secondary, to.secondary, t),
    accent: lerpRgb(from.accent, to.accent, t),
    glow: lerpRgb(from.glow, to.glow, t),
  };
}

// Beat phase in [0, 1):
//   normal:            0.0 at :00, climbing smoothly to ~1.0 before the next :00
//   forceHalfSecond:   0.0 at .50 (Phantom Lord), peaking at the half-second mark
export function getBeatPhase(elapsedMs, forceHalfSecond = false) {
  const shifted = forceHalfSecond ? (elapsedMs || 0) + 500 : (elapsedMs || 0);
  return (((shifted % 1000) + 1000) % 1000) / 1000;
}

// Beat pulse envelope in [0, 1]: peaks at 1.0 right on the beat (phase = 0)
// and decays smoothly toward 0.0 across the second.
export function getBeatPulse(phase) {
  const p = clamp(phase || 0, 0, 1);
  return Math.pow(1 - p, 3);
}

// Frame-rate independent smoothing factor targeting ~95% convergence over `durationSec`.
export function smoothFactor(dtSec, durationSec = 0.8) {
  if (dtSec <= 0) return 0;
  const tau = durationSec / 3; // 1 - e^-3 ≈ 0.95
  return 1 - Math.exp(-dtSec / tau);
}

// Static CSS gradient backdrop used when prefers-reduced-motion is enabled.
export function buildStaticBackdrop(palette, energy = 0) {
  const boost = clamp(energy, 0, 1) * 0.1;
  return [
    'radial-gradient(circle at 50% 48%, rgba(10,10,15,0.52) 0%, rgba(10,10,15,0) 44%)',
    `radial-gradient(ellipse at 20% 18%, ${rgba(palette.primary, 0.14 + boost)} 0%, transparent 60%)`,
    `radial-gradient(ellipse at 82% 84%, ${rgba(palette.secondary, 0.12 + boost)} 0%, transparent 60%)`,
    `radial-gradient(circle at 50% 48%, ${rgba(palette.glow, 0.06 + boost * 0.6)} 0%, transparent 58%)`,
  ].join(', ');
}
