import { render, screen, fireEvent, act } from '@testing-library/react';
import * as stageFx from '../JourneyMode/stageFx';

// The Classic / Weenie stage canvas, its hit / miss FX, and the celebration
// events (new best, streak milestones, PERFECT) played through the real App.
jest.mock('canvas-confetti', () => jest.fn());
jest.mock('../../hooks/useSound', () => {
  const mockSounds = {};
  ['playSuccess', 'playFail', 'playNewBest', 'playFeverHit', 'playFeverPerfect',
    'playMultiplierChime', 'playFeverEnd', 'playLifeLost', 'playBossDefeat',
    'playPowerUp', 'playShieldBreak', 'playHitTier', 'playPowerUpUse', 'playBossEscape', 'playOrbPop'].forEach((name) => { mockSounds[name] = jest.fn(); });
  return { __esModule: true, default: () => mockSounds, mockSounds };
});

const originalEnv = process.env;
let App;
let useGameStore;
let useTimerStore;
let timerClock;
let getElapsedNow;
let useSettingsStore;
let PROGRESS_KEY;
let RULES_SEEN_KEY;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('./App').default;
  useGameStore = require('../../stores/useGameStore').default;
  ({ default: useTimerStore, timerClock, getElapsedNow } = require('../../stores/useTimerStore'));
  useSettingsStore = require('../../stores/useSettingsStore').default;
  PROGRESS_KEY = require('../../lib/localProgress').PROGRESS_KEY;
  RULES_SEEN_KEY = require('../../lib/rulesSeen').RULES_SEEN_KEY;
});

afterAll(() => {
  process.env = originalEnv;
});

let now = 0;
let emitSpy;
beforeEach(() => {
  jest.useFakeTimers();
  localStorage.clear();
  localStorage.setItem(RULES_SEEN_KEY, JSON.stringify({
    classic: true, weenie: true, fever: true, journey: true,
  }));
  now = 1000;
  jest.spyOn(performance, 'now').mockImplementation(() => now);
  timerClock.startTime = null;
  timerClock.baseElapsed = 0;
  useTimerStore.getState().resetTimer();
  useSettingsStore.setState({ weenieExtraEasy: false, weenieStartGapMs: 0 });
  useGameStore.getState().setMode('classic');
  useGameStore.setState({ personalBest: 0, bestStreak: 0 });
  emitSpy = jest.spyOn(stageFx, 'emitStageFx');
});

afterEach(() => {
  act(() => {
    jest.runOnlyPendingTimers();
    useGameStore.getState().resetFever();
  });
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });

// A best that the tests' short streaks won't beat, so only milestones /
// PERFECTs celebrate.
function saveBest(mode, best) {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify({
    version: 1,
    modes: { [mode]: { best, streak: 0, bestStreak: best } },
  }));
}

function stopAt(ms) {
  now += ms;
  fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
}

function playOneStop(ms) {
  fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
  advance(400);
  stopAt(ms);
}

function chainAndStop(ms) {
  advance(400); // Chain arms…
  fireEvent.click(screen.getByRole('button', { name: /chain/i }));
  advance(50); // …the clock restarts…
  advance(400); // …and Stop arms
  stopAt(ms);
}

// The newest badge (an older one may still be fading out).
const badgeText = () => screen.getAllByTestId('celebration-badge').pop().textContent;

const celebrations = () => emitSpy.mock.calls.map(([e]) => e).filter((e) => e.type === 'celebrate');

describe('Classic / Weenie stage canvas', () => {
  test.each(['classic', 'weenie'])('%s mounts a pointer-events-none, aria-hidden canvas behind the content', (mode) => {
    useGameStore.getState().setMode(mode);
    render(<App />);
    const canvas = screen.getByTestId(`${mode}-stage-canvas`);
    expect(canvas.tagName).toBe('CANVAS');
    expect(canvas).toHaveClass('pointer-events-none', 'absolute', 'inset-0', 'z-0', 'rounded-3xl');
    expect(canvas).toHaveAttribute('aria-hidden', 'true');
    // Idle: calm static backdrop. The clock it centres on is marked.
    expect(canvas).toHaveAttribute('data-backdrop', 'static');
    expect(canvas.parentElement.querySelector('[data-stage-anchor]')).not.toBeNull();
    // Only this mode's stage is mounted.
    expect(screen.queryByTestId('fever-stage-canvas')).not.toBeInTheDocument();
    expect(screen.queryByTestId('journey-stage-canvas')).not.toBeInTheDocument();

    // A run makes it live, and Start still works through it.
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    expect(canvas).toHaveAttribute('data-backdrop', 'live');
    expect(useTimerStore.getState().phase).toBe('running');
  });

  test("Weenie's countdown counts as a run going", () => {
    useGameStore.getState().setMode('weenie');
    useSettingsStore.setState({ weenieStartGapMs: 2000 });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    expect(useTimerStore.getState().phase).toBe('idle');
    expect(screen.getByTestId('weenie-stage-canvas')).toHaveAttribute('data-backdrop', 'live');
  });

  test('hits and misses emit FX on their own mode channel only', () => {
    saveBest('classic', 50);
    render(<App />);
    playOneStop(2000);
    expect(emitSpy).toHaveBeenCalledWith({ type: 'hit', channel: 'classic', tier: 'perfect' });
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    playOneStop(2500);
    expect(emitSpy).toHaveBeenCalledWith({ type: 'miss', channel: 'classic' });
    emitSpy.mock.calls.forEach(([e]) => expect(e.channel).toBe('classic'));
  });
});

describe('celebrations', () => {
  test('a Classic hit that sets a new best emits newBest and pops a NEW BEST! badge', () => {
    render(<App />);
    playOneStop(2000);
    expect(celebrations()).toEqual([{ type: 'celebrate', channel: 'classic', kind: 'newBest', value: 1 }]);
    const badge = screen.getByTestId('celebration-badge');
    expect(badge).toHaveTextContent('NEW BEST!');
    expect(badge.parentElement).toHaveClass('pointer-events-none', 'absolute');
    expect(badge.parentElement).toHaveAttribute('aria-hidden', 'true');
  });

  test('streak milestones land every 5 in a row (every 10th is major), ahead of a new best', () => {
    saveBest('classic', 50);
    render(<App />);
    playOneStop(1000);
    for (let i = 0; i < 3; i++) chainAndStop(1000);
    expect(celebrations()).toEqual([]);
    chainAndStop(1000); // 5 in a row
    expect(celebrations()).toEqual([{ type: 'celebrate', channel: 'classic', kind: 'streak', value: 5, major: false }]);
    expect(badgeText()).toBe('5 IN A ROW!');
    for (let i = 0; i < 5; i++) chainAndStop(1000); // 10 in a row
    expect(celebrations().pop()).toEqual({ type: 'celebrate', channel: 'classic', kind: 'streak', value: 10, major: true });
    expect(useGameStore.getState().score).toBe(10);
  });

  test('a dead-on :00 in Weenie Hut Jr is a PERFECT; a forgiven hit is not', () => {
    useGameStore.getState().setMode('weenie');
    saveBest('weenie', 50);
    render(<App />);
    playOneStop(3030); // :03, inside ±5 cs
    expect(emitSpy).toHaveBeenCalledWith({ type: 'hit', channel: 'weenie', tier: 'good' });
    expect(celebrations()).toEqual([]);

    chainAndStop(2000); // exactly :00
    expect(emitSpy).toHaveBeenCalledWith({ type: 'hit', channel: 'weenie', tier: 'perfect' });
    expect(celebrations()).toEqual([{ type: 'celebrate', channel: 'weenie', kind: 'perfect' }]);
    expect(badgeText()).toBe('PERFECT!');
  });

  test('a miss never celebrates', () => {
    render(<App />);
    playOneStop(1500);
    expect(celebrations()).toEqual([]);
    expect(screen.queryByTestId('celebration-badge')).not.toBeInTheDocument();
  });

  test('Fever: NEW BEST once per run, then PERFECT ×N badges; scoring is untouched', () => {
    useGameStore.getState().setMode('fever');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /start fever/i }));
    advance(50);
    // The game clock reads the mocked performance.now: move it with `now`.
    const hitNextSecond = () => {
      now += 1000;
      expect(getElapsedNow() % 1000).toBe(0);
      fireEvent.click(screen.getByRole('button', { name: /hit!/i }));
    };
    hitNextSecond();
    expect(celebrations()).toEqual([{ type: 'celebrate', channel: 'fever', kind: 'newBest', value: expect.any(Number) }]);
    expect(badgeText()).toBe('NEW BEST!');
    const totalAfterFirst = useGameStore.getState().feverTotal;
    expect(totalAfterFirst).toBeGreaterThan(0);

    hitNextSecond();
    expect(celebrations().pop()).toEqual({ type: 'celebrate', channel: 'fever', kind: 'perfect', value: 2 });
    expect(badgeText()).toBe('PERFECT ×2');
    emitSpy.mock.calls.forEach(([e]) => expect(e.channel).toBe('fever'));
  });
});
