import { render, screen, act } from '@testing-library/react';
import JourneyStageCanvas from './JourneyStageCanvas';
import {
  BOSS_ARENAS,
  BOSS_ARENA_IDS,
  ARENA_FADE_SEC,
  ARENA_MAX_ALPHA,
  ARENA_RENDERERS,
  getBossArena,
  pickArenaId,
  stepArenaMix,
  easeArenaWeight,
  arenaMixTotal,
  blendArenaPalette,
  centerSafeAlpha,
  arenaEntranceWave,
  arenaHash,
  arenaParticleCount,
  drawBossArena,
  drawArenaVignette,
  buildArenaStaticBackdrop,
} from './bossArenas';
import { getPaletteForTier } from './stageMath';
import { MINI_BOSSES, SPECIAL_BOSSES } from '../../stores/useJourneyStore';

jest.mock('canvas-confetti', () => jest.fn());

const JOURNEY_BOSS_IDS = [
  ...MINI_BOSSES.map((b) => b.id),
  ...Object.values(SPECIAL_BOSSES).map((b) => b.id),
];

// A 2D context that records every colour it is handed, so alpha ceilings
// can be checked without a real canvas.
function createRecordingCtx() {
  const styles = [];
  const grad = { addColorStop: jest.fn((stop, color) => styles.push(color)) };
  const ctx = {
    styles,
    grad,
    beginPath: jest.fn(),
    arc: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    stroke: jest.fn(),
    fill: jest.fn(),
    fillRect: jest.fn(),
    clearRect: jest.fn(),
    save: jest.fn(),
    restore: jest.fn(),
    setTransform: jest.fn(),
    drawImage: jest.fn(),
    createRadialGradient: jest.fn(() => grad),
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    lineCap: 'butt',
  };
  ['strokeStyle', 'fillStyle'].forEach((key) => {
    let v = '';
    Object.defineProperty(ctx, key, {
      get: () => v,
      set: (next) => { v = next; if (typeof next === 'string') styles.push(next); },
    });
  });
  return ctx;
}

function frame(overrides = {}) {
  return {
    w: 400,
    h: 600,
    cx: 200,
    cy: 288,
    minDim: 400,
    t: 3.2,
    pulse: 1,
    phase: 0.02,
    weight: 1,
    mobile: false,
    chain: 0.5,
    drawStamp: jest.fn(),
    ...overrides,
  };
}

const alphaOf = (style) => {
  const m = /rgba\([^)]*,\s*([\d.e-]+)\)$/.exec(style);
  return m ? Number(m[1]) : null;
};

describe('boss arena configs', () => {
  test('every Journey boss id (6 mini + 3 special) maps to its own arena', () => {
    expect(JOURNEY_BOSS_IDS.sort()).toEqual([...BOSS_ARENA_IDS].sort());
    expect(BOSS_ARENA_IDS).toHaveLength(9);
    JOURNEY_BOSS_IDS.forEach((id) => {
      const arena = getBossArena(id);
      expect(arena).not.toBeNull();
      expect(arena.id).toBe(id);
      expect(typeof ARENA_RENDERERS[arena.motif]).toBe('function');
      ['primary', 'secondary', 'accent'].forEach((k) => {
        expect(arena[k]).toHaveLength(3);
        arena[k].forEach((c) => expect(c).toBeGreaterThanOrEqual(0));
      });
    });
    // Nine distinct motifs: no two bosses share a backdrop.
    expect(new Set(BOSS_ARENA_IDS.map((id) => BOSS_ARENAS[id].motif)).size).toBe(9);
  });

  test('arena names and accents match the bosses they belong to', () => {
    [...MINI_BOSSES, ...Object.values(SPECIAL_BOSSES)].forEach((boss) => {
      const arena = getBossArena(boss.id);
      expect(arena.name).toBe(boss.name);
      const hex = `#${arena.primary.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
      expect(hex).toBe(boss.color.toLowerCase());
    });
  });

  test('the plan motifs: Sentinel iris, Bucky fireflies, Golem monolith, Dragon embers, Phantom prism, Lich curtains, Reaper eclipse', () => {
    expect(BOSS_ARENAS.sentinel.motif).toBe('irisArcs');
    expect(BOSS_ARENAS.bucky.motif).toBe('fireflies');
    expect(BOSS_ARENAS.golem.motif).toBe('monolith');
    expect(BOSS_ARENAS.dragon.motif).toBe('emberStreaks');
    expect(BOSS_ARENAS.phantomLord.motif).toBe('prismWaves');
    expect(BOSS_ARENAS.lichKing.motif).toBe('auroraCurtains');
    expect(BOSS_ARENAS.soulReaper.motif).toBe('eclipseAsh');
  });

  test('M6 motifs: Pendulum swings an arc, Veiled Clock drifts mist rings', () => {
    expect(BOSS_ARENAS.pendulum.motif).toBe('pendulumArc');
    expect(BOSS_ARENAS.veiled.motif).toBe('veilRings');
    expect(pickArenaId(['pendulum'])).toBe('pendulum');
    expect(pickArenaId([undefined, 'veiled'])).toBe('veiled');
    // A special boss still takes priority over the new mini-bosses.
    expect(pickArenaId(['phantomLord', 'pendulum'])).toBe('phantomLord');
  });

  test('unknown, empty and non-string ids have no arena', () => {
    [undefined, null, '', 'hits', 'toString', '__proto__', 42, {}].forEach((id) => {
      expect(getBossArena(id)).toBeNull();
    });
    expect(pickArenaId(null)).toBeNull();
    expect(pickArenaId([])).toBeNull();
    expect(pickArenaId(['nope', undefined])).toBeNull();
  });

  test('pickArenaId takes the first known id (special boss before mini-boss)', () => {
    expect(pickArenaId('golem')).toBe('golem');
    expect(pickArenaId(['lichKing', 'sentinel'])).toBe('lichKing');
    expect(pickArenaId([undefined, 'bogus', 'dragon'])).toBe('dragon');
  });
});

describe('cross-fade math', () => {
  test('an arena fades in over exactly ARENA_FADE_SEC (~0.6 s)', () => {
    expect(ARENA_FADE_SEC).toBeCloseTo(0.6, 5);
    let mix = {};
    mix = stepArenaMix(mix, 'sentinel', 0.3);
    expect(mix.sentinel).toBeCloseTo(0.5, 5);
    mix = stepArenaMix(mix, 'sentinel', 0.3);
    expect(mix.sentinel).toBeCloseTo(1, 5);
    mix = stepArenaMix(mix, 'sentinel', 1);
    expect(mix.sentinel).toBe(1);
  });

  test('defeat / escape dissolves the arena back to the stage palette and drops it', () => {
    let mix = { bucky: 1 };
    mix = stepArenaMix(mix, null, 0.3);
    expect(mix.bucky).toBeCloseTo(0.5, 5);
    mix = stepArenaMix(mix, null, 0.31);
    expect(mix).toEqual({});
    expect(arenaMixTotal(mix)).toBe(0);
    const base = getPaletteForTier(2, 'journey');
    expect(blendArenaPalette(base, getBossArena('bucky'), 0)).toBe(base);
  });

  test('switching bosses cross-fades: one rises while the other falls, never over 1 in total', () => {
    let mix = { golem: 1 };
    for (let i = 0; i < 6; i++) {
      mix = stepArenaMix(mix, 'phantomLord', 0.1);
      expect(arenaMixTotal(mix)).toBeLessThanOrEqual(1);
    }
    expect(mix).toEqual({ phantomLord: 1 });
  });

  test('stepArenaMix is pure, ignores unknown targets and handles a zero dt', () => {
    const mix = { dragon: 0.4 };
    const next = stepArenaMix(mix, 'not-a-boss', 0.12);
    expect(mix).toEqual({ dragon: 0.4 });
    expect(next.dragon).toBeCloseTo(0.2, 5);
    expect(next['not-a-boss']).toBeUndefined();
    expect(stepArenaMix(mix, 'dragon', 0)).toEqual({ dragon: 0.4 });
    expect(stepArenaMix(null, 'dragon', 0.6)).toEqual({ dragon: 1 });
  });

  test('easeArenaWeight is a smoothstep pinned at 0, 0.5 and 1', () => {
    expect(easeArenaWeight(0)).toBe(0);
    expect(easeArenaWeight(0.5)).toBeCloseTo(0.5, 5);
    expect(easeArenaWeight(1)).toBe(1);
    expect(easeArenaWeight(0.25)).toBeLessThan(0.25);
    expect(easeArenaWeight(-1)).toBe(0);
    expect(easeArenaWeight(3)).toBe(1);
  });

  test('blendArenaPalette tints the flow palette without replacing it', () => {
    const base = getPaletteForTier(3, 'journey');
    const arena = getBossArena('lichKing');
    const full = blendArenaPalette(base, arena, 1);
    expect(full.primary).not.toEqual(base.primary);
    expect(full.primary).not.toEqual(arena.primary);
    const half = blendArenaPalette(base, arena, 0.5);
    const d = (a, b) => Math.abs(a[1] - b[1]);
    expect(d(half.primary, base.primary)).toBeLessThan(d(full.primary, base.primary));
    expect(blendArenaPalette(base, null, 1)).toBe(base);
  });

  test('entrance wave expands and fades over one second', () => {
    const a = arenaEntranceWave(0);
    const b = arenaEntranceWave(0.5);
    expect(a.radius).toBeLessThan(b.radius);
    expect(a.alpha).toBeGreaterThan(b.alpha);
    expect(arenaEntranceWave(1)).toBeNull();
    expect(arenaEntranceWave(-0.1)).toBeNull();
    expect(arenaEntranceWave(NaN)).toBeNull();
  });
});

describe('arena renderers', () => {
  test.each(BOSS_ARENA_IDS)('%s draws cleanly within the alpha ceiling', (id) => {
    const ctx = createRecordingCtx();
    const f = frame();
    expect(drawBossArena(ctx, id, f)).toBe(true);
    drawArenaVignette(ctx, getBossArena(id), f);
    expect(ctx.stroke.mock.calls.length + f.drawStamp.mock.calls.length).toBeGreaterThan(0);
    ctx.styles.forEach((style) => {
      const a = alphaOf(style);
      if (a !== null) expect(a).toBeLessThanOrEqual(0.4); // vignette tops out at 0.4
    });
    f.drawStamp.mock.calls.forEach(([, , r, a]) => {
      expect(r).toBeGreaterThan(0);
      expect(a).toBeLessThanOrEqual(ARENA_MAX_ALPHA);
    });
  });

  test.each(BOSS_ARENA_IDS)('%s draws nothing at weight 0', (id) => {
    const ctx = createRecordingCtx();
    const f = frame({ weight: 0 });
    expect(drawBossArena(ctx, id, f)).toBe(false);
    expect(ctx.stroke).not.toHaveBeenCalled();
    expect(ctx.fillRect).not.toHaveBeenCalled();
    expect(f.drawStamp).not.toHaveBeenCalled();
  });

  test('unknown ids and a missing context draw nothing', () => {
    const ctx = createRecordingCtx();
    expect(drawBossArena(ctx, 'mystery', frame())).toBe(false);
    expect(drawBossArena(null, 'sentinel', frame())).toBe(false);
    expect(ctx.stroke).not.toHaveBeenCalled();
  });

  test('motifs are deterministic for the same frame', () => {
    const run = () => {
      const ctx = createRecordingCtx();
      const f = frame();
      drawBossArena(ctx, 'bucky', f);
      return [ctx.styles.join('|'), JSON.stringify(f.drawStamp.mock.calls.map((c) => c.slice(0, 5)))];
    };
    expect(run()).toEqual(run());
    expect(arenaHash(3, 1)).toBe(arenaHash(3, 1));
    expect(arenaHash(3, 1)).toBeGreaterThanOrEqual(0);
    expect(arenaHash(3, 1)).toBeLessThan(1);
  });

  test('particle motifs stay inside the mobile budget', () => {
    ['fireflies', 'emberStreaks', 'eclipseAsh'].forEach((motif) => {
      expect(arenaParticleCount(motif, true)).toBeLessThan(arenaParticleCount(motif, false));
      expect(arenaParticleCount(motif, true)).toBeLessThanOrEqual(10);
    });
    expect(arenaParticleCount('irisArcs', false)).toBe(0);
    const f = frame({ mobile: true });
    drawBossArena(createRecordingCtx(), 'soulReaper', f);
    expect(f.drawStamp).toHaveBeenCalledTimes(arenaParticleCount('eclipseAsh', true));
  });

  test('particles fade to nothing right at the clock and keep the ceiling elsewhere', () => {
    expect(centerSafeAlpha(0.3, 0, 400)).toBe(0);
    expect(centerSafeAlpha(0.3, 400, 400)).toBeCloseTo(0.3, 5);
    expect(centerSafeAlpha(5, 400, 400)).toBe(ARENA_MAX_ALPHA);
  });

  test('the Sentinel iris tightens inward with the chain', () => {
    const radii = (chain) => {
      const ctx = createRecordingCtx();
      drawBossArena(ctx, 'sentinel', frame({ chain }));
      return ctx.arc.mock.calls[0][2];
    };
    expect(radii(1)).toBeLessThan(radii(0));
  });

  test('the Lich King edge ticks show only just after the beat', () => {
    const count = (phase) => {
      const ctx = createRecordingCtx();
      drawBossArena(ctx, 'lichKing', frame({ phase }));
      return ctx.stroke.mock.calls.length;
    };
    expect(count(0.05)).toBe(count(0.6) + 1);
  });
});

describe('reduced-motion static backdrop', () => {
  test('every arena has a calm static gradient that keeps the dark clarity halo first', () => {
    BOSS_ARENA_IDS.forEach((id) => {
      const css = buildArenaStaticBackdrop(getBossArena(id), getPaletteForTier(1, 'journey'));
      expect(css.startsWith('radial-gradient(circle at 50% 48%, rgba(10,10,15,')).toBe(true);
      expect(css).toContain(getBossArena(id).primary.join(','));
    });
    expect(buildArenaStaticBackdrop(getBossArena('soulReaper'))).toContain('8,4,6');
    expect(buildArenaStaticBackdrop(null)).toBeNull();
  });
});

function mockMatchMedia(reduced) {
  const listeners = new Set();
  const mq = {
    matches: reduced,
    addEventListener: (e, fn) => listeners.add(fn),
    removeEventListener: (e, fn) => listeners.delete(fn),
    setMatches(next) {
      mq.matches = next;
      listeners.forEach((fn) => fn({ matches: next }));
    },
  };
  window.matchMedia = jest.fn(() => mq);
  return mq;
}

describe('JourneyStageCanvas boss arenas', () => {
  afterEach(() => {
    delete window.matchMedia;
    jest.restoreAllMocks();
  });

  test('reduced motion: the active boss tints a static backdrop, with no RAF', () => {
    mockMatchMedia(true);
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(createRecordingCtx());
    const rafSpy = jest.spyOn(window, 'requestAnimationFrame');
    const { rerender } = render(<JourneyStageCanvas active bossIds={['golem']} />);
    const canvas = screen.getByTestId('journey-stage-canvas');
    expect(canvas).toHaveAttribute('data-boss-arena', 'golem');
    expect(canvas).toHaveAttribute('data-backdrop', 'static');
    expect(canvas.style.backgroundColor).toMatch(/rgba\(245,\s*158,\s*11/);

    rerender(<JourneyStageCanvas active bossIds={[]} />);
    expect(canvas).toHaveAttribute('data-boss-arena', 'none');
    expect(canvas.style.backgroundColor).toMatch(/rgba\(49,\s*46,\s*129/);
    expect(rafSpy).not.toHaveBeenCalled();
  });

  test('arenas are Journey-only and need an active run', () => {
    mockMatchMedia(true);
    const { rerender } = render(<JourneyStageCanvas theme="fever" active bossIds={['dragon']} />);
    expect(screen.getByTestId('fever-stage-canvas')).toHaveAttribute('data-boss-arena', 'none');
    rerender(<JourneyStageCanvas theme="journey" active={false} bossIds={['dragon']} />);
    expect(screen.getByTestId('journey-stage-canvas')).toHaveAttribute('data-boss-arena', 'none');
    rerender(<JourneyStageCanvas theme="journey" active bossIds={['nope']} />);
    expect(screen.getByTestId('journey-stage-canvas')).toHaveAttribute('data-boss-arena', 'none');
  });

  test('live: the arena cross-fades in on the canvas and never blocks clicks', () => {
    mockMatchMedia(false);
    const ctx = createRecordingCtx();
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    let pending = null;
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { pending = cb; return 7; });
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    render(<JourneyStageCanvas active bossIds={['soulReaper', 'sentinel']} />);
    const canvas = screen.getByTestId('journey-stage-canvas');
    expect(canvas).toHaveAttribute('data-boss-arena', 'soulReaper');
    expect(canvas).toHaveClass('pointer-events-none', 'z-0');
    expect(canvas).toHaveAttribute('data-backdrop', 'live');

    // Step ~0.6 s of frames: the Reaper's crimson shows up in the drawn styles.
    let ts = 0;
    for (let i = 0; i < 14; i++) {
      ts += 50;
      act(() => pending(ts));
    }
    expect(ctx.styles.some((s) => s.includes('248,113,113'))).toBe(true);
    expect(ctx.styles.some((s) => s.startsWith('rgba(8,4,6,'))).toBe(true);
  });
});
