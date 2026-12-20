import { render, screen, fireEvent, act } from '@testing-library/react';
import {
  MARKED_TARGET_POOL,
  ECHO_GHOST_OPACITY,
  formatTargetCs,
} from '../../game/classicMutators';
import {
  CLASSIC_MUTATORS_KEY,
  WEENIE_MUTATORS_KEY,
  CLASSIC_MUTATOR_BESTS_KEY,
  WEENIE_MUTATOR_BESTS_KEY,
} from '../../lib/classicMutatorsStorage';

jest.mock('canvas-confetti', () => jest.fn());
jest.mock('../../hooks/useSound', () => {
  const mockSounds = {};
  ['playSuccess', 'playFail', 'playNewBest', 'playFeverHit', 'playFeverPerfect',
    'playMultiplierChime', 'playFeverEnd', 'playLifeLost', 'playBossDefeat',
    'playPowerUp', 'playShieldBreak', 'playHitTier', 'playPowerUpUse', 'playBossEscape',
    'playOrbPop', 'playBeatPulse'].forEach((name) => { mockSounds[name] = jest.fn(); });
  return { __esModule: true, default: () => mockSounds, mockSounds };
});

const originalEnv = process.env;
let App;
let useGameStore;
let useTimerStore;
let timerClock;
let useSettingsStore;
let useClassicMutatorsStore;
let useRunStatsStore;
let useAuthStore;
let PROGRESS_KEY;
let RULES_SEEN_KEY;
let SLOT_ARM_DELAY_MS;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('./App').default;
  useGameStore = require('../../stores/useGameStore').default;
  ({ default: useTimerStore, timerClock } = require('../../stores/useTimerStore'));
  useSettingsStore = require('../../stores/useSettingsStore').default;
  useClassicMutatorsStore = require('../../stores/useClassicMutatorsStore').default;
  useRunStatsStore = require('../../stores/useRunStatsStore').default;
  useAuthStore = require('../../stores/useAuthStore').default;
  PROGRESS_KEY = require('../../lib/localProgress').PROGRESS_KEY;
  RULES_SEEN_KEY = require('../../lib/rulesSeen').RULES_SEEN_KEY;
  SLOT_ARM_DELAY_MS = require('../Controls/Controls').SLOT_ARM_DELAY_MS;
});

afterAll(() => {
  process.env = originalEnv;
});

let now = 0;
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
  timerClock.speedScale = 1;
  useTimerStore.getState().resetTimer();
  useSettingsStore.setState({ muted: false, weenieExtraEasy: false, weenieStartGapMs: 0 });
  useClassicMutatorsStore.getState().hydrateFromStorage();
  useRunStatsStore.getState().clearAll();
  useAuthStore.setState({ user: null });
  useGameStore.getState().setMode('weenie');
  useGameStore.setState({ personalBest: 0, bestStreak: 0 });
});

afterEach(() => {
  act(() => { jest.runOnlyPendingTimers(); });
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const modeTab = (name) => screen.getAllByRole('button').find((b) => b.textContent.trim() === name);

function startAndStop(realMs) {
  fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
  advance(SLOT_ARM_DELAY_MS);
  now += realMs;
  fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
}

function chainAndStop(realMs) {
  advance(SLOT_ARM_DELAY_MS);
  fireEvent.click(screen.getByRole('button', { name: /chain/i }));
  advance(50);
  advance(SLOT_ARM_DELAY_MS);
  now += realMs;
  fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
}

describe('Weenie Hut Jr mutator pills visibility, persistence, and locking', () => {
  test('pills are visible in Weenie and Classic, hidden in Fever/Journey, and persisted per mode', () => {
    const { unmount } = render(<App />);

    expect(screen.getByTestId('classic-mutators')).toBeInTheDocument();
    expect(screen.getByTestId('weenie-options')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('mutator-marked'));
    fireEvent.click(screen.getByTestId('mutator-echo'));
    expect(JSON.parse(localStorage.getItem(WEENIE_MUTATORS_KEY))).toEqual({
      marked: true,
      overclock: false,
      echo: true,
    });
    expect(localStorage.getItem(CLASSIC_MUTATORS_KEY)).toBeNull();

    // Classic has its own independent toggle state
    fireEvent.click(modeTab('Classic'));
    expect(screen.getByTestId('classic-mutators')).toBeInTheDocument();
    expect(screen.getByTestId('mutator-marked')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('mutator-echo')).toHaveAttribute('aria-pressed', 'false');

    // Hidden in Fever and Journey
    ['Fever', 'Journey'].forEach((name) => {
      fireEvent.click(modeTab(name));
      expect(screen.queryByTestId('classic-mutators')).not.toBeInTheDocument();
    });

    // Persisted across reload in Weenie
    unmount();
    useGameStore.getState().setMode('weenie');
    useClassicMutatorsStore.getState().hydrateFromStorage();
    render(<App />);
    expect(screen.getByTestId('mutator-marked')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('mutator-overclock')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('mutator-echo')).toHaveAttribute('aria-pressed', 'true');
  });

  test('respects Weenie countdown: locks toggles during countdown/run/streak and applies Overclock after countdown', () => {
    useSettingsStore.setState({ weenieStartGapMs: 2000 });
    render(<App />);

    fireEvent.click(screen.getByTestId('mutator-overclock'));
    fireEvent.click(screen.getByTestId('mutator-marked'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));

    // Countdown active: toggles are locked, TARGET badge already visible, digits not dimmed
    expect(screen.getByTestId('start-countdown')).toBeInTheDocument();
    expect(screen.getByTestId('mutator-overclock')).toBeDisabled();
    expect(screen.getByTestId('mutator-marked')).toBeDisabled();
    expect(screen.getByTestId('mutator-echo')).toBeDisabled();
    const target = useClassicMutatorsStore.getState().targetCs;
    expect(MARKED_TARGET_POOL).toContain(target);
    expect(screen.getByTestId('marked-target-badge')).toHaveTextContent(`TARGET ${formatTargetCs(target)}`);

    // Countdown finishes -> clock starts with 1.25x speed
    advance(2000);
    expect(useTimerStore.getState().phase).toBe('running');
    expect(timerClock.speedScale).toBe(1.25);
    expect(screen.getByTestId('mutator-overclock')).toBeDisabled();

    // Stop on target + 2 cs (within Weenie ±5 cs) at 1.25x speed -> hit
    advance(SLOT_ARM_DELAY_MS);
    const desiredClockMs = 1000 + (target + 2) * 10;
    now += desiredClockMs / 1.25;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(useGameStore.getState().score).toBe(1);
    expect(screen.getByTestId('mutator-overclock')).toBeDisabled();

    // Miss on next chain (800ms * 1.25 = 1000ms = :00, always outside any Marked Target window) -> toggles unlock
    chainAndStop(800);
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    expect(screen.getByTestId('mutator-overclock')).not.toBeDisabled();
  });

  test('cancelling a Weenie countdown via Reset clears the snapshotted mutator run and unlocks toggles', () => {
    useSettingsStore.setState({ weenieStartGapMs: 2000 });
    render(<App />);

    fireEvent.click(screen.getByTestId('mutator-marked'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    expect(screen.getByTestId('mutator-marked')).toBeDisabled();
    expect(screen.getByTestId('marked-target-badge')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(screen.queryByTestId('marked-target-badge')).not.toBeInTheDocument();
    expect(screen.getByTestId('mutator-marked')).not.toBeDisabled();
    expect(screen.getByTestId('weenie-options')).toBeInTheDocument();
  });
});

describe('Marked Target in Weenie Hut Jr', () => {
  test('judges stops with Weenie ±5 cs window around target, measures offset/stats relative to target, and advances without repeat', () => {
    // Force first target to :50 (index 2 of [25, 33, 50, 66, 75])
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    render(<App />);

    fireEvent.click(screen.getByTestId('mutator-marked'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));

    const firstTarget = useClassicMutatorsStore.getState().targetCs;
    expect(firstTarget).toBe(50);
    expect(screen.getByTestId('marked-target-badge')).toHaveTextContent('TARGET :50');

    // Stop at :54 (4 cs late relative to :50) -> HIT in Weenie (±5 cs)!
    advance(SLOT_ARM_DELAY_MS);
    now += 1540;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(useGameStore.getState().score).toBe(1);
    expect(screen.getByTestId('press-offset')).toHaveTextContent('Late by 0.04s');

    // Next target never repeats :50
    const secondTarget = useClassicMutatorsStore.getState().targetCs;
    expect(MARKED_TARGET_POOL).toContain(secondTarget);
    expect(secondTarget).not.toBe(50);
    expect(screen.getByTestId('marked-target-badge')).toHaveTextContent(`TARGET ${formatTargetCs(secondTarget)}`);

    // Chain and stop dead-on secondTarget -> HIT + Perfect readout + PERFECT! badge
    chainAndStop(1000 + secondTarget * 10);
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(useGameStore.getState().score).toBe(2);
    expect(screen.getByTestId('press-offset')).toHaveTextContent('Perfect');

    // Chain and stop 6 cs late relative to thirdTarget -> MISS in normal Weenie
    const thirdTarget = useClassicMutatorsStore.getState().targetCs;
    chainAndStop(1000 + (thirdTarget + 6) * 10);
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    expect(screen.getByTestId('press-offset')).toHaveTextContent('Late by 0.06s');

    // Accuracy stats recorded relative to each press's marked target
    expect(useRunStatsStore.getState().offsets.weenie.map((e) => e.cs)).toEqual([4, 0, 6]);
    expect(screen.getByTestId('run-summary-mutators')).toHaveTextContent('Marked Target');
  });

  test('Extra easy widens Marked Target window to ±10 cs and keeps Extra easy no-Best behavior', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.5); // target :50
    render(<App />);

    fireEvent.click(screen.getByRole('checkbox', { name: /extra easy/i }));
    fireEvent.click(screen.getByTestId('mutator-marked'));
    startAndStop(1580); // :58 is +8 cs from :50 -> hits on Extra easy (±10 cs)

    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(useGameStore.getState().score).toBe(1);
    expect(useGameStore.getState().isNewBest).toBe(false);
    expect(localStorage.getItem(WEENIE_MUTATOR_BESTS_KEY)).toBeNull();
  });
});

describe('Overclock and Echo in Weenie Hut Jr', () => {
  test('Overclock runs 1.25x in Weenie including across Chain and applies Weenie ±5 cs window', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-overclock'));

    // 832ms real * 1.25 = 1040ms (:04) -> HIT in Weenie (±5 cs)
    startAndStop(832);
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(useTimerStore.getState().elapsedMs).toBe(1040);
    expect(useGameStore.getState().score).toBe(1);

    // Chain preserves 1.25x: 800ms real -> 1000ms (:00) -> HIT
    chainAndStop(800);
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(useTimerStore.getState().elapsedMs).toBe(1000);
    expect(useGameStore.getState().score).toBe(2);

    // 848ms real * 1.25 = 1060ms (:06) -> MISS in Weenie (±5 cs)
    chainAndStop(848);
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    expect(useTimerStore.getState().elapsedMs).toBe(1060);
    expect(screen.getByTestId('press-offset')).toHaveTextContent('Late by 0.06s');
  });

  test('Echo dims digits mid-second in Weenie while running and reveals them on stop', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-echo'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));

    act(() => { useTimerStore.getState().setElapsedMs(1500); }); // :50 -> dimmed
    const digits = screen.getByTestId('timer-digits');
    expect(digits).toHaveAttribute('data-echo-hidden', 'true');
    expect(digits.style.opacity).toBe(String(ECHO_GHOST_OPACITY));

    act(() => { useTimerStore.getState().setElapsedMs(1900); }); // :90 -> visible
    expect(screen.getByTestId('timer-digits')).toHaveAttribute('data-echo-hidden', 'false');

    // Stopping inside Echo window makes digits immediately visible
    advance(SLOT_ARM_DELAY_MS);
    now += 1500;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    expect(screen.getByTestId('timer-digits')).toHaveAttribute('data-echo-hidden', 'false');
  });
});

describe('Per-mode + combo best isolation and unranked Submit gating in Weenie Hut Jr', () => {
  test('Weenie mutator bests are isolated from Classic mutator bests and vanilla Weenie progress', () => {
    // Seed existing Classic mutator bests and vanilla Weenie progress
    localStorage.setItem(CLASSIC_MUTATOR_BESTS_KEY, JSON.stringify({
      version: 1,
      combos: { overclock: 9 },
    }));
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({
      version: 1,
      modes: { weenie: { best: 6, streak: 4, bestStreak: 6 } },
    }));

    render(<App />);
    // Vanilla Weenie shows Best (6) and saved streak (4)
    expect(screen.getByTestId('score-best-label')).toHaveTextContent(/^Best$/);
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('6');
    expect(useGameStore.getState().score).toBe(4);

    // Enable Overclock in Weenie -> Mutator Best (0), fresh streak (0)
    fireEvent.click(screen.getByTestId('mutator-overclock'));
    expect(screen.getByTestId('score-best-label')).toHaveTextContent('Mutator Best');
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('0');
    expect(useGameStore.getState().score).toBe(0);

    // Score a streak of 2 in Weenie Overclock, then miss
    startAndStop(800);
    chainAndStop(800);
    chainAndStop(400);
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('2');
    expect(JSON.parse(localStorage.getItem(WEENIE_MUTATOR_BESTS_KEY)).combos.overclock).toBe(2);

    // Existing Classic mutator best (9) is untouched
    expect(JSON.parse(localStorage.getItem(CLASSIC_MUTATOR_BESTS_KEY)).combos.overclock).toBe(9);

    // Reset returns to idle without touching vanilla Weenie progress
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.weenie).toEqual({
      best: 6,
      streak: 4,
      bestStreak: 6,
    });

    // Switching to Classic + Overclock reads existing Classic best (9)
    fireEvent.click(modeTab('Classic'));
    fireEvent.click(screen.getByTestId('mutator-overclock'));
    expect(screen.getByTestId('score-best-label')).toHaveTextContent('Mutator Best');
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('9');

    // Switching back to Weenie and turning Overclock off restores vanilla Weenie PB (6) & streak (4)
    fireEvent.click(modeTab('Weenie Hut Jr'));
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('2');
    fireEvent.click(screen.getByTestId('mutator-overclock'));
    expect(screen.getByTestId('score-best-label')).toHaveTextContent(/^Best$/);
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('6');
    expect(useGameStore.getState().score).toBe(4);
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.weenie).toEqual({
      best: 6,
      streak: 4,
      bestStreak: 6,
    });
  });

  test('hides leaderboard Submit on Weenie mutator runs even when signed in', async () => {
    useAuthStore.setState({ user: { id: 'u1' } });
    render(<App />);
    await act(async () => { await Promise.resolve(); });

    fireEvent.click(screen.getByTestId('mutator-overclock'));
    startAndStop(800); // hit 1
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('mutator-unranked-note')).toHaveTextContent("Mutator runs aren't ranked");

    // Miss, then toggle Overclock off on stopped-fail -> finished run stays unranked
    chainAndStop(400);
    fireEvent.click(screen.getByTestId('mutator-overclock'));
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('mutator-unranked-note')).toHaveTextContent("Mutator runs aren't ranked");

    // After Reset with mutators off, a vanilla Weenie hit can submit normally
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    await act(async () => { await Promise.resolve(); });
    startAndStop(1000);
    expect(screen.getByRole('button', { name: /submit/i })).toBeInTheDocument();
  });

  test('Weenie Hut Jr rules panel describes the three mutators', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'How Weenie Hut Jr Works' }));
    const dialog = screen.getByRole('dialog', { name: 'How Weenie Hut Jr Works' });
    expect(dialog).toHaveTextContent(/Marked Target/i);
    expect(dialog).toHaveTextContent(/Overclock/i);
    expect(dialog).toHaveTextContent(/Echo/i);
  });
});
