import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import JourneyStageCanvas, {
  getFlowTier,
  didFlowTierUp,
  getFlowGlowColor,
} from './JourneyStageCanvas';
import * as stageFx from './stageFx';
import Timer from '../Timer/Timer';
import Controls from '../Controls/Controls';
import useTimerStore from '../../stores/useTimerStore';
import useGameStore from '../../stores/useGameStore';

jest.mock('canvas-confetti', () => jest.fn());
jest.mock('../../hooks/useSound', () => {
  const mockSounds = {};
  ['playSuccess', 'playFail', 'playNewBest', 'playFeverHit', 'playFeverPerfect',
    'playMultiplierChime', 'playFeverEnd', 'playLifeLost', 'playBossDefeat',
    'playPowerUp', 'playShieldBreak', 'playHitTier', 'playPowerUpUse', 'playBossEscape', 'playOrbPop',
    'playBeatPulse', 'playMilestoneChord'].forEach((name) => {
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
  window.matchMedia = jest.fn(() => ({
    matches: reduced,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
}

describe('Flow Tier pure math', () => {
  test('getFlowTier maps streaks 0..20+ into Tiers 0..4 accurately', () => {
    expect(getFlowTier(-2)).toBe(0);
    expect(getFlowTier(NaN)).toBe(0);
    expect(getFlowTier(0)).toBe(0);
    expect(getFlowTier(1)).toBe(1);
    expect(getFlowTier(2)).toBe(1);
    expect(getFlowTier(3)).toBe(2);
    expect(getFlowTier(4)).toBe(2);
    expect(getFlowTier(5)).toBe(2);
    expect(getFlowTier(6)).toBe(3);
    expect(getFlowTier(7)).toBe(3);
    expect(getFlowTier(8)).toBe(3);
    expect(getFlowTier(9)).toBe(3);
    expect(getFlowTier(10)).toBe(4);
    expect(getFlowTier(15)).toBe(4);
    expect(getFlowTier(25)).toBe(4);
  });

  test('didFlowTierUp detects transitions into Tiers 2, 3, and 4 and stays calm on 0->1 or misses', () => {
    expect(didFlowTierUp(0, 1)).toEqual({ tieredUp: false, prevTier: 0, nextTier: 1 });
    expect(didFlowTierUp(1, 2)).toEqual({ tieredUp: false, prevTier: 1, nextTier: 1 });
    expect(didFlowTierUp(2, 3)).toEqual({ tieredUp: true, prevTier: 1, nextTier: 2 });
    expect(didFlowTierUp(5, 6)).toEqual({ tieredUp: true, prevTier: 2, nextTier: 3 });
    expect(didFlowTierUp(9, 10)).toEqual({ tieredUp: true, prevTier: 3, nextTier: 4 });
    expect(didFlowTierUp(10, 11)).toEqual({ tieredUp: false, prevTier: 4, nextTier: 4 });
    expect(didFlowTierUp(10, 0)).toEqual({ tieredUp: false, prevTier: 4, nextTier: 0 });
  });

  test('getFlowGlowColor returns mode-appropriate rgba strings for every theme', () => {
    expect(getFlowGlowColor('classic', 2, 0.35)).toMatch(/^rgba\(/);
    expect(getFlowGlowColor('weenie', 3, 0.35)).toMatch(/^rgba\(/);
    expect(getFlowGlowColor('fever', 4, 0.35)).toMatch(/^rgba\(/);
    expect(getFlowGlowColor('journey', 4, 0.35)).toMatch(/^rgba\(/);
  });
});

describe('JourneyStageCanvas Flow Tier visuals & reduced motion', () => {
  afterEach(() => {
    delete window.matchMedia;
    jest.restoreAllMocks();
  });

  test('evolves across Flow Tiers 0->4 (orbital arcs, harmonic ripples, aurora Zone) and settles cleanly on miss', () => {
    mockMatchMedia(false);
    const ctx = createMockCtx();
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);

    let pendingCb = null;
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      pendingCb = cb;
      return 9;
    });
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const { rerender } = render(
      <JourneyStageCanvas theme="classic" channel="classic" active beat="off" streak={0} />,
    );
    const canvas = screen.getByTestId('classic-stage-canvas');
    expect(canvas).toHaveAttribute('data-flow-tier', '0');
    expect(canvas).toHaveClass('pointer-events-none');

    let ts = 16;
    const stepFrames = (count = 1) => {
      for (let i = 0; i < count; i++) {
        ctx.arc.mockClear();
        ctx.moveTo.mockClear();
        pendingCb(ts);
        ts += 16;
      }
      return { arcs: ctx.arc.mock.calls.length, ribbons: ctx.moveTo.mock.calls.length };
    };

    const tier0 = stepFrames(5);

    // Tier 2 (streak 4): subtle orbital light arcs wake up around the clock halo
    rerender(<JourneyStageCanvas theme="classic" channel="classic" active beat="off" streak={4} />);
    expect(canvas).toHaveAttribute('data-flow-tier', '2');
    const tier2 = stepFrames(40);
    expect(tier2.arcs).toBeGreaterThan(tier0.arcs);

    // tierUp event swells the halo on matching channel, ignored on foreign channel
    const preTierUp = stepFrames(1).arcs;
    stageFx.emitStageFx({ type: 'tierUp', channel: 'fever', tier: 3 });
    expect(stepFrames(1).arcs).toBe(preTierUp);
    stageFx.emitStageFx({ type: 'tierUp', channel: 'classic', tier: 3 });
    expect(stepFrames(1).arcs).toBeGreaterThan(preTierUp);

    // Tier 3 (streak 7): full-stage harmonic wave ripples + gold shimmer on exact :00 hit
    rerender(<JourneyStageCanvas theme="classic" channel="classic" active beat="off" streak={7} />);
    expect(canvas).toHaveAttribute('data-flow-tier', '3');
    stepFrames(60);
    const beforeHitArcs = stepFrames(1).arcs;
    stageFx.emitStageFx({ type: 'hit', channel: 'classic', tier: 'perfect' });
    const afterTier3Hit = stepFrames(1).arcs;
    expect(afterTier3Hit).toBeGreaterThanOrEqual(beforeHitArcs + 4);

    // Tier 4 ("Zone", streak 11): flowing aurora ribbons + radiant radial bursts
    rerender(<JourneyStageCanvas theme="classic" channel="classic" active beat="off" streak={11} />);
    expect(canvas).toHaveAttribute('data-flow-tier', '4');
    const tier4 = stepFrames(60);
    expect(tier4.ribbons).toBeGreaterThan(0);

    // Miss resets streak to 0 and gracefully settles aurora & orbital arcs back to calm
    stageFx.emitStageFx({ type: 'miss', channel: 'classic' });
    rerender(<JourneyStageCanvas theme="classic" channel="classic" active beat="off" streak={0} />);
    expect(canvas).toHaveAttribute('data-flow-tier', '0');
    const settled = stepFrames(180);
    expect(settled.arcs).toBe(tier0.arcs);
  });

  test('under prefers-reduced-motion, reflects flow tier attribute without scheduling RAF', () => {
    mockMatchMedia(true);
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(createMockCtx());
    const rafSpy = jest.spyOn(window, 'requestAnimationFrame');

    const { rerender } = render(
      <JourneyStageCanvas theme="weenie" channel="weenie" active streak={12} />,
    );
    const canvas = screen.getByTestId('weenie-stage-canvas');
    expect(canvas).toHaveAttribute('data-flow-tier', '4');
    expect(canvas).toHaveAttribute('data-backdrop', 'static');
    expect(canvas).toHaveClass('pointer-events-none');
    expect(rafSpy).not.toHaveBeenCalled();

    rerender(<JourneyStageCanvas theme="weenie" channel="weenie" active streak={0} />);
    expect(canvas).toHaveAttribute('data-flow-tier', '0');
    expect(rafSpy).not.toHaveBeenCalled();
  });
});

describe('Tactile micro-animations (Timer lock-in & Controls ripple)', () => {
  afterEach(() => {
    delete window.matchMedia;
    act(() => {
      useTimerStore.getState().resetTimer();
      useGameStore.getState().setMode('classic');
    });
    jest.restoreAllMocks();
  });

  test('Timer triggers lock-in pop class on stopped-success and disables it under prefers-reduced-motion', () => {
    mockMatchMedia(false);
    useGameStore.setState({ mode: 'classic', score: 1 });
    useTimerStore.setState({ phase: 'running', elapsedMs: 1000 });

    const { rerender } = render(<Timer />);
    const digits = screen.getByTestId('timer-digits');
    expect(digits).toHaveAttribute('data-lock-in', 'false');
    expect(digits.className).not.toMatch(/timer-lock-in-/);

    act(() => { useTimerStore.setState({ phase: 'stopped-success', elapsedMs: 2000 }); });
    rerender(<Timer />);
    expect(screen.getByTestId('timer-digits')).toHaveAttribute('data-lock-in', 'true');
    expect(screen.getByTestId('timer-digits').className).toMatch(/timer-lock-in-/);

    // Reduced motion disables lock-in pop cleanly
    mockMatchMedia(true);
    rerender(<Timer />);
    expect(screen.getByTestId('timer-digits')).toHaveAttribute('data-lock-in', 'false');
    expect(screen.getByTestId('timer-digits').className).not.toMatch(/timer-lock-in-/);
  });

  test('Controls buttons emit an aria-hidden ripple wave on click and skip it under prefers-reduced-motion', () => {
    mockMatchMedia(false);
    const onStart = jest.fn();
    const noop = () => {};
    useTimerStore.setState({ phase: 'idle' });
    useGameStore.setState({ mode: 'classic', feverRunActive: false, feverEnded: false });

    const { unmount } = render(
      <Controls onStart={onStart} onStop={noop} onChain={noop} onSubmit={noop} onReset={noop} onFeverHit={noop} />,
    );
    const startBtn = screen.getByRole('button', { name: /start/i });
    expect(startBtn).toHaveClass('relative', 'overflow-hidden');
    expect(screen.queryByTestId('btn-ripple')).not.toBeInTheDocument();

    fireEvent.click(startBtn);
    expect(onStart).toHaveBeenCalledTimes(1);
    const ripple = screen.getByTestId('btn-ripple');
    expect(ripple).toHaveAttribute('aria-hidden', 'true');
    expect(ripple).toHaveClass('btn-ripple-wave');
    unmount();

    // Under prefers-reduced-motion, click works but no ripple element is spawned
    mockMatchMedia(true);
    onStart.mockClear();
    render(
      <Controls onStart={onStart} onStop={noop} onChain={noop} onSubmit={noop} onReset={noop} onFeverHit={noop} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /start/i }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('btn-ripple')).not.toBeInTheDocument();
  });
});

describe('App end-to-end tier-up emission & card glow swell', () => {
  const originalEnv = process.env;
  let App;
  let timerClock;
  let RULES_SEEN_KEY;

  beforeAll(() => {
    process.env = { ...originalEnv };
    delete process.env.REACT_APP_SUPABASE_URL;
    delete process.env.REACT_APP_SUPABASE_ANON_KEY;
    App = require('../App/App').default;
    ({ timerClock } = require('../../stores/useTimerStore'));
    ({ RULES_SEEN_KEY } = require('../../lib/rulesSeen'));
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
    localStorage.setItem(RULES_SEEN_KEY, JSON.stringify({
      classic: true, weenie: true, fever: true, journey: true,
    }));
    timerClock.startTime = null;
    timerClock.baseElapsed = 0;
    useTimerStore.getState().resetTimer();
    useGameStore.getState().setMode('classic');
    useGameStore.setState({ personalBest: 50, bestStreak: 50 });
  });

  afterEach(() => {
    act(() => {
      jest.runOnlyPendingTimers();
      useGameStore.getState().resetFever();
    });
    delete window.matchMedia;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('Classic emits tierUp on hit 3 and renders card glow swell, then resets flow tier on miss', () => {
    mockMatchMedia(false);
    let now = 1000;
    jest.spyOn(performance, 'now').mockImplementation(() => now);
    const emitSpy = jest.spyOn(stageFx, 'emitStageFx');

    render(<App />);
    const hitStop = (ms) => {
      act(() => { jest.advanceTimersByTime(400); }); // Stop arms
      now += ms;
      fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
    };

    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    hitStop(1000); // hit 1 (tier 1)
    expect(emitSpy).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'tierUp' }));
    expect(screen.queryByTestId('tier-swell-glow')).not.toBeInTheDocument();

    // Hit 2 (tier 1)
    act(() => { jest.advanceTimersByTime(400); }); // Chain arms
    fireEvent.click(screen.getByRole('button', { name: /chain/i }));
    act(() => { jest.advanceTimersByTime(50); });
    hitStop(1000);
    expect(emitSpy).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'tierUp' }));

    // Hit 3 -> crosses into Flow Tier 2!
    act(() => { jest.advanceTimersByTime(400); }); // Chain arms
    fireEvent.click(screen.getByRole('button', { name: /chain/i }));
    act(() => { jest.advanceTimersByTime(50); });
    hitStop(1000);
    expect(emitSpy).toHaveBeenCalledWith({ type: 'tierUp', channel: 'classic', tier: 2 });
    const swell = screen.getByTestId('tier-swell-glow');
    expect(swell).toHaveAttribute('data-tier', '2');
    expect(swell).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('classic-stage-canvas')).toHaveAttribute('data-flow-tier', '2');

    // Miss settles flow tier back to 0 immediately on the canvas prop
    act(() => { jest.advanceTimersByTime(400); }); // Chain arms
    fireEvent.click(screen.getByRole('button', { name: /chain/i }));
    act(() => { jest.advanceTimersByTime(50); });
    hitStop(1500);
    expect(screen.getByTestId('classic-stage-canvas')).toHaveAttribute('data-flow-tier', '0');
  });
});
