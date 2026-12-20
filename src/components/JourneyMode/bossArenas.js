// Journey boss arenas: one signature ambient motif + colour accent per boss,
// drawn on the reactive stage canvas underneath the Slice 4 flow layers.
//
// Pure and DOM-free (renderers only touch the 2D context they are handed),
// so configs, cross-fade math and every renderer are unit tested directly.
// Every motif is stateless: particle positions are a function of time and
// index, so there is no extra pool, no per-frame allocation beyond the
// gradients the stage already makes, and no shadowBlur / ctx.filter.
import { clamp, lerpRgb, rgba } from './stageMath';

// Cross-fade length when a boss arrives / leaves (seconds).
export const ARENA_FADE_SEC = 0.6;

// How far the stage palette is tinted toward the arena (the flow look stays
// underneath: tint, never replace).
export const ARENA_TINT_STRENGTH = 0.55;

// Hard ceiling for any single arena stroke / stamp alpha, and the radius
// (fraction of min(w, h)) around the clock inside which motifs fade out.
export const ARENA_MAX_ALPHA = 0.35;
export const ARENA_CENTER_CLEAR = 0.24;

export const BOSS_ARENAS = {
  sentinel: {
    id: 'sentinel',
    name: 'The Sentinel',
    motif: 'irisArcs',
    primary: [168, 85, 247], // royal violet #a855f7
    secondary: [99, 102, 241], // electric indigo #6366f1
    accent: [196, 181, 253], // #c4b5fd
    stamp: 'violet',
  },
  bucky: {
    id: 'bucky',
    name: 'Bucky',
    motif: 'fireflies',
    primary: [16, 185, 129], // emerald #10b981
    secondary: [52, 211, 153], // mint #34d399
    accent: [167, 243, 208], // #a7f3d0
    stamp: 'emerald',
  },
  golem: {
    id: 'golem',
    name: 'Stone Golem',
    motif: 'monolith',
    primary: [245, 158, 11], // molten amber #f59e0b
    secondary: [253, 224, 71], // warm gold #fde047
    accent: [252, 211, 77], // #fcd34d
    stamp: 'gold',
  },
  dragon: {
    id: 'dragon',
    name: 'Chrono Dragon',
    motif: 'emberStreaks',
    primary: [239, 68, 68], // crimson #ef4444
    secondary: [251, 146, 60], // fiery orange #fb923c
    accent: [254, 215, 170], // #fed7aa
    stamp: 'fire',
  },
  pendulum: {
    id: 'pendulum',
    name: 'Pendulum',
    motif: 'pendulumArc',
    primary: [96, 165, 250], // clockwork blue #60a5fa
    secondary: [251, 191, 36], // brass #fbbf24
    accent: [191, 219, 254], // #bfdbfe
    stamp: 'blue',
  },
  veiled: {
    id: 'veiled',
    name: 'Veiled Clock',
    motif: 'veilRings',
    primary: [165, 180, 252], // misty lavender #a5b4fc
    secondary: [203, 213, 225], // fog slate #cbd5e1
    accent: [224, 231, 255], // #e0e7ff
    stamp: 'indigo',
  },
  phantomLord: {
    id: 'phantomLord',
    name: 'Phantom Lord',
    motif: 'prismWaves',
    primary: [232, 121, 249], // iridescent fuchsia #e879f9
    secondary: [56, 189, 248], // cyan #38bdf8
    accent: [240, 171, 252], // #f0abfc
    stamp: 'fuchsia',
  },
  lichKing: {
    id: 'lichKing',
    name: 'Lich King',
    motif: 'auroraCurtains',
    primary: [110, 231, 183], // ghostly mint #6ee7b7
    secondary: [45, 212, 191], // frost teal #2dd4bf
    accent: [204, 251, 241], // #ccfbf1
    stamp: 'mint',
  },
  soulReaper: {
    id: 'soulReaper',
    name: 'Soul Reaper',
    motif: 'eclipseAsh',
    primary: [248, 113, 113], // crimson #f87171
    secondary: [127, 29, 29], // deep blood #7f1d1d
    accent: [254, 202, 202], // #fecaca
    obsidian: [8, 4, 6],
    stamp: 'rose',
  },
};

export const BOSS_ARENA_IDS = Object.keys(BOSS_ARENAS);

export function getBossArena(id) {
  if (typeof id !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(BOSS_ARENAS, id) ? BOSS_ARENAS[id] : null;
}

// The arena to show for a list of boss ids in priority order (Journey passes
// the special boss first, then the mini-boss). Unknown / empty -> null.
export function pickArenaId(bossIds) {
  const list = Array.isArray(bossIds) ? bossIds : [bossIds];
  for (let i = 0; i < list.length; i++) {
    if (getBossArena(list[i])) return list[i];
  }
  return null;
}

// Advances arena weights one frame toward `targetId` (linear, so a full
// fade takes exactly `fadeSec`). Fading-out arenas drop out at 0. Returns a
// new object; the input is not mutated.
export function stepArenaMix(mix, targetId, dt, fadeSec = ARENA_FADE_SEC) {
  const target = getBossArena(targetId) ? targetId : null;
  const step = fadeSec > 0 ? Math.max(0, dt || 0) / fadeSec : 1;
  const next = {};
  const prev = mix || {};
  Object.keys(prev).forEach((id) => {
    if (id === target) return;
    const w = clamp((prev[id] || 0) - step, 0, 1);
    if (w > 0) next[id] = w;
  });
  if (target) next[target] = clamp((prev[target] || 0) + step, 0, 1);
  return next;
}

// Smoothstep so the linear weight reads as a soft dissolve.
export function easeArenaWeight(w) {
  const t = clamp(w || 0, 0, 1);
  return t * t * (3 - 2 * t);
}

// Total visible arena weight (clamped to 1).
export function arenaMixTotal(mix) {
  if (!mix) return 0;
  return clamp(Object.keys(mix).reduce((sum, id) => sum + easeArenaWeight(mix[id]), 0), 0, 1);
}

// Tints a stage palette toward the arena. weight 0 -> the palette unchanged.
export function blendArenaPalette(palette, arena, weight, strength = ARENA_TINT_STRENGTH) {
  if (!arena || !(weight > 0)) return palette;
  const k = clamp(weight, 0, 1) * strength;
  return {
    primary: lerpRgb(palette.primary, arena.primary, k),
    secondary: lerpRgb(palette.secondary, arena.secondary, k),
    accent: lerpRgb(palette.accent, arena.accent, k),
    glow: lerpRgb(palette.glow, arena.primary, k),
  };
}

// Alpha falloff near the clock: 0 at the centre, full by the clear radius,
// always within the arena ceiling.
export function centerSafeAlpha(alpha, dist, minDim) {
  const clearR = Math.max(1, minDim * ARENA_CENTER_CLEAR);
  const falloff = clamp((dist - clearR * 0.55) / (clearR * 0.45), 0, 1);
  return clamp(alpha, 0, ARENA_MAX_ALPHA) * falloff;
}

// Entrance wave for the first second after a boss arrives:
// { radius (fraction of the stage diagonal), alpha } or null once done.
export function arenaEntranceWave(sinceSec) {
  if (!(sinceSec >= 0) || sinceSec >= 1) return null;
  const t = sinceSec;
  return { radius: 0.18 + (1 - (1 - t) * (1 - t)) * 0.5, alpha: 0.3 * (1 - t) * (1 - t) };
}

// Deterministic pseudo-random in [0, 1) for particle index `i` and salt `s`.
export function arenaHash(i, s = 0) {
  const x = Math.sin((i + 1) * 12.9898 + s * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

// Particle budget per motif (mobile is smaller).
export function arenaParticleCount(motif, mobile) {
  const counts = {
    fireflies: [14, 8],
    emberStreaks: [10, 6],
    eclipseAsh: [16, 9],
    veilRings: [12, 7],
  };
  const c = counts[motif];
  if (!c) return 0;
  return mobile ? c[1] : c[0];
}

/* ─── Renderers ───────────────────────────────────────────────
   Each takes (ctx, arena, f) where f is the frame:
     { w, h, cx, cy, minDim, t, pulse, phase, weight, mobile, chain, drawStamp }
   `weight` is the eased cross-fade weight; `chain` in [0, 1] tightens the
   Sentinel's iris; `beat` (optional) counts whole beats so the Pendulum
   swings to alternate sides on each one; `drawStamp(x, y, r, alpha, key, rgb)` reuses the stage's
   pre-rendered glow stamps. Callers set 'lighter' compositing. */

function strokeArc(ctx, x, y, r, a0, a1) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1, r), a0, a1);
  ctx.stroke();
}

function drawIrisArcs(ctx, arena, f) {
  const { cx, cy, minDim, t, pulse, weight } = f;
  const tighten = 1 - clamp(f.chain || 0, 0, 1) * 0.12;
  ctx.lineCap = 'round';
  for (let ring = 0; ring < 3; ring++) {
    const r = minDim * (0.3 + ring * 0.085) * tighten * (1 + pulse * 0.02);
    const dir = ring % 2 === 0 ? 1 : -1;
    const spin = t * (0.18 + ring * 0.06) * dir;
    const segs = 4 + ring * 2;
    const span = (Math.PI * 2) / segs;
    ctx.lineWidth = 1.6 - ring * 0.3;
    ctx.strokeStyle = rgba(ring === 1 ? arena.secondary : arena.primary,
      clamp((0.16 - ring * 0.035 + pulse * 0.08) * weight, 0, ARENA_MAX_ALPHA));
    for (let s = 0; s < segs; s++) {
      const a0 = spin + s * span;
      strokeArc(ctx, cx, cy, r, a0, a0 + span * 0.62);
    }
  }
}

function drawFireflies(ctx, arena, f) {
  const { w, h, cx, cy, minDim, t, pulse, weight, mobile } = f;
  // Forest aurora: two soft waves sweeping along the bottom edge.
  const steps = mobile ? 18 : 28;
  ctx.lineWidth = 2;
  for (let band = 0; band < 2; band++) {
    ctx.strokeStyle = rgba(band === 0 ? arena.primary : arena.secondary, clamp((0.12 + pulse * 0.04) * weight, 0, ARENA_MAX_ALPHA));
    ctx.beginPath();
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const y = h * (0.86 + band * 0.05) + Math.sin(u * Math.PI * 2 + t * (0.7 + band * 0.3) + band) * (10 + band * 4);
      if (s === 0) ctx.moveTo(u * w, y);
      else ctx.lineTo(u * w, y);
    }
    ctx.stroke();
  }
  // Rising fireflies with a gentle sway and flicker.
  const n = arenaParticleCount('fireflies', mobile);
  for (let i = 0; i < n; i++) {
    const speed = 0.05 + arenaHash(i, 1) * 0.06;
    const life = (t * speed + arenaHash(i, 2)) % 1;
    const x = arenaHash(i, 3) * w + Math.sin(t * 0.9 + i) * 14;
    const y = h + 10 - life * (h + 20);
    const flicker = 0.55 + 0.45 * Math.sin(t * (2 + arenaHash(i, 4) * 2) + i * 1.7);
    const edgeFade = Math.sin(life * Math.PI);
    const a = centerSafeAlpha((0.32 + pulse * 0.1) * flicker * edgeFade * weight, Math.hypot(x - cx, y - cy), minDim);
    f.drawStamp(x, y, 4 + arenaHash(i, 5) * 3, a, i % 3 === 0 ? 'mint' : arena.stamp, arena.primary);
  }
}

function drawMonolith(ctx, arena, f) {
  const { w, h, cx, cy, minDim, pulse, weight } = f;
  const thump = pulse * pulse; // heavy, short beat
  const far = Math.hypot(w, h) * 0.6;
  for (let hex = 0; hex < 2; hex++) {
    const r = minDim * (0.34 + hex * 0.14) * (1 + thump * 0.03);
    ctx.lineWidth = hex === 0 ? 1.8 : 1.2;
    ctx.strokeStyle = rgba(hex === 0 ? arena.primary : arena.secondary,
      clamp((0.12 - hex * 0.03 + thump * 0.16) * weight, 0, ARENA_MAX_ALPHA));
    ctx.beginPath();
    for (let v = 0; v <= 6; v++) {
      const a = Math.PI / 6 + (v * Math.PI) / 3;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (v === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Pulse lines from the outer hexagon's vertices toward the edges.
  const r0 = minDim * 0.48;
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = rgba(arena.accent, clamp((0.05 + thump * 0.2) * weight, 0, ARENA_MAX_ALPHA));
  ctx.beginPath();
  for (let v = 0; v < 6; v++) {
    const a = Math.PI / 6 + (v * Math.PI) / 3;
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * far, cy + Math.sin(a) * far);
  }
  ctx.stroke();
}

function drawEmberStreaks(ctx, arena, f) {
  const { w, h, cx, cy, minDim, t, pulse, weight, mobile } = f;
  const n = arenaParticleCount('emberStreaks', mobile);
  const stopR = minDim * 0.3;
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < n; i++) {
    // Start on a corner-ish point of the edge, fly diagonally toward centre.
    const corner = i % 4;
    const sx = (corner % 2 === 0 ? 0 : w) + (arenaHash(i, 1) - 0.5) * w * 0.5;
    const sy = (corner < 2 ? 0 : h) + (arenaHash(i, 2) - 0.5) * h * 0.3;
    const dx = cx - sx;
    const dy = cy - sy;
    const dist = Math.hypot(dx, dy) || 1;
    const travel = Math.max(0, dist - stopR);
    const life = (t * (0.45 + arenaHash(i, 3) * 0.35) + arenaHash(i, 4)) % 1;
    const nx = dx / dist;
    const ny = dy / dist;
    const hx = sx + nx * travel * life;
    const hy = sy + ny * travel * life;
    const len = 16 + arenaHash(i, 5) * 18;
    const a = clamp((0.3 + pulse * 0.1) * Math.sin(life * Math.PI) * weight, 0, ARENA_MAX_ALPHA);
    ctx.strokeStyle = rgba(i % 2 === 0 ? arena.primary : arena.secondary, a);
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx - nx * len, hy - ny * len);
    ctx.stroke();
    f.drawStamp(hx, hy, 4, a * 0.9, arena.stamp, arena.secondary);
  }
  // Urgent crimson rim pulse.
  if (typeof ctx.createRadialGradient === 'function') {
    const g = ctx.createRadialGradient(cx, cy, minDim * 0.4, cx, cy, Math.max(w, h) * 0.75);
    g.addColorStop(0, rgba(arena.primary, 0));
    g.addColorStop(1, rgba(arena.primary, clamp((0.07 + pulse * 0.07) * weight, 0, ARENA_MAX_ALPHA)));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}

function drawPrismWaves(ctx, arena, f) {
  const { w, h, t, pulse, weight, mobile } = f;
  const steps = mobile ? 22 : 36;
  const bands = [0.16, 0.25, 0.75, 0.84];
  ctx.lineWidth = 1.4;
  for (let b = 0; b < bands.length; b++) {
    // Two offset waves per band read as an interference pattern.
    for (let k = 0; k < 2; k++) {
      const col = k === 0 ? arena.primary : arena.secondary;
      ctx.strokeStyle = rgba(col, clamp((0.12 + pulse * 0.1) * weight, 0, ARENA_MAX_ALPHA));
      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const amp = 8 + pulse * 6;
        const y = h * bands[b]
          + Math.sin(u * Math.PI * (3 + k * 0.6) + t * (k === 0 ? 1.1 : -0.9) + b) * amp;
        if (s === 0) ctx.moveTo(u * w, y);
        else ctx.lineTo(u * w, y);
      }
      ctx.stroke();
    }
  }
}

function drawAuroraCurtains(ctx, arena, f) {
  const { w, h, t, pulse, phase, weight, mobile } = f;
  const xs = mobile ? [0.07, 0.17, 0.83, 0.93] : [0.06, 0.14, 0.22, 0.78, 0.86, 0.94];
  const steps = mobile ? 14 : 22;
  ctx.lineWidth = mobile ? 6 : 8;
  ctx.lineCap = 'round';
  for (let c = 0; c < xs.length; c++) {
    const sway = Math.sin(t * 0.5 + c * 1.3);
    ctx.strokeStyle = rgba(c % 2 === 0 ? arena.primary : arena.secondary,
      clamp((0.07 + 0.03 * sway + pulse * 0.03) * weight, 0, ARENA_MAX_ALPHA));
    ctx.beginPath();
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const x = w * xs[c] + Math.sin(u * Math.PI * 2 + t * 0.8 + c) * 8 * (0.6 + 0.4 * sway);
      const y = h * (0.06 + u * 0.88);
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Crisp peripheral ticks just after each beat (edges only: digits stay clear).
  if (phase < 0.18) {
    const a = clamp((1 - phase / 0.18) * 0.3 * weight, 0, ARENA_MAX_ALPHA);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = rgba(arena.accent, a);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const y = h * (0.2 + i * 0.2);
      ctx.moveTo(4, y);
      ctx.lineTo(14, y);
      ctx.moveTo(w - 14, y);
      ctx.lineTo(w - 4, y);
    }
    ctx.stroke();
  }
}

function drawEclipseAsh(ctx, arena, f) {
  const { w, h, cx, cy, minDim, t, pulse, weight, mobile } = f;
  const r = minDim * 0.33 * (1 + pulse * 0.02);
  // Corona: soft crimson glow just outside the eclipse ring.
  if (typeof ctx.createRadialGradient === 'function') {
    const g = ctx.createRadialGradient(cx, cy, r * 0.92, cx, cy, r * 1.55);
    g.addColorStop(0, rgba(arena.primary, clamp((0.12 + pulse * 0.08) * weight, 0, ARENA_MAX_ALPHA)));
    g.addColorStop(1, rgba(arena.primary, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = rgba(arena.primary, clamp((0.18 + pulse * 0.12) * weight, 0, ARENA_MAX_ALPHA));
  strokeArc(ctx, cx, cy, r, 0, Math.PI * 2);
  // Falling ash, drifting sideways.
  const n = arenaParticleCount('eclipseAsh', mobile);
  for (let i = 0; i < n; i++) {
    const life = (t * (0.04 + arenaHash(i, 1) * 0.04) + arenaHash(i, 2)) % 1;
    const x = arenaHash(i, 3) * w + Math.sin(t * 0.6 + i * 2.1) * 18;
    const y = -10 + life * (h + 20);
    const a = centerSafeAlpha(0.26 * Math.sin(life * Math.PI) * weight, Math.hypot(x - cx, y - cy), minDim);
    f.drawStamp(x, y, 2.5 + arenaHash(i, 4) * 2.5, a, i % 3 === 0 ? 'white' : arena.stamp, arena.primary);
  }
}

// Pendulum geometry for a frame: the pivot sits above the stage and the bob
// swings along the bottom of the stage, below the clock (it never crosses
// the digits). The bob reaches an extreme exactly on each beat (the .50
// mark while Pendulum holds the target there) and alternates sides, so it
// "ticks" in rhythm. Returns { px, py, len, maxAngle, angle, x, y }.
export function pendulumPose(f, phaseOffset = 0) {
  const { w, h, cx } = f;
  const len = h * 0.98;
  const py = -h * 0.15;
  const maxAngle = Math.asin(clamp((w * 0.4) / len, 0.05, 0.6));
  const beat = Number.isFinite(f.beat) ? f.beat : Math.floor(f.t || 0);
  const p = (f.phase || 0) - phaseOffset;
  const angle = maxAngle * Math.cos(Math.PI * (p + (((beat % 2) + 2) % 2)));
  return {
    px: cx, py, len, maxAngle, angle,
    x: cx + Math.sin(angle) * len,
    y: py + Math.cos(angle) * len,
  };
}

function drawPendulumArc(ctx, arena, f) {
  const { cx, cy, minDim, pulse, weight } = f;
  const pose = pendulumPose(f);
  // The swing track: a faint arc along the bottom of the stage.
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = rgba(arena.primary, clamp((0.1 + pulse * 0.05) * weight, 0, ARENA_MAX_ALPHA));
  ctx.beginPath();
  ctx.arc(pose.px, pose.py, pose.len, Math.PI / 2 - pose.maxAngle, Math.PI / 2 + pose.maxAngle);
  ctx.stroke();
  // Brass end stops at both extremes, flaring on the beat.
  ctx.lineWidth = 2;
  ctx.strokeStyle = rgba(arena.secondary, clamp((0.12 + pulse * 0.18) * weight, 0, ARENA_MAX_ALPHA));
  ctx.beginPath();
  [-1, 1].forEach((side) => {
    const a = side * pose.maxAngle;
    const sx = pose.px + Math.sin(a) * pose.len;
    const sy = pose.py + Math.cos(a) * pose.len;
    const nx = Math.sin(a);
    const ny = Math.cos(a);
    ctx.moveTo(sx - nx * 10, sy - ny * 10);
    ctx.lineTo(sx + nx * 6, sy + ny * 6);
  });
  ctx.stroke();
  // Only the lower end of the rod, so it never crosses the clock.
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = rgba(arena.accent, clamp(0.14 * weight, 0, ARENA_MAX_ALPHA));
  ctx.beginPath();
  ctx.moveTo(pose.px + Math.sin(pose.angle) * pose.len * 0.8, pose.py + Math.cos(pose.angle) * pose.len * 0.8);
  ctx.lineTo(pose.x, pose.y);
  ctx.stroke();
  // Afterimages trailing the bob (the rhythmic sweep), then the bob itself.
  for (let k = 4; k >= 1; k--) {
    const ghost = pendulumPose(f, k * 0.05);
    const a = centerSafeAlpha(0.2 * (1 - k / 5) * weight, Math.hypot(ghost.x - cx, ghost.y - cy), minDim);
    f.drawStamp(ghost.x, ghost.y, 8 - k, a, arena.stamp, arena.primary);
  }
  const bobA = centerSafeAlpha((0.28 + pulse * 0.07) * weight, Math.hypot(pose.x - cx, pose.y - cy), minDim);
  f.drawStamp(pose.x, pose.y, 9 + pulse * 3, bobA, 'gold', arena.secondary);
}

function drawVeilRings(ctx, arena, f) {
  const { w, h, cx, cy, minDim, t, pulse, weight, mobile } = f;
  // Soft, slowly drifting mist rings around (never over) the clock: a wide
  // faint band with a thin edge, each breathing on its own slow cycle.
  const rings = mobile ? 3 : 4;
  for (let i = 0; i < rings; i++) {
    const drift = Math.sin(t * 0.25 + i * 1.9);
    const ox = cx + Math.cos(t * 0.18 + i * 2.4) * minDim * 0.03;
    const oy = cy + Math.sin(t * 0.21 + i * 1.3) * minDim * 0.025;
    const r = minDim * (0.33 + i * 0.09) * (1 + drift * 0.025 + pulse * 0.01);
    ctx.lineWidth = mobile ? 9 : 12;
    ctx.strokeStyle = rgba(i % 2 === 0 ? arena.primary : arena.secondary,
      clamp((0.05 + 0.02 * drift) * weight, 0, ARENA_MAX_ALPHA));
    strokeArc(ctx, ox, oy, r, 0, Math.PI * 2);
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(arena.accent, clamp((0.09 + pulse * 0.04) * weight, 0, ARENA_MAX_ALPHA));
    strokeArc(ctx, ox, oy, r + (mobile ? 5 : 6), 0, Math.PI * 2);
  }
  // Drifting fog puffs, sideways along the edges, fading near the clock.
  const n = arenaParticleCount('veilRings', mobile);
  for (let i = 0; i < n; i++) {
    const life = (t * (0.02 + arenaHash(i, 1) * 0.025) + arenaHash(i, 2)) % 1;
    const dir = i % 2 === 0 ? 1 : -1;
    const x = dir > 0 ? -30 + life * (w + 60) : w + 30 - life * (w + 60);
    const y = h * (arenaHash(i, 3) < 0.5 ? 0.06 + arenaHash(i, 4) * 0.22 : 0.72 + arenaHash(i, 4) * 0.22)
      + Math.sin(t * 0.5 + i) * 8;
    const a = centerSafeAlpha(0.18 * Math.sin(life * Math.PI) * weight, Math.hypot(x - cx, y - cy), minDim);
    f.drawStamp(x, y, 14 + arenaHash(i, 5) * 12, a, i % 3 === 0 ? 'white' : arena.stamp, arena.primary);
  }
}

// Obsidian vignette for the Soul Reaper (drawn with normal compositing).
export function drawArenaVignette(ctx, arena, f) {
  if (!arena || !arena.obsidian || typeof ctx.createRadialGradient !== 'function') return;
  const { w, h, cx, cy, minDim, weight } = f;
  const g = ctx.createRadialGradient(cx, cy, minDim * 0.45, cx, cy, Math.max(w, h) * 0.8);
  g.addColorStop(0, rgba(arena.obsidian, 0));
  g.addColorStop(1, rgba(arena.obsidian, clamp(0.4 * weight, 0, 0.4)));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export const ARENA_RENDERERS = {
  irisArcs: drawIrisArcs,
  fireflies: drawFireflies,
  monolith: drawMonolith,
  emberStreaks: drawEmberStreaks,
  pendulumArc: drawPendulumArc,
  veilRings: drawVeilRings,
  prismWaves: drawPrismWaves,
  auroraCurtains: drawAuroraCurtains,
  eclipseAsh: drawEclipseAsh,
};

// Draws one arena motif at `frame.weight`. No-op for unknown ids or ~0 weight.
// Returns true when it drew.
export function drawBossArena(ctx, arenaId, frame) {
  const arena = getBossArena(arenaId);
  if (!ctx || !arena || !(frame && frame.weight > 0.005)) return false;
  const render = ARENA_RENDERERS[arena.motif];
  if (!render) return false;
  render(ctx, arena, frame);
  return true;
}

// Reduced-motion / idle backdrop for the active boss: a calm static CSS
// gradient in the arena's colours over the stage palette, with the dark
// clarity halo behind the clock on top.
export function buildArenaStaticBackdrop(arena, palette) {
  if (!arena) return null;
  const layers = [
    'radial-gradient(circle at 50% 48%, rgba(10,10,15,0.58) 0%, rgba(10,10,15,0) 44%)',
    `radial-gradient(ellipse at 18% 16%, ${rgba(arena.primary, 0.2)} 0%, transparent 60%)`,
    `radial-gradient(ellipse at 84% 86%, ${rgba(arena.secondary, 0.18)} 0%, transparent 60%)`,
    `radial-gradient(circle at 50% 48%, transparent 34%, ${rgba(arena.primary, 0.08)} 52%, transparent 70%)`,
  ];
  if (arena.obsidian) {
    layers.push(`radial-gradient(ellipse at 50% 50%, transparent 55%, ${rgba(arena.obsidian, 0.45)} 100%)`);
  }
  if (palette) layers.push(`radial-gradient(ellipse at 50% 0%, ${rgba(palette.primary, 0.08)} 0%, transparent 55%)`);
  return layers.join(', ');
}
