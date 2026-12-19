import { render, screen, fireEvent, act } from '@testing-library/react';
import JourneyStageCanvas, {
  JOURNEY_PALETTES,
  FEVER_PALETTES,
  computeStageEnergy,
  getEnergyTier,
  getPaletteForTier,
  lerpRgb,
  lerpPalette,
  getBeatPhase,
  getBeatPulse,
  smoothFactor,
  buildStaticBackdrop,
} from './JourneyStageCanvas';
import * as stageFx from './stageFx';

jest.mock('canvas-confetti', () => jest.fn());
jest.mock('../../hooks/useSound', () => {
  const mockSounds = {};
  ['playSuccess', 'playFail', 'playNewBest', 'playFeverHit', 'playFeverPerfect',
    'playMultiplierChime', 'playFeverEnd', 'playLifeLost', 'playBossDefeat',
    'playPowerUp', 'playShieldBreak', 'playHitTier', 'playPowerUpUse', 'playBossEscape', 'playOrbPop'].forEach((name) => {
    mockSounds[name] = jest.fn();
  });
  return { __esModule: true, default: () => mockSounds, mockSounds };
});

function createMockCtx() {
  const grad = { addColorStop: jest.fn() };
  return {
    setTransform: jest.fn(),
    clearRect: jest.fn(),
    fillRect: jest.fn(),
    beginPath: jest.fn(),
    arc: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    stroke: jest.fn(),
    fill: jest.fn(),
    save: jest.fn(),
    restore: jest.fn(),
    drawImage: jest.fn(),
    createRadialGradient: jest.fn(() => grad),
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
  };
}

function mockMatchMedia(reduced) {
  const listeners = new Set();
  const mq = {
    matches: reduced,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: jest.fn((event, fn) => {
      if (event === 'change') listeners.add(fn);
    }),
    removeEventListener: jest.fn((event, fn) => {
      if (event === 'change') listeners.delete(fn);
    }),
    addListener: jest.fn((fn) => listeners.add(fn)),
    removeListener: jest.fn((fn) => listeners.delete(fn)),
    setMatches(next) {
      mq.matches = next;
      listeners.forEach((fn) => fn({ matches: next }));
    },
  };
  window.matchMedia = jest.fn(() => mq);
  return mq;
}

describe('stageMath pure functions', () => {
  test('computeStageEnergy maps multiplier and tempoLevel continuously into [0, 1]', () => {
    expect(computeStageEnergy({ multiplier: 5, tempoLevel: 12, active: false })).toBe(0);
    expect(computeStageEnergy({ multiplier: 1, tempoLevel: 0, active: true })).toBe(0);

    const e1 = computeStageEnergy({ multiplier: 1.5, tempoLevel: 2, active: true });
    const e2 = computeStageEnergy({ multiplier: 2.5, tempoLevel: 4, active: true });
    const e3 = computeStageEnergy({ multiplier: 3.5, tempoLevel: 8, active: true });
    const e4 = computeStageEnergy({ multiplier: 5, tempoLevel: 14, active: true });
    expect(e1).toBeGreaterThan(0);
    expect(e2).toBeGreaterThan(e1);
    expect(e3).toBeGreaterThan(e2);
    expect(e4).toBe(1);
  });

  test('getEnergyTier matches the 4-band design table for multiplier and tempo', () => {
    // Band 1: Deep Orbit (1.0–1.5x, Tempo 0–2)
    expect(getEnergyTier(computeStageEnergy({ multiplier: 1, tempoLevel: 0 }))).toBe(1);
    expect(getEnergyTier(computeStageEnergy({ multiplier: 1.5, tempoLevel: 2 }))).toBe(1);

    // Band 2: Aurora Flow (2.0–2.5x, Tempo 3–5)
    expect(getEnergyTier(computeStageEnergy({ multiplier: 2, tempoLevel: 0 }))).toBe(2);
    expect(getEnergyTier(computeStageEnergy({ multiplier: 1, tempoLevel: 3 }))).toBe(2);
    expect(getEnergyTier(computeStageEnergy({ multiplier: 2.5, tempoLevel: 5 }))).toBe(2);

    // Band 3: Prism Surge (3.0–3.5x, Tempo 6–9)
    expect(getEnergyTier(computeStageEnergy({ multiplier: 3, tempoLevel: 0 }))).toBe(3);
    expect(getEnergyTier(computeStageEnergy({ multiplier: 1, tempoLevel: 6 }))).toBe(3);
    expect(getEnergyTier(computeStageEnergy({ multiplier: 3.5, tempoLevel: 9 }))).toBe(3);

    // Band 4: Supernova (4.0–5.0x or Tempo 10+)
    expect(getEnergyTier(computeStageEnergy({ multiplier: 4, tempoLevel: 0 }))).toBe(4);
    expect(getEnergyTier(computeStageEnergy({ multiplier: 1, tempoLevel: 10 }))).toBe(4);
    expect(getEnergyTier(computeStageEnergy({ multiplier: 5, tempoLevel: 15 }))).toBe(4);
  });

  test('lerpRgb and lerpPalette interpolate smoothly and clamp t', () => {
    expect(lerpRgb([0, 100, 200], [100, 200, 0], 0)).toEqual([0, 100, 200]);
    expect(lerpRgb([0, 100, 200], [100, 200, 0], 1)).toEqual([100, 200, 0]);
    expect(lerpRgb([0, 100, 200], [100, 200, 0], 0.5)).toEqual([50, 150, 100]);
    expect(lerpRgb([0, 0, 0], [200, 200, 200], 2)).toEqual([200, 200, 200]);
    expect(lerpRgb([10, 20, 30], [200, 200, 200], -1)).toEqual([10, 20, 30]);

    const p1 = getPaletteForTier(1, 'journey');
    const p2 = getPaletteForTier(2, 'journey');
    expect(lerpPalette(p1, p2, 0).primary).toEqual(JOURNEY_PALETTES[0].primary);
    expect(lerpPalette(p1, p2, 1).primary).toEqual(JOURNEY_PALETTES[1].primary);
    expect(lerpPalette(p1, p2, 0.5).primary).toEqual(lerpRgb(p1.primary, p2.primary, 0.5));

    expect(getPaletteForTier(4, 'fever').primary).toEqual(FEVER_PALETTES[3].primary);
    expect(smoothFactor(0.8, 0.8)).toBeCloseTo(0.95, 2);
  });

  test('getBeatPhase and getBeatPulse peak at :00 normally and at .50 under Phantom Lord', () => {
    // Normal :00 beats
    expect(getBeatPhase(0, false)).toBe(0);
    expect(getBeatPhase(1000, false)).toBe(0);
    expect(getBeatPhase(2250, false)).toBeCloseTo(0.25, 5);
    expect(getBeatPhase(1500, false)).toBeCloseTo(0.5, 5);
    expect(getBeatPulse(getBeatPhase(1000, false))).toBe(1);
    expect(getBeatPulse(getBeatPhase(1500, false))).toBeLessThan(getBeatPulse(getBeatPhase(1100, false)));

    // Phantom Lord .50 beats
    expect(getBeatPhase(500, true)).toBe(0);
    expect(getBeatPhase(1500, true)).toBe(0);
    expect(getBeatPhase(1000, true)).toBeCloseTo(0.5, 5);
    expect(getBeatPulse(getBeatPhase(1500, true))).toBe(1);
    expect(getBeatPulse(getBeatPhase(1000, true))).toBeCloseTo(0.125, 5);
  });
});

describe('JourneyStageCanvas component & reduced-motion guard', () => {
  afterEach(() => {
    delete window.matchMedia;
    jest.restoreAllMocks();
  });

  test('handles getContext returning null gracefully without throwing or scheduling RAF', () => {
    mockMatchMedia(false);
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const rafSpy = jest.spyOn(window, 'requestAnimationFrame');

    render(<JourneyStageCanvas active multiplier={3} tempoLevel={4} />);
    const canvas = screen.getByTestId('journey-stage-canvas');
    expect(canvas).toHaveClass('pointer-events-none', 'z-0', 'rounded-3xl');
    expect(canvas).toHaveAttribute('aria-hidden', 'true');
    expect(rafSpy).not.toHaveBeenCalled();
  });

  test('with prefers-reduced-motion=true, schedules no RAF and renders a static tier-colored backdrop', () => {
    const mq = mockMatchMedia(true);
    const ctx = createMockCtx();
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    const rafSpy = jest.spyOn(window, 'requestAnimationFrame');

    const { rerender } = render(<JourneyStageCanvas active multiplier={1} tempoLevel={0} />);
    const canvas = screen.getByTestId('journey-stage-canvas');
    expect(rafSpy).not.toHaveBeenCalled();
    expect(canvas).toHaveAttribute('data-reduced-motion', 'true');
    expect(canvas).toHaveAttribute('data-backdrop', 'static');
    expect(canvas).toHaveAttribute('data-energy-tier', '1');
    const tier1Color = canvas.style.backgroundColor;
    expect(tier1Color).toMatch(/rgba\(49,\s*46,\s*129/);
    expect(buildStaticBackdrop(getPaletteForTier(1, 'journey'), 0)).toMatch(/radial-gradient/);

    // Energy tier escalates calmly via static backdrop without scheduling RAF
    rerender(<JourneyStageCanvas active multiplier={4.5} tempoLevel={8} />);
    expect(canvas).toHaveAttribute('data-energy-tier', '4');
    expect(canvas.style.backgroundColor).not.toBe(tier1Color);
    expect(canvas.style.backgroundColor).toMatch(/rgba\(192,\s*132,\s*252/);
    expect(rafSpy).not.toHaveBeenCalled();

    // Toggling reduced-motion off via matchMedia starts the RAF loop
    act(() => { mq.setMatches(false); });
    expect(rafSpy).toHaveBeenCalled();
    expect(canvas).toHaveAttribute('data-reduced-motion', 'false');
    expect(canvas).toHaveAttribute('data-backdrop', 'live');
  });

  test('runs RAF loop when active and pauses/cancels on frozen or unmount', () => {
    mockMatchMedia(false);
    const ctx = createMockCtx();
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);

    let pendingCb = null;
    const rafSpy = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      pendingCb = cb;
      return 42;
    });
    const cancelSpy = jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const { rerender, unmount } = render(
      <JourneyStageCanvas active multiplier={4} tempoLevel={8} perfectStreak={3} />,
    );
    expect(rafSpy).toHaveBeenCalledTimes(1);

    // Emit FX events and step a frame to confirm draw loop executes cleanly
    stageFx.emitStageFx({ type: 'hit', channel: 'journey', tier: 'perfect', perfectStreak: 3 });
    stageFx.emitStageFx({ type: 'orbCollect', channel: 'journey', x: 100, y: 200, color: '#fbbf24', targetKind: 'powerUp' });
    stageFx.emitStageFx({ type: 'shieldBroken', channel: 'journey' });
    stageFx.emitStageFx({ type: 'lifeLost', channel: 'journey' });
    expect(typeof pendingCb).toBe('function');
    pendingCb(16);
    expect(ctx.clearRect).toHaveBeenCalled();
    expect(ctx.stroke).toHaveBeenCalled();

    // Freezing cancels RAF and does not reschedule
    rafSpy.mockClear();
    rerender(<JourneyStageCanvas active frozen multiplier={4} tempoLevel={8} />);
    expect(cancelSpy).toHaveBeenCalledWith(42);
    expect(rafSpy).not.toHaveBeenCalled();

    // Unfreezing resumes; unmount cancels cleanly
    rerender(<JourneyStageCanvas active frozen={false} multiplier={4} tempoLevel={8} />);
    expect(rafSpy).toHaveBeenCalled();
    unmount();
    expect(cancelSpy).toHaveBeenCalled();
  });
});

describe('Reactive FX wiring in Journey & Fever', () => {
  const originalEnv = process.env;
  let App;
  let useGameStore;
  let useTimerStore;
  let timerClock;
  let getElapsedNow;
  let useJourneyStore;
  let POWERUPS;
  let MINI_BOSSES;
  let SPECIAL_BOSSES;
  let RULES_SEEN_KEY;

  beforeAll(() => {
    process.env = { ...originalEnv };
    delete process.env.REACT_APP_SUPABASE_URL;
    delete process.env.REACT_APP_SUPABASE_ANON_KEY;
    App = require('../App/App').default;
    useGameStore = require('../../stores/useGameStore').default;
    ({ default: useTimerStore, timerClock, getElapsedNow } = require('../../stores/useTimerStore'));
    ({ default: useJourneyStore, POWERUPS, MINI_BOSSES, SPECIAL_BOSSES } = require('../../stores/useJourneyStore'));
    ({ RULES_SEEN_KEY } = require('../../lib/rulesSeen'));
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    localStorage.clear();
    localStorage.setItem(RULES_SEEN_KEY, JSON.stringify({
      classic: true, weenie: true, fever: true, journey: true,
    }));
    timerClock.startTime = null;
    timerClock.baseElapsed = 0;
    useTimerStore.getState().resetTimer();
    useGameStore.getState().setMode('journey');
    useJourneyStore.getState().resetJourney();
    useJourneyStore.getState().setDifficulty('normal');
  });

  afterEach(() => {
    act(() => {
      useJourneyStore.getState().resetJourney();
      useGameStore.getState().resetFever();
    });
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });
  const advanceClockTo = (ms) => {
    advance(ms - getElapsedNow());
    expect(getElapsedNow()).toBe(ms);
  };

  function beginJourney() {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /begin journey/i }));
    advance(50);
    act(() => useJourneyStore.setState({ nextPowerUpAt: 0, bossSpawnTime: 0 }));
  }

  test('hits emit tiered FX events, PERFECT streak renders ×N, and miss emits lifeLost', () => {
    const emitSpy = jest.spyOn(stageFx, 'emitStageFx');
    beginJourney();

    const canvas = screen.getByTestId('journey-stage-canvas');
    expect(canvas).toHaveClass('pointer-events-none', 'z-0');

    const hitBtn = screen.getByRole('button', { name: /hit!/i });

    // First PERFECT hit
    advanceClockTo(1000);
    fireEvent.click(hitBtn);
    expect(emitSpy).toHaveBeenCalledWith({
      type: 'hit',
      channel: 'journey',
      tier: 'perfect',
      perfectStreak: 1,
    });
    expect(screen.getByTestId('hit-tier')).toHaveTextContent(/^PERFECT$/);

    // Second consecutive PERFECT hit shows PERFECT ×2
    advanceClockTo(2000);
    fireEvent.click(hitBtn);
    expect(emitSpy).toHaveBeenCalledWith({
      type: 'hit',
      channel: 'journey',
      tier: 'perfect',
      perfectStreak: 2,
    });
    expect(screen.getByTestId('hit-tier')).toHaveTextContent('PERFECT ×2');

    // GREAT hit
    advanceClockTo(2980);
    fireEvent.click(hitBtn);
    expect(emitSpy).toHaveBeenCalledWith({
      type: 'hit',
      channel: 'journey',
      tier: 'great',
      perfectStreak: 0,
    });

    // Miss in the next window (2980 was window 3; 4400 is window 4) emits lifeLost
    advanceClockTo(4400);
    fireEvent.click(hitBtn);
    expect(emitSpy).toHaveBeenCalledWith({ type: 'lifeLost', channel: 'journey' });
  });

  test('collecting power-up, boss, and reaper orbs emits orbCollect; full slots do not emit', () => {
    const emitSpy = jest.spyOn(stageFx, 'emitStageFx');
    beginJourney();
    advanceClockTo(1400);

    const doublePowerUp = POWERUPS.find((p) => p.id === 'doublePoints');
    act(() => useJourneyStore.setState({
      floatingTargets: [{
        id: 7, powerUp: doublePowerUp, side: 'right', y: 40, spawnTime: Date.now(), expiresAt: Date.now() + 6000,
      }],
    }));

    // With both slots full, clicking the orb is ignored -> no orbCollect FX
    act(() => useJourneyStore.setState({ powerUpSlots: ['shield', 'shield'] }));
    fireEvent.click(screen.getByRole('button', { name: /2× points orb/i }));
    expect(emitSpy).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'orbCollect' }));

    // Free a slot -> clicking collects and emits orbCollect toward powerUp slots
    act(() => useJourneyStore.setState({ powerUpSlots: [null, null] }));
    fireEvent.click(screen.getByRole('button', { name: /2× points orb/i }));
    expect(emitSpy).toHaveBeenCalledWith(expect.objectContaining({
      type: 'orbCollect',
      channel: 'journey',
      targetKind: 'powerUp',
      color: doublePowerUp.color,
    }));

    // Boss orb emits orbCollect toward BossSlot
    emitSpy.mockClear();
    const bucky = MINI_BOSSES.find((b) => b.id === 'bucky');
    act(() => useJourneyStore.setState({
      currentBoss: { ...bucky, requirement: 3, objectiveDesc: '', timeLimitMs: 60000 },
      bossDeadline: Date.now() + 60000,
      bossProgress: 0,
      bossOrbs: [{ id: 8, x: 45, y: 55, spawnTime: Date.now(), expiresAt: Date.now() + 3000 }],
      lastBossOrbSpawnTime: Date.now(),
    }));
    fireEvent.click(screen.getByRole('button', { name: /boss orb/i }));
    expect(emitSpy).toHaveBeenCalledWith(expect.objectContaining({
      type: 'orbCollect',
      channel: 'journey',
      targetKind: 'boss',
      color: bucky.color,
    }));

    // Reaper orb emits orbCollect toward BossSlot
    emitSpy.mockClear();
    act(() => {
      useJourneyStore.setState({ specialBossOffer: { ...SPECIAL_BOSSES.bosses, objectiveId: 'bosses' } });
      useJourneyStore.getState().acceptSpecialBoss();
      useJourneyStore.setState({
        reaperOrbs: [{ id: 9, x: 40, y: 40, spawnTime: Date.now(), expiresAt: Date.now() + 8000 }],
      });
    });
    fireEvent.click(screen.getByRole('button', { name: /reaper orb/i }));
    expect(emitSpy).toHaveBeenCalledWith(expect.objectContaining({
      type: 'orbCollect',
      channel: 'journey',
      targetKind: 'boss',
      color: '#f87171',
    }));
  });

  test('Fever mode mounts reactive fire canvas at z-0 pointer-events-none and emits hit FX', () => {
    const emitSpy = jest.spyOn(stageFx, 'emitStageFx');
    useGameStore.getState().setMode('fever');
    render(<App />);

    const canvas = screen.getByTestId('fever-stage-canvas');
    expect(canvas).toHaveClass('pointer-events-none', 'z-0', 'rounded-3xl');
    expect(canvas).toHaveAttribute('aria-hidden', 'true');

    fireEvent.click(screen.getByRole('button', { name: /start fever/i }));
    advance(50);
    advanceClockTo(1000);
    fireEvent.click(screen.getByRole('button', { name: /hit!/i }));
    expect(emitSpy).toHaveBeenCalledWith(expect.objectContaining({
      type: 'hit',
      channel: 'fever',
      tier: 'perfect',
      perfectStreak: 1,
    }));
  });
});
