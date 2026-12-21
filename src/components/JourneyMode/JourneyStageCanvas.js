import React, { useEffect, useRef, useState } from 'react';
import { getElapsedNow } from '../../stores/useTimerStore';
import { prefersReducedMotion } from '../../utils/motion';
import { subscribeStageFx, hexToRgb } from './stageFx';
import {
  clamp,
  rgba,
  computeStageEnergy,
  getEnergyTier,
  getFlowTier,
  getPaletteForTier,
  getStageTuning,
  clonePalette,
  lerpPalette,
  getBeatPhase,
  getBeatPulse,
  smoothFactor,
  buildStaticBackdrop,
} from './stageMath';
import {
  pickArenaId,
  getBossArena,
  stepArenaMix,
  easeArenaWeight,
  arenaMixTotal,
  blendArenaPalette,
  arenaEntranceWave,
  drawBossArena,
  drawArenaVignette,
  buildArenaStaticBackdrop,
} from './bossArenas';

export * from './stageMath';

const MAX_PARTICLES_DESKTOP = 80;
const MAX_PARTICLES_MOBILE = 45;
const AMBIENT_COUNT_DESKTOP = 20;
const AMBIENT_COUNT_MOBILE = 12;
const MAX_RINGS = 10;
const MAX_TRAILS = 6;
const MOBILE_BREAKPOINT = 640;

const STAMP_COLORS = {
  white: [255, 255, 255],
  indigo: [129, 140, 248],
  violet: [168, 85, 247],
  cyan: [34, 211, 238],
  emerald: [74, 222, 128],
  gold: [253, 224, 71],
  fuchsia: [232, 121, 249],
  rose: [251, 113, 133],
  fire: [255, 110, 32],
  blue: [96, 165, 250],
  mint: [110, 231, 183],
};

// Stamps used only by name (never picked as the "nearest" palette colour).
const NAMED_ONLY_STAMPS = new Set(['white', 'mint']);

const GOLD = [253, 224, 71];
const MISS_RED = [239, 68, 68];

// Where the clock sits on this stage: Classic / Weenie follow the measured
// clock (data-stage-anchor); Journey / Fever use their fixed fractions.
function stageCenterY(theme, eng, h) {
  const tuning = getStageTuning(theme);
  if (tuning.anchor && eng.anchorY !== null) return eng.anchorY;
  return h * tuning.centerY;
}

// One test id per theme ('classic-stage-canvas', …); Journey and Fever keep
// the ids they had before Classic / Weenie shared the engine.
function stageTestId(theme) {
  return `${theme === 'fever' || theme === 'classic' || theme === 'weenie' ? theme : 'journey'}-stage-canvas`;
}

function safeGet2dContext(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  // jsdom's unmocked getContext logs a noisy "Not implemented" error and returns
  // null; skip calling it in jsdom unless a test explicitly mocked getContext.
  if (
    typeof navigator !== 'undefined'
    && /jsdom/i.test(navigator.userAgent || '')
    && !canvas.getContext._isMockFunction
  ) {
    return null;
  }
  try {
    return canvas.getContext('2d');
  } catch (err) {
    return null;
  }
}

// Pre-render tiny 32x32 radial-glow stamps once so the draw loop never uses
// ctx.filter or per-particle shadowBlur.
function createGlowStamps() {
  if (typeof document === 'undefined') return null;
  const stamps = {};
  Object.entries(STAMP_COLORS).forEach(([key, rgb]) => {
    const off = document.createElement('canvas');
    off.width = 32;
    off.height = 32;
    const octx = safeGet2dContext(off);
    if (!octx || typeof octx.createRadialGradient !== 'function') return;
    const g = octx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, rgba([255, 255, 255], 0.95));
    g.addColorStop(0.28, rgba(rgb, 0.72));
    g.addColorStop(0.65, rgba(rgb, 0.2));
    g.addColorStop(1, rgba(rgb, 0));
    octx.fillStyle = g;
    octx.fillRect(0, 0, 32, 32);
    stamps[key] = off;
  });
  return Object.keys(stamps).length > 0 ? stamps : null;
}

function makeParticlePool() {
  return Array.from({ length: MAX_PARTICLES_DESKTOP }, () => ({
    active: false,
    kind: 'dust', // 'dust' | 'ember' | 'spark' | 'streak'
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    size: 4,
    life: 0,
    maxLife: 1,
    alpha: 0,
    colorKey: 'violet',
    rCol: 168,
    gCol: 85,
    bCol: 247,
    len: 0,
  }));
}

function makeRingPool() {
  return Array.from({ length: MAX_RINGS }, () => ({
    active: false,
    x: 0,
    y: 0,
    r: 0,
    startR: 0,
    endR: 120,
    life: 0,
    maxLife: 0.45,
    lineWidth: 2,
    rCol: 168,
    gCol: 85,
    bCol: 247,
    alpha: 0.6,
  }));
}

function makeTrailPool() {
  return Array.from({ length: MAX_TRAILS }, () => ({
    active: false,
    sx: 0,
    sy: 0,
    cx: 0,
    cy: 0,
    tx: 0,
    ty: 0,
    life: 0,
    maxLife: 0.3,
    rCol: 168,
    gCol: 85,
    bCol: 247,
  }));
}

function nearestStampKey(rgb, theme) {
  if (theme === 'fever') return 'fire';
  let bestKey = 'violet';
  let bestDist = Infinity;
  Object.entries(STAMP_COLORS).forEach(([key, c]) => {
    if (NAMED_ONLY_STAMPS.has(key)) return;
    const d = (c[0] - rgb[0]) ** 2 + (c[1] - rgb[1]) ** 2 + (c[2] - rgb[2]) ** 2;
    if (d < bestDist) {
      bestDist = d;
      bestKey = key;
    }
  });
  return bestKey;
}

function useReducedMotionFlag() {
  const [reduced, setReduced] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(Boolean(mq.matches));
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(sync);
      return () => mq.removeListener(sync);
    }
    return undefined;
  }, []);

  return reduced;
}

/* ═══════════════════════════════════════════
   REACTIVE STAGE CANVAS (60fps, zero per-frame React re-renders)
   Reads getElapsedNow() and latest props through a ref; subscribes to
   stageFx for transient hit/orb/life bursts. Falls back to a calm static
   gradient when prefers-reduced-motion is active.

   Shared by every mode via `theme` ('journey' | 'fever' | 'classic' |
   'weenie'; see STAGE_TUNING).
   `beat` picks what drives the pulse: 'clock' (the game clock's :00),
   'ambient' (a soft 1 s breath, e.g. Weenie's countdown) or 'off'
   (clock stopped: calm, no pulse).
   `bossIds` (Journey only): active boss ids in priority order; the first
   one with an arena (see bossArenas.js) cross-fades in under the flow look.
   ═══════════════════════════════════════════ */
export default function JourneyStageCanvas({
  multiplier = 1,
  tempoLevel = 0,
  forceHalfSecond = false,
  frozen = false,
  active = false,
  perfectStreak = 0,
  streak = 0,
  theme = 'journey',
  channel = theme,
  beat = 'clock',
  bossIds = null,
}) {
  const canvasRef = useRef(null);
  const reducedMotion = useReducedMotionFlag();
  const tuning = getStageTuning(theme);
  // Boss arenas are a Journey feature: other themes never show one.
  const arenaId = theme === 'journey' && active ? pickArenaId(bossIds) : null;

  // Kept fresh during render so the RAF loop reads live values without restarting.
  const stateRef = useRef(null);
  stateRef.current = {
    multiplier,
    tempoLevel,
    forceHalfSecond,
    frozen,
    active,
    perfectStreak,
    streak,
    theme,
    channel,
    beat,
    arenaId,
  };

  // Engine state lives strictly in refs: zero React state churn per frame.
  const engineRef = useRef(null);
  if (!engineRef.current) {
    engineRef.current = {
      width: 0,
      height: 0,
      dpr: 1,
      stamps: null,
      particles: makeParticlePool(),
      rings: makeRingPool(),
      trails: makeTrailPool(),
      ambientReady: false,
      energy: 0,
      flowLevel: 0,
      tierSwell: 0,
      tierArcAngle: 0,
      palette: clonePalette(getPaletteForTier(1, theme)),
      anchorY: null,
      prevPhase: 0,
      edgeTintAlpha: 0,
      edgeTintRgb: [239, 68, 68],
      emberTimer: 0,
      orbitAngle: 0,
      timeSec: 0,
      renderPalette: null,
      arenaMix: {},
      arenaTarget: null,
      arenaSince: 0,
    };
  }

  // Subscribe to imperative FX events (ignored while reducedMotion or paused).
  useEffect(() => {
    if (reducedMotion) return undefined;
    const eng = engineRef.current;

    const getCaps = () => {
      const mobile = eng.width > 0 && eng.width < MOBILE_BREAKPOINT;
      return {
        maxParticles: mobile ? MAX_PARTICLES_MOBILE : MAX_PARTICLES_DESKTOP,
        ambientCount: mobile ? AMBIENT_COUNT_MOBILE : AMBIENT_COUNT_DESKTOP,
      };
    };

    const allocParticle = () => {
      const { maxParticles, ambientCount } = getCaps();
      let oldestIdx = ambientCount;
      let oldestRatio = -1;
      for (let i = ambientCount; i < maxParticles; i++) {
        const p = eng.particles[i];
        if (!p.active) return p;
        const ratio = p.life / (p.maxLife || 1);
        if (ratio > oldestRatio) {
          oldestRatio = ratio;
          oldestIdx = i;
        }
      }
      return eng.particles[oldestIdx];
    };

    const allocRing = () => {
      let oldest = eng.rings[0];
      let oldestRatio = -1;
      for (let i = 0; i < MAX_RINGS; i++) {
        const r = eng.rings[i];
        if (!r.active) return r;
        const ratio = r.life / (r.maxLife || 1);
        if (ratio > oldestRatio) {
          oldestRatio = ratio;
          oldest = r;
        }
      }
      return oldest;
    };

    const allocTrail = () => {
      let oldest = eng.trails[0];
      let oldestRatio = -1;
      for (let i = 0; i < MAX_TRAILS; i++) {
        const tr = eng.trails[i];
        if (!tr.active) return tr;
        const ratio = tr.life / (tr.maxLife || 1);
        if (ratio > oldestRatio) {
          oldestRatio = ratio;
          oldest = tr;
        }
      }
      return oldest;
    };

    const spawnRing = ({ x, y, startR, endR, maxLife, lineWidth, rgb, alpha }) => {
      const r = allocRing();
      r.active = true;
      r.x = x;
      r.y = y;
      r.r = startR;
      r.startR = startR;
      r.endR = endR;
      r.life = 0;
      r.maxLife = maxLife;
      r.lineWidth = lineWidth;
      r.rCol = rgb[0];
      r.gCol = rgb[1];
      r.bCol = rgb[2];
      r.alpha = alpha;
    };

    const spawnRadialSparks = ({ cx, cy, innerR, count, speedMin, speedMax, rgb, colorKey, streak, size }) => {
      const mobile = eng.width > 0 && eng.width < MOBILE_BREAKPOINT;
      const actualCount = mobile ? Math.max(4, Math.round(count * 0.65)) : count;
      for (let i = 0; i < actualCount; i++) {
        const p = allocParticle();
        const angle = (Math.PI * 2 * i) / actualCount + (Math.random() - 0.5) * 0.25;
        const speed = speedMin + Math.random() * (speedMax - speedMin);
        p.active = true;
        p.kind = streak ? 'streak' : 'spark';
        p.x = cx + Math.cos(angle) * innerR;
        p.y = cy + Math.sin(angle) * innerR;
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed;
        p.size = size * (0.75 + Math.random() * 0.5);
        p.life = 0;
        p.maxLife = streak ? 0.36 + Math.random() * 0.22 : 0.35 + Math.random() * 0.25;
        p.alpha = streak ? 0.85 : 0.75;
        p.colorKey = colorKey;
        p.rCol = rgb[0];
        p.gCol = rgb[1];
        p.bCol = rgb[2];
        p.len = streak ? 14 + Math.random() * 14 : 0;
      }
    };

    return subscribeStageFx((event) => {
      const st = stateRef.current;
      if (!st || st.frozen || !st.active) return;
      const eventChannel = event.channel || 'journey';
      if (eventChannel !== st.channel) return;

      const w = eng.width || 400;
      const h = eng.height || 500;
      const cx = w * 0.5;
      const cy = stageCenterY(st.theme, eng, h);
      const minDim = Math.min(w, h);
      const digitClearR = Math.max(54, minDim * 0.16);
      const { fx } = getStageTuning(st.theme);
      const pal = eng.renderPalette || eng.palette;
      const flowTier = getFlowTier(st.streak);
      const diagR = Math.hypot(w, h) * 0.62;

      // Helper for Flow Tier 3+ harmonic wave ripples, exact :00 prism/gold
      // shimmer, and Tier 4 "Zone" radiant radial bursts across all modes.
      const emitFlowHitLayers = (isExactPerfect) => {
        if (flowTier < 3) return;
        const flowFx = Math.max(fx, 0.7);
        // Tier 3+: full-stage harmonic wave ripple sweeping across the canvas
        spawnRing({
          x: cx,
          y: cy,
          startR: digitClearR * 0.9,
          endR: diagR,
          maxLife: 0.85,
          lineWidth: 1.5,
          rgb: pal.secondary,
          alpha: 0.34 * flowFx,
        });
        // Tier 3+: subtle prism/gold shimmer on exact :00 hits
        if (isExactPerfect) {
          spawnRing({
            x: cx,
            y: cy,
            startR: digitClearR * 0.75,
            endR: minDim * 0.56,
            maxLife: 0.64,
            lineWidth: 1.4,
            rgb: GOLD,
            alpha: 0.34 * flowFx,
          });
          spawnRadialSparks({
            cx,
            cy,
            innerR: digitClearR,
            count: 8,
            speedMin: 110,
            speedMax: 210,
            rgb: GOLD,
            colorKey: 'gold',
            streak: false,
            size: 4.2,
          });
        }
        // Tier 4 ("Zone"): radiant radial burst + second sweeping wave
        if (flowTier >= 4) {
          spawnRing({
            x: cx,
            y: cy,
            startR: digitClearR * 0.7,
            endR: diagR * 1.12,
            maxLife: 0.96,
            lineWidth: 1.3,
            rgb: pal.accent,
            alpha: 0.26 * flowFx,
          });
          const burstRgb = isExactPerfect ? GOLD : pal.accent;
          const burstKey = isExactPerfect ? 'gold' : nearestStampKey(pal.accent, st.theme);
          spawnRadialSparks({
            cx,
            cy,
            innerR: digitClearR,
            count: Math.round(16 * flowFx),
            speedMin: 130,
            speedMax: 265,
            rgb: burstRgb,
            colorKey: burstKey,
            streak: true,
            size: 4.8,
          });
        }
      };

      // Gentle halo swell when entering a new flow tier (no jarring flash).
      if (event.type === 'tierUp') {
        eng.tierSwell = 1;
        const tierNum = event.tier || flowTier || 2;
        const swellRgb = tierNum >= 4 ? GOLD : pal.accent;
        spawnRing({
          x: cx,
          y: cy,
          startR: minDim * 0.2,
          endR: minDim * 0.58,
          maxLife: 0.78,
          lineWidth: 2.2,
          rgb: swellRgb,
          alpha: 0.42 * Math.max(fx, 0.75),
        });
        return;
      }

      // Classic: one crisp ring in the clock's colour and a few sparks.
      // Weenie Hut Jr: warm and a little bouncier; a dead-on :00 ('perfect')
      // gets the gold treatment.
      if (event.type === 'hit' && (st.theme === 'classic' || st.theme === 'weenie')) {
        const perfect = event.tier === 'perfect';
        if (st.theme === 'classic') {
          spawnRing({
            x: cx, y: cy, startR: digitClearR * 0.9, endR: minDim * 0.42,
            maxLife: 0.45, lineWidth: 1.8, rgb: pal.glow, alpha: 0.6 * fx,
          });
          spawnRing({
            x: cx, y: cy, startR: digitClearR * 0.8, endR: minDim * 0.3,
            maxLife: 0.32, lineWidth: 1.2, rgb: STAMP_COLORS.white, alpha: 0.35 * fx,
          });
          spawnRadialSparks({
            cx, cy, innerR: digitClearR, count: 8, speedMin: 80, speedMax: 160,
            rgb: pal.accent, colorKey: nearestStampKey(pal.accent, st.theme), streak: false, size: 4.5,
          });
          emitFlowHitLayers(true);
          return;
        }
        const ringRgb = perfect ? GOLD : pal.glow;
        spawnRing({
          x: cx, y: cy, startR: digitClearR * 0.85, endR: minDim * (perfect ? 0.5 : 0.4),
          maxLife: perfect ? 0.55 : 0.48, lineWidth: perfect ? 2.4 : 1.8, rgb: ringRgb, alpha: 0.62 * fx,
        });
        if (perfect) {
          spawnRing({
            x: cx, y: cy, startR: digitClearR * 0.6, endR: minDim * 0.6,
            maxLife: 0.62, lineWidth: 1.6, rgb: pal.secondary, alpha: 0.45 * fx,
          });
        }
        spawnRadialSparks({
          cx, cy, innerR: digitClearR,
          count: Math.round((perfect ? 22 : 12) * fx),
          speedMin: 90, speedMax: perfect ? 230 : 180,
          rgb: perfect ? GOLD : pal.accent,
          colorKey: perfect ? 'gold' : nearestStampKey(pal.accent, st.theme),
          streak: perfect, size: perfect ? 5 : 6,
        });
        emitFlowHitLayers(perfect);
        return;
      }

      // Classic / Weenie miss: a soft ring folding inward and a faint red edge.
      if (event.type === 'miss') {
        eng.tierSwell = 0;
        spawnRing({
          x: cx, y: cy, startR: minDim * 0.4, endR: digitClearR * 0.9,
          maxLife: 0.42, lineWidth: 1.6, rgb: MISS_RED, alpha: 0.32 * fx,
        });
        eng.edgeTintRgb = MISS_RED;
        eng.edgeTintAlpha = 0.04 + 0.12 * fx;
        return;
      }

      // New personal best / streak milestone. ('perfect' celebrations are
      // already drawn by their hit; the DOM badge names them.)
      if (event.type === 'celebrate') {
        const boost = Math.max(fx, 0.75); // celebrations still read in calm Classic
        if (event.kind === 'newBest') {
          // Rings only: the page-wide confetti already brings the particles.
          spawnRing({
            x: cx, y: cy, startR: digitClearR * 0.8, endR: minDim * 0.72,
            maxLife: 0.8, lineWidth: 3, rgb: GOLD, alpha: 0.7 * boost,
          });
          spawnRing({
            x: cx, y: cy, startR: digitClearR * 0.5, endR: minDim * 0.9,
            maxLife: 1, lineWidth: 1.8, rgb: pal.glow, alpha: 0.45 * boost,
          });
        } else if (event.kind === 'streak') {
          const major = Boolean(event.major);
          spawnRing({
            x: cx, y: cy, startR: digitClearR * 0.8, endR: minDim * (major ? 0.75 : 0.6),
            maxLife: major ? 0.85 : 0.65, lineWidth: major ? 2.8 : 2.2, rgb: pal.accent, alpha: 0.6 * boost,
          });
          if (major) {
            spawnRing({
              x: cx, y: cy, startR: digitClearR * 0.6, endR: minDim * 0.9,
              maxLife: 1, lineWidth: 1.6, rgb: GOLD, alpha: 0.45 * boost,
            });
          }
          spawnRadialSparks({
            cx, cy, innerR: digitClearR, count: Math.round((major ? 26 : 14) * boost),
            speedMin: 120, speedMax: major ? 300 : 230,
            rgb: pal.accent, colorKey: nearestStampKey(pal.accent, st.theme), streak: true, size: 5,
          });
        }
        return;
      }

      if (event.type === 'hit') {
        const tier = event.tier || 'good';
        const streak = event.perfectStreak || 0;
        if (tier === 'perfect') {
          const gold = [253, 224, 71];
          const tierRgb = st.theme === 'fever' ? eng.palette.glow : eng.palette.primary;
          spawnRing({
            x: cx,
            y: cy,
            startR: digitClearR * 0.9,
            endR: minDim * 0.48,
            maxLife: 0.48,
            lineWidth: 2.6,
            rgb: gold,
            alpha: 0.65,
          });
          spawnRing({
            x: cx,
            y: cy,
            startR: digitClearR * 0.65,
            endR: minDim * 0.58,
            maxLife: 0.58,
            lineWidth: 1.8,
            rgb: tierRgb,
            alpha: 0.48,
          });
          const streakBoost = clamp(streak, 0, 6);
          const count = 24 + streakBoost * 2; // 24–36 radial streaks
          spawnRadialSparks({
            cx,
            cy,
            innerR: digitClearR,
            count,
            speedMin: 150 + streakBoost * 16,
            speedMax: 290 + streakBoost * 24,
            rgb: gold,
            colorKey: 'gold',
            streak: true,
            size: 5,
          });
        } else if (tier === 'great') {
          const emerald = st.theme === 'fever' ? [251, 146, 60] : [74, 222, 128];
          const colorKey = st.theme === 'fever' ? 'fire' : 'emerald';
          spawnRing({
            x: cx,
            y: cy,
            startR: digitClearR * 0.9,
            endR: minDim * 0.4,
            maxLife: 0.4,
            lineWidth: 2,
            rgb: emerald,
            alpha: 0.5,
          });
          spawnRadialSparks({
            cx,
            cy,
            innerR: digitClearR,
            count: 14,
            speedMin: 95,
            speedMax: 195,
            rgb: emerald,
            colorKey,
            streak: false,
            size: 6,
          });
        } else {
          const indigo = st.theme === 'fever' ? [234, 88, 12] : [129, 140, 248];
          const colorKey = st.theme === 'fever' ? 'fire' : 'indigo';
          spawnRing({
            x: cx,
            y: cy,
            startR: digitClearR * 0.95,
            endR: minDim * 0.34,
            maxLife: 0.35,
            lineWidth: 1.5,
            rgb: indigo,
            alpha: 0.36,
          });
          spawnRadialSparks({
            cx,
            cy,
            innerR: digitClearR,
            count: 6,
            speedMin: 70,
            speedMax: 145,
            rgb: indigo,
            colorKey,
            streak: false,
            size: 5,
          });
        }
        emitFlowHitLayers(tier === 'perfect');
        return;
      }

      if (event.type === 'lifeLost') {
        eng.tierSwell = 0;
        const red = [239, 68, 68];
        spawnRing({
          x: cx,
          y: cy,
          startR: minDim * 0.46,
          endR: digitClearR * 0.85,
          maxLife: 0.38,
          lineWidth: 2,
          rgb: red,
          alpha: 0.34,
        });
        eng.edgeTintRgb = red;
        eng.edgeTintAlpha = 0.22;
        return;
      }

      if (event.type === 'shieldBroken') {
        const cyan = [56, 189, 248];
        spawnRing({
          x: cx,
          y: cy,
          startR: digitClearR * 0.75,
          endR: minDim * 0.46,
          maxLife: 0.48,
          lineWidth: 2.2,
          rgb: cyan,
          alpha: 0.48,
        });
        eng.edgeTintRgb = cyan;
        eng.edgeTintAlpha = 0.16;
        return;
      }

      if (event.type === 'orbCollect') {
        const ox = typeof event.x === 'number' ? event.x : cx;
        const oy = typeof event.y === 'number' ? event.y : cy;
        const rgb = hexToRgb(event.color, [168, 85, 247]);
        const colorKey = nearestStampKey(rgb, st.theme);

        // Burst ring sized to the orb (~64-70px visible), then 12 sparks
        // (8 on phones).
        spawnRing({
          x: ox,
          y: oy,
          startR: 20,
          endR: 76,
          maxLife: 0.32,
          lineWidth: 2.2,
          rgb,
          alpha: 0.65,
        });
        spawnRadialSparks({
          cx: ox,
          cy: oy,
          innerR: 14,
          count: 12,
          speedMin: 80,
          speedMax: 185,
          rgb,
          colorKey,
          streak: false,
          size: 5.5,
        });

        // Curved ~300 ms light trail toward power-up slots (top-right) or BossSlot (top-center).
        const defaultTarget = event.targetKind === 'powerUp'
          ? { x: w * 0.86, y: h * 0.16 }
          : { x: w * 0.5, y: h * 0.22 };
        const tx = typeof event.targetX === 'number' ? event.targetX : defaultTarget.x;
        const ty = typeof event.targetY === 'number' ? event.targetY : defaultTarget.y;
        const midX = (ox + tx) * 0.5;
        const midY = Math.min(oy, ty) - Math.max(36, Math.abs(tx - ox) * 0.22);

        const tr = allocTrail();
        tr.active = true;
        tr.sx = ox;
        tr.sy = oy;
        tr.cx = midX;
        tr.cy = midY;
        tr.tx = tx;
        tr.ty = ty;
        tr.life = 0;
        tr.maxLife = 0.3;
        tr.rCol = rgb[0];
        tr.gCol = rgb[1];
        tr.bCol = rgb[2];
      }
    });
  }, [reducedMotion]);

  // Main canvas sizing + 60fps RAF loop. Never runs under reducedMotion,
  // when frozen, when inactive, when tab is hidden, or when getContext is null.
  useEffect(() => {
    if (reducedMotion || frozen || !active) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = safeGet2dContext(canvas);
    if (!ctx) return undefined;

    const eng = engineRef.current;
    if (!eng.stamps) eng.stamps = createGlowStamps();

    const syncSize = () => {
      const parent = canvas.parentElement || canvas;
      const rect = typeof parent.getBoundingClientRect === 'function'
        ? parent.getBoundingClientRect()
        : { width: 400, height: 500 };
      const w = Math.max(1, Math.round(rect.width || 400));
      const h = Math.max(1, Math.round(rect.height || 500));
      const dpr = Math.min(window.devicePixelRatio || 1, w < MOBILE_BREAKPOINT ? 1.5 : 2);
      eng.width = w;
      eng.height = h;
      // Classic / Weenie: centre the halo on the real clock, whose position
      // in the card shifts as options / summaries come and go.
      eng.anchorY = null;
      const anchor = getStageTuning(stateRef.current.theme).anchor
        && typeof parent.querySelector === 'function'
        ? parent.querySelector('[data-stage-anchor]')
        : null;
      if (anchor && typeof anchor.getBoundingClientRect === 'function') {
        const ar = anchor.getBoundingClientRect();
        if (ar.height > 0) eng.anchorY = ar.top - (rect.top || 0) + ar.height / 2;
      }
      eng.dpr = dpr;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      if (typeof ctx.setTransform === 'function') {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      if (!eng.ambientReady) {
        for (let i = 0; i < AMBIENT_COUNT_DESKTOP; i++) {
          const p = eng.particles[i];
          p.active = true;
          p.kind = 'dust';
          p.x = Math.random() * w;
          p.y = Math.random() * h;
          p.vx = (Math.random() - 0.5) * 14;
          p.vy = -4 - Math.random() * 10;
          p.size = 3 + Math.random() * 5;
          p.alpha = 0.16 + Math.random() * 0.24;
          p.life = 0;
          p.maxLife = 1;
        }
        eng.ambientReady = true;
      }
    };

    syncSize();

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => syncSize());
      resizeObserver.observe(canvas.parentElement || canvas);
      const anchorEl = canvas.parentElement && typeof canvas.parentElement.querySelector === 'function'
        ? canvas.parentElement.querySelector('[data-stage-anchor]')
        : null;
      if (anchorEl && getStageTuning(stateRef.current.theme).anchor) resizeObserver.observe(anchorEl);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('resize', syncSize);
    }

    let rafId = null;
    let lastTs = null;

    const drawStamp = (x, y, radius, alpha, colorKey, rgb) => {
      if (alpha <= 0.005 || radius <= 0.5) return;
      const stamp = eng.stamps && eng.stamps[colorKey];
      ctx.globalAlpha = clamp(alpha, 0, 1);
      if (stamp && typeof ctx.drawImage === 'function') {
        ctx.drawImage(stamp, x - radius, y - radius, radius * 2, radius * 2);
      } else {
        ctx.fillStyle = rgba(rgb, 1);
        ctx.beginPath();
        ctx.arc(x, y, radius * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawFrame = (ts) => {
      const st = stateRef.current;
      if (!st || st.frozen || !st.active || document.visibilityState === 'hidden') {
        rafId = null;
        return;
      }

      const dt = lastTs === null ? 0.016 : clamp((ts - lastTs) / 1000, 0.001, 0.05);
      lastTs = ts;
      eng.timeSec += dt;

      const w = eng.width || 400;
      const h = eng.height || 500;
      const mobile = w < MOBILE_BREAKPOINT;
      const maxParticles = mobile ? MAX_PARTICLES_MOBILE : MAX_PARTICLES_DESKTOP;
      const ambientCount = mobile ? AMBIENT_COUNT_MOBILE : AMBIENT_COUNT_DESKTOP;
      const tuning = getStageTuning(st.theme);
      const cx = w * 0.5;
      const cy = stageCenterY(st.theme, eng, h);
      const minDim = Math.min(w, h);

      // Energy + smooth ~0.8 s palette lerp + smooth flow-tier glide
      // (rises cleanly on streak, settles gracefully back to calm on miss).
      const targetEnergy = Math.min(computeStageEnergy({
        multiplier: st.multiplier,
        tempoLevel: st.tempoLevel,
        active: st.active,
      }), tuning.maxEnergy);
      const tier = getEnergyTier(targetEnergy);
      const targetPalette = getPaletteForTier(tier, st.theme);
      const k = smoothFactor(dt, 0.8);
      eng.energy += (targetEnergy - eng.energy) * k;
      eng.palette = lerpPalette(eng.palette, targetPalette, k);

      // Boss arena cross-fade (~0.6 s in, ~0.6 s out). The arena tints the
      // flow palette rather than replacing it.
      if (st.arenaId !== eng.arenaTarget) {
        eng.arenaTarget = st.arenaId;
        eng.arenaSince = 0;
      } else {
        eng.arenaSince += dt;
      }
      eng.arenaMix = stepArenaMix(eng.arenaMix, st.arenaId, dt);
      const arenaIds = Object.keys(eng.arenaMix);
      const arenaTotal = arenaMixTotal(eng.arenaMix);
      let pal = eng.palette;
      for (let i = 0; i < arenaIds.length; i++) {
        pal = blendArenaPalette(pal, getBossArena(arenaIds[i]), easeArenaWeight(eng.arenaMix[arenaIds[i]]));
      }
      eng.renderPalette = pal;

      const targetFlowTier = st.active ? getFlowTier(st.streak) : 0;
      const flowK = smoothFactor(dt, targetFlowTier < eng.flowLevel ? 1.15 : 0.75);
      eng.flowLevel += (targetFlowTier - eng.flowLevel) * flowK;
      if (eng.flowLevel < 0.005 && targetFlowTier === 0) eng.flowLevel = 0;
      eng.tierSwell = Math.max(0, eng.tierSwell - dt * 1.15);

      const tier2Alpha = clamp(eng.flowLevel - 1, 0, 1);
      const tier3Alpha = clamp(eng.flowLevel - 2, 0, 1);
      const zoneAlpha = clamp(eng.flowLevel - 3, 0, 1);
      const swellBoost = eng.tierSwell > 0 ? Math.sin(eng.tierSwell * Math.PI) : 0;

      // Beat phase from live game clock (:00 normally, .50 during Phantom Lord).
      // 'ambient' breathes once a second at reduced strength; 'off' rests.
      let phase;
      let beatGain = 1;
      if (st.beat === 'ambient') {
        phase = eng.timeSec % 1;
        beatGain = 0.45;
      } else if (st.beat === 'off') {
        phase = 0.999;
        beatGain = 0;
      } else {
        phase = getBeatPhase(getElapsedNow(), st.forceHalfSecond);
      }
      const pulse = getBeatPulse(phase) * beatGain;
      const beatCrossed = st.beat === 'clock' && eng.prevPhase > 0.7 && phase < 0.3;
      eng.prevPhase = st.beat === 'clock' ? phase : 0;

      const streakFactor = clamp((st.perfectStreak || 0) / 8, 0, 1);
      const pulseStrength = 0.35 + eng.energy * 0.5 + streakFactor * 0.15 + tier2Alpha * 0.12;

      // Nudge ambient dust motes outward on each beat crossing; motes wake up
      // and synchronize more noticeably to the :00 beat at Flow Tier 2+.
      if (beatCrossed) {
        const beatSyncScale = eng.energy >= 0.25 ? 1 : 0.45 + 0.55 * tier2Alpha;
        const nudge = (18 + pulseStrength * 34) * beatSyncScale;
        for (let i = 0; i < ambientCount; i++) {
          const p = eng.particles[i];
          const dx = p.x - cx;
          const dy = p.y - cy;
          const dist = Math.hypot(dx, dy) || 1;
          p.vx += (dx / dist) * nudge;
          p.vy += (dy / dist) * nudge;
        }
      }

      // Spawn subtle rising embers at Tier 3+ (Journey) or Fever >= 2x.
      // Classic / Weenie stay ember-free to keep the stage uncluttered.
      let emberRate = 0;
      if (st.theme === 'fever') {
        emberRate = st.multiplier >= 1.5 ? 0.18 - eng.energy * 0.1 : 0;
      } else if (st.theme === 'journey') {
        emberRate = eng.energy >= 0.45 ? 0.24 - (eng.energy - 0.45) * 0.2 : 0;
      }
      if (emberRate > 0) {
        eng.emberTimer += dt;
        if (eng.emberTimer >= emberRate) {
          eng.emberTimer = 0;
          for (let i = ambientCount; i < maxParticles; i++) {
            const p = eng.particles[i];
            if (!p.active) {
              p.active = true;
              p.kind = 'ember';
              // Frame left/right outer thirds so embers stay clear of clock digits.
              const side = Math.random() < 0.5 ? Math.random() * 0.3 : 0.7 + Math.random() * 0.3;
              p.x = side * w;
              p.y = h + 6;
              p.vx = (Math.random() - 0.5) * 20;
              p.vy = -(45 + Math.random() * 55 + eng.energy * 35);
              p.size = 4 + Math.random() * 4.5;
              p.life = 0;
              p.maxLife = 1.6 + Math.random() * 1.1;
              p.alpha = 0.42;
              p.colorKey = st.theme === 'fever' ? 'fire' : (Math.random() < 0.4 ? 'gold' : 'fuchsia');
              const c = STAMP_COLORS[p.colorKey] || pal.accent;
              p.rCol = c[0];
              p.gCol = c[1];
              p.bCol = c[2];
              break;
            }
          }
        }
      }

      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;

      // 1. Soft atmospheric corner washes (keeps overall luminance low & readable)
      if (typeof ctx.createRadialGradient === 'function') {
        const g1 = ctx.createRadialGradient(w * 0.18, h * 0.18, 0, w * 0.18, h * 0.18, minDim * 0.75);
        g1.addColorStop(0, rgba(pal.primary, (0.1 + eng.energy * 0.08 + pulse * 0.03) * tuning.glow));
        g1.addColorStop(1, rgba(pal.primary, 0));
        ctx.fillStyle = g1;
        ctx.fillRect(0, 0, w, h);

        const g2 = ctx.createRadialGradient(w * 0.84, h * 0.84, 0, w * 0.84, h * 0.84, minDim * 0.75);
        g2.addColorStop(0, rgba(pal.secondary, (0.08 + eng.energy * 0.07 + pulse * 0.025) * tuning.glow));
        g2.addColorStop(1, rgba(pal.secondary, 0));
        ctx.fillStyle = g2;
        ctx.fillRect(0, 0, w, h);
      }

      // 1b. Boss arena motif (Journey only), cross-faded by weight.
      if (arenaIds.length > 0) {
        const arenaFrame = {
          w, h, cx, cy, minDim, mobile,
          t: eng.timeSec,
          pulse,
          phase,
          weight: 0,
          chain: clamp((st.streak || 0) / 12, 0, 1),
          // Whole beats so far (the Pendulum swings to alternate sides).
          beat: st.beat === 'clock'
            ? Math.floor(((getElapsedNow() || 0) + (st.forceHalfSecond ? 500 : 0)) / 1000)
            : Math.floor(eng.timeSec),
          drawStamp,
        };
        ctx.save();
        for (let i = 0; i < arenaIds.length; i++) {
          arenaFrame.weight = easeArenaWeight(eng.arenaMix[arenaIds[i]]);
          drawArenaVignette(ctx, getBossArena(arenaIds[i]), arenaFrame);
        }
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < arenaIds.length; i++) {
          arenaFrame.weight = easeArenaWeight(eng.arenaMix[arenaIds[i]]);
          drawBossArena(ctx, arenaIds[i], arenaFrame);
        }
        // Entrance wave sweeping out when a boss arrives.
        const wave = st.arenaId ? arenaEntranceWave(eng.arenaSince) : null;
        const waveArena = wave ? getBossArena(st.arenaId) : null;
        if (waveArena) {
          ctx.globalAlpha = 1;
          ctx.strokeStyle = rgba(waveArena.primary, wave.alpha);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.hypot(w, h) * wave.radius, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 2. Aurora Flow (energy >= 0.18 or Flow Tier 4 "Zone"):
      // dual flowing sine ribbons framing top/bottom edges in the mode's palette.
      const energyRibbon = eng.energy >= 0.18 && tuning.aurora
        ? clamp((eng.energy - 0.18) / 0.25, 0, 1)
        : 0;
      const ribbonStrength = Math.max(energyRibbon, zoneAlpha * 0.92);
      if (ribbonStrength > 0.01) {
        const ribbonAlpha = ribbonStrength * (0.14 + pulse * 0.08) * Math.max(tuning.glow, 0.75);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineWidth = 1.6 + zoneAlpha * 0.4;
        const steps = mobile ? 20 : 32;
        const bandCount = zoneAlpha > 0.05 ? 3 : 2;
        for (let band = 0; band < bandCount; band++) {
          const baseY = band === 0 ? h * 0.11 : band === 1 ? h * 0.89 : h * 0.16;
          const amp = (10 + Math.max(eng.energy, zoneAlpha * 0.8) * 10) * (1 + pulse * 0.25);
          const speed = band === 0 ? 1.15 : band === 1 ? -0.95 : 0.72;
          const bandCol = band === 0 ? pal.secondary : band === 1 ? pal.primary : pal.accent;
          const bandAlpha = band === 2 ? ribbonAlpha * zoneAlpha * 0.55 : ribbonAlpha;
          ctx.strokeStyle = rgba(bandCol, bandAlpha);
          ctx.beginPath();
          for (let s = 0; s <= steps; s++) {
            const u = s / steps;
            const x = u * w;
            const y = baseY
              + Math.sin(u * Math.PI * 2.5 + eng.timeSec * speed + band * 1.4) * amp
              + Math.cos(u * Math.PI * 1.2 - eng.timeSec * 0.6) * (amp * 0.45);
            if (s === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      // 3. Tier 3+ Prism Surge: concentric geometric pulse rings behind the clock
      if (eng.energy >= 0.42) {
        const prismAlpha = clamp((eng.energy - 0.42) / 0.25, 0, 1);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 2; i++) {
          const r = minDim * (0.28 + i * 0.11) + pulse * (10 + i * 6) * pulseStrength;
          ctx.strokeStyle = rgba(i === 0 ? pal.accent : pal.primary, prismAlpha * (0.08 + pulse * 0.09));
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 4. Beat-synced luminous halo / expanding beat ring + Flow Tier orbital arcs
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const baseR = minDim * 0.22;
      // Weenie's `bounce` adds a small damped wobble after each beat.
      const wobble = tuning.bounce
        ? tuning.bounce * 0.05 * Math.sin(phase * Math.PI * 4) * (1 - phase) * (1 - phase) * beatGain
        : 0;
      const haloR = baseR * (1 + 0.12 * pulse * pulseStrength + wobble + 0.09 * swellBoost);
      ctx.strokeStyle = rgba(pal.glow, (0.11 + pulse * 0.17 * pulseStrength + swellBoost * 0.18) * tuning.glow);
      ctx.lineWidth = 1.6 + pulse * 1.6 + swellBoost * 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
      ctx.stroke();

      // Flow Tier 2+: subtle orbital light arcs wake up around the clock halo
      if (tier2Alpha > 0.01) {
        eng.tierArcAngle += dt * (0.45 + 0.18 * eng.flowLevel);
        const arcR = baseR * (1.16 + 0.06 * pulse + 0.06 * swellBoost);
        const arcSpan = 0.56 + tier3Alpha * 0.14;
        ctx.lineCap = 'round';
        ctx.lineWidth = 1.5 + pulse * 0.5;
        ctx.strokeStyle = rgba(pal.accent, tier2Alpha * (0.16 + pulse * 0.14 + swellBoost * 0.1) * tuning.glow);
        for (let i = 0; i < 2; i++) {
          const a0 = eng.tierArcAngle + i * Math.PI;
          ctx.beginPath();
          ctx.arc(cx, cy, arcR, a0, a0 + arcSpan);
          ctx.stroke();
        }
        // Flow Tier 3+: delicate counter-rotating outer harmonic arcs
        if (tier3Alpha > 0.01) {
          const outerR = baseR * (1.33 + 0.08 * pulse);
          ctx.lineWidth = 1.15;
          ctx.strokeStyle = rgba(pal.secondary, tier3Alpha * (0.12 + pulse * 0.11) * tuning.glow);
          for (let i = 0; i < 2; i++) {
            const a0 = -eng.tierArcAngle * 0.72 + Math.PI * 0.5 + i * Math.PI;
            ctx.beginPath();
            ctx.arc(cx, cy, outerR, a0, a0 + 0.42);
            ctx.stroke();
          }
        }
      }

      // Expanding beat wave (fades cleanly across the beat)
      const waveT = clamp(phase / 0.72, 0, 1);
      if (waveT < 1 && beatGain > 0) {
        const waveR = baseR * (1 + waveT * 0.52);
        const waveAlpha = (1 - waveT) * (1 - waveT) * (0.08 + eng.energy * 0.14) * beatGain;
        ctx.strokeStyle = rgba(pal.secondary, waveAlpha);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(cx, cy, waveR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Tier 4 Supernova: delayed beat echo + orbiting light motes around the periphery
      if (eng.energy >= 0.7) {
        const superAlpha = clamp((eng.energy - 0.7) / 0.2, 0, 1);
        const echoPhase = ((phase - 0.14) + 1) % 1;
        const echoT = clamp(echoPhase / 0.65, 0, 1);
        if (echoT < 1) {
          const echoR = baseR * (1.06 + echoT * 0.62);
          ctx.strokeStyle = rgba(pal.accent, superAlpha * (1 - echoT) * (1 - echoT) * 0.14);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(cx, cy, echoR, 0, Math.PI * 2);
          ctx.stroke();
        }
        eng.orbitAngle += dt * (0.55 + eng.energy * 0.45);
        const orbitCount = mobile ? 4 : 6;
        const rx = w * 0.4;
        const ry = h * 0.36;
        for (let i = 0; i < orbitCount; i++) {
          const a = eng.orbitAngle + (Math.PI * 2 * i) / orbitCount;
          const ox = cx + Math.cos(a) * rx;
          const oy = cy + Math.sin(a) * ry;
          const key = st.theme === 'fever'
            ? 'fire'
            : (i % 3 === 0 ? 'gold' : i % 3 === 1 ? 'cyan' : 'rose');
          drawStamp(ox, oy, 7 + pulse * 3, superAlpha * 0.45, key, pal.accent);
        }
      }
      ctx.restore();

      // 5. Soft dark radial "clarity halo" behind the clock so centiseconds stay crisp
      if (typeof ctx.createRadialGradient === 'function') {
        const clarityR = Math.min(w * 0.36, 190);
        const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, clarityR);
        // A touch darker while an arena is up, so the digits stay crisp.
        cg.addColorStop(0, `rgba(10,10,15,${0.52 + arenaTotal * 0.1})`);
        cg.addColorStop(0.65, `rgba(10,10,15,${0.22 + arenaTotal * 0.06})`);
        cg.addColorStop(1, 'rgba(10,10,15,0)');
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(cx, cy, clarityR, 0, Math.PI * 2);
        ctx.fill();
      }

      // 6. Shockwave rings (max 6)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < MAX_RINGS; i++) {
        const r = eng.rings[i];
        if (!r.active) continue;
        r.life += dt;
        if (r.life >= r.maxLife) {
          r.active = false;
          continue;
        }
        const t = r.life / r.maxLife;
        const eased = 1 - (1 - t) * (1 - t);
        r.r = r.startR + (r.endR - r.startR) * eased;
        const alpha = r.alpha * (1 - t);
        ctx.strokeStyle = rgba([r.rCol, r.gCol, r.bCol], alpha);
        ctx.lineWidth = r.lineWidth * (1 - t * 0.45);
        ctx.beginPath();
        ctx.arc(r.x, r.y, Math.max(1, r.r), 0, Math.PI * 2);
        ctx.stroke();
      }

      // 7. Curved orb-collect light trails (~300 ms)
      for (let i = 0; i < MAX_TRAILS; i++) {
        const tr = eng.trails[i];
        if (!tr.active) continue;
        tr.life += dt;
        if (tr.life >= tr.maxLife) {
          tr.active = false;
          continue;
        }
        const headT = clamp(tr.life / tr.maxLife, 0, 1);
        const tailT = clamp(headT - 0.38, 0, 1);
        const segs = 6;
        const rgb = [tr.rCol, tr.gCol, tr.bCol];
        ctx.lineCap = 'round';
        for (let s = 0; s < segs; s++) {
          const u0 = tailT + ((headT - tailT) * s) / segs;
          const u1 = tailT + ((headT - tailT) * (s + 1)) / segs;
          const inv0 = 1 - u0;
          const inv1 = 1 - u1;
          const x0 = inv0 * inv0 * tr.sx + 2 * inv0 * u0 * tr.cx + u0 * u0 * tr.tx;
          const y0 = inv0 * inv0 * tr.sy + 2 * inv0 * u0 * tr.cy + u0 * u0 * tr.ty;
          const x1 = inv1 * inv1 * tr.sx + 2 * inv1 * u1 * tr.cx + u1 * u1 * tr.tx;
          const y1 = inv1 * inv1 * tr.sy + 2 * inv1 * u1 * tr.cy + u1 * u1 * tr.ty;
          const frac = (s + 1) / segs;
          ctx.strokeStyle = rgba(rgb, frac * (1 - headT * 0.35) * 0.8);
          ctx.lineWidth = 1.2 + frac * 2.6;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
        const invH = 1 - headT;
        const hx = invH * invH * tr.sx + 2 * invH * headT * tr.cx + headT * headT * tr.tx;
        const hy = invH * invH * tr.sy + 2 * invH * headT * tr.cy + headT * headT * tr.ty;
        drawStamp(hx, hy, 10, (1 - headT * 0.4) * 0.85, 'white', rgb);
      }

      // 8. Particle pool (ambient dust + embers + hit sparks + PERFECT radial streaks)
      const dustKey = nearestStampKey(pal.accent, st.theme);
      for (let i = 0; i < maxParticles; i++) {
        const p = eng.particles[i];
        if (!p.active) continue;

        if (p.kind === 'dust') {
          if (i >= ambientCount) continue;
          // Dampen outward beat nudge smoothly back toward gentle drift
          p.vx *= Math.pow(0.25, dt);
          p.vy = p.vy * Math.pow(0.35, dt) - (4 + eng.energy * 10) * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.x < -10) p.x = w + 10;
          if (p.x > w + 10) p.x = -10;
          if (p.y < -10) p.y = h + 10;
          if (p.y > h + 10) p.y = -10;

          // Keep dust soft near the central clock digits; synchronize pulse at Flow Tier 2+
          const distToCenter = Math.hypot(p.x - cx, p.y - cy);
          const centerAtten = clamp(distToCenter / (minDim * 0.24), 0.2, 1);
          const motePulse = pulse * (0.18 + 0.34 * tier2Alpha);
          const a = p.alpha * centerAtten * (0.7 + eng.energy * 0.4 + motePulse);
          drawStamp(p.x, p.y, p.size * (1 + motePulse * 0.75), a, dustKey, pal.accent);
        } else {
          p.life += dt;
          if (p.life >= p.maxLife) {
            p.active = false;
            continue;
          }
          const t = p.life / p.maxLife;
          if (p.kind === 'spark' || p.kind === 'streak') {
            p.vx *= Math.pow(0.18, dt);
            p.vy *= Math.pow(0.18, dt);
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          const a = p.alpha * (1 - t);

          if (p.kind === 'streak') {
            const speed = Math.hypot(p.vx, p.vy) || 1;
            const nx = p.vx / speed;
            const ny = p.vy / speed;
            const tailLen = p.len * (1 - t * 0.4);
            ctx.globalAlpha = clamp(a, 0, 1);
            ctx.strokeStyle = rgba([p.rCol, p.gCol, p.bCol], 0.9);
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - nx * tailLen, p.y - ny * tailLen);
            ctx.stroke();
            drawStamp(p.x, p.y, p.size, a * 0.8, p.colorKey, [p.rCol, p.gCol, p.bCol]);
          } else {
            drawStamp(p.x, p.y, p.size * (1 - t * 0.35), a, p.colorKey, [p.rCol, p.gCol, p.bCol]);
          }
        }
      }
      ctx.restore();

      // 9. Brief edge tint on lifeLost / shieldBroken (no shake)
      if (eng.edgeTintAlpha > 0.005) {
        eng.edgeTintAlpha = Math.max(0, eng.edgeTintAlpha - dt * 0.65);
        if (typeof ctx.createRadialGradient === 'function') {
          const eg = ctx.createRadialGradient(cx, cy, minDim * 0.28, cx, cy, Math.max(w, h) * 0.72);
          eg.addColorStop(0, rgba(eng.edgeTintRgb, 0));
          eg.addColorStop(1, rgba(eng.edgeTintRgb, eng.edgeTintAlpha));
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = 1;
          ctx.fillStyle = eg;
          ctx.fillRect(0, 0, w, h);
        }
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    const startLoop = () => {
      if (rafId !== null || document.visibilityState === 'hidden') return;
      lastTs = null;
      rafId = window.requestAnimationFrame(drawFrame);
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stopLoop();
      else startLoop();
    };

    document.addEventListener('visibilitychange', onVisibility);
    startLoop();

    return () => {
      stopLoop();
      // Going inactive hands over to the static CSS backdrop: drop the last
      // live frame so it isn't left frozen on top. (A Journey pause keeps it.)
      if (!stateRef.current || !stateRef.current.active) ctx.clearRect(0, 0, eng.width || 0, eng.height || 0);
      document.removeEventListener('visibilitychange', onVisibility);
      if (resizeObserver) resizeObserver.disconnect();
      else if (typeof window !== 'undefined') window.removeEventListener('resize', syncSize);
    };
  }, [reducedMotion, frozen, active]);

  // Static gradient reflecting current energy tier when reduced motion is active
  // (also serves as a calm backdrop while inactive: Fever before a run,
  // Classic / Weenie while idle).
  const energy = Math.min(computeStageEnergy({ multiplier, tempoLevel, active }), tuning.maxEnergy);
  const tier = getEnergyTier(energy);
  const flowTier = active ? getFlowTier(streak) : 0;
  const staticPalette = getPaletteForTier(tier, theme);
  const showStaticBackdrop = reducedMotion || !active;
  const arena = getBossArena(arenaId);
  let staticStyle;
  if (showStaticBackdrop && arena) {
    // Reduced motion: a calm static gradient in the boss's colours.
    staticStyle = {
      backgroundColor: rgba(arena.primary, 0.06),
      backgroundImage: buildArenaStaticBackdrop(arena, staticPalette),
    };
  } else if (showStaticBackdrop) {
    staticStyle = {
      backgroundColor: rgba(staticPalette.primary, 0.08),
      backgroundImage: buildStaticBackdrop(staticPalette, active ? energy : 0),
    };
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid={stageTestId(theme)}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-backdrop={showStaticBackdrop ? 'static' : 'live'}
      data-energy-tier={tier}
      data-flow-tier={flowTier}
      data-boss-arena={arenaId || 'none'}
      className="absolute inset-0 w-full h-full pointer-events-none rounded-3xl z-0"
      style={staticStyle}
    />
  );
}
