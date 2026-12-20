import { render, screen, fireEvent, act, within } from '@testing-library/react';
import {
  MARKED_TARGET_POOL,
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
  test('renders exactly two pills in Weenie, Classic, and Fever, hidden in Journey, and persisted per mode', () => {
    const { unmount } = render(<App />);

    const weenieMutators = screen.getByTestId('classic-mutators');
    expect(within(weenieMutators).getAllByRole('button')).toHaveLength(2);
    expect(screen.getByTestId('weenie-options')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('mutator-marked'));
    fireEvent.click(screen.getByTestId('mutator-blind'));
    expect(JSON.parse(localStorage.getItem(WEENIE_MUTATORS_KEY))).toEqual({
      marked: true,
      blind: true,
    });
    expect(localStorage.getItem(CLASSIC_MUTATORS_KEY)).toBeNull();

    // Classic has its own independent toggle state with exactly two pills
    fireEvent.click(modeTab('Classic'));
    expect(within(screen.getByTestId('classic-mutators')).getAllByRole('button')).toHaveLength(2);
    expect(screen.getByTestId('mutator-marked')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('mutator-blind')).toHaveAttribute('aria-pressed', 'false');

    // Fever has its own independent toggle state with exactly two pills
    fireEvent.click(modeTab('Fever'));
    expect(within(screen.getByTestId('classic-mutators')).getAllByRole('button')).toHaveLength(2);
    expect(screen.getByTestId('mutator-marked')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('mutator-blind')).toHaveAttribute('aria-pressed', 'false');

    // Hidden in Journey
    fireEvent.click(modeTab('Journey'));
    expect(screen.queryByTestId('classic-mutators')).not.toBeInTheDocument();

    // Persisted across reload in Weenie
    unmount();
    useGameStore.getState().setMode('weenie');
    useClassicMutatorsStore.getState().hydrateFromStorage();
    render(<App />);
    expect(screen.getByTestId('mutator-marked')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('mutator-blind')).toHaveAttribute('aria-pressed', 'true');
  });

  test('respects Weenie countdown: locks toggles during countdown/run/streak and unlocks after miss', () => {
    useSettingsStore.setState({ weenieStartGapMs: 2000 });
    render(<App />);

    fireEvent.click(screen.getByTestId('mutator-blind'));
    fireEvent.click(screen.getByTestId('mutator-marked'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));

    // Countdown active: toggles are locked, TARGET badge already visible, centiseconds visible
    expect(screen.getByTestId('start-countdown')).toBeInTheDocument();
    expect(screen.getByTestId('mutator-marked')).toBeDisabled();
    expect(screen.getByTestId('mutator-blind')).toBeDisabled();
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');
    const target = useClassicMutatorsStore.getState().targetCs;
    expect(MARKED_TARGET_POOL).toContain(target);
    expect(screen.getByTestId('marked-target-badge')).toHaveTextContent(`TARGET ${formatTargetCs(target)}`);

    // Countdown finishes -> clock starts
    advance(2000);
    expect(useTimerStore.getState().phase).toBe('running');
    expect(screen.getByTestId('mutator-blind')).toBeDisabled();

    // Stop on target + 2 cs (within Weenie ±5 cs) -> hit
    advance(SLOT_ARM_DELAY_MS);
    now += 1000 + (target + 2) * 10;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(useGameStore.getState().score).toBe(1);
    expect(screen.getByTestId('mutator-blind')).toBeDisabled();

    // Miss on next chain (1000ms = :00, always outside any Marked Target window) -> toggles unlock
    chainAndStop(1000);
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    expect(screen.getByTestId('mutator-blind')).not.toBeDisabled();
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

  test('ignores stale removed mutator keys in Weenie localStorage without crashing while keeping marked', () => {
    localStorage.setItem(WEENIE_MUTATORS_KEY, JSON.stringify({
      marked: true,
      overclock: true,
      echo: true,
    }));
    localStorage.setItem(WEENIE_MUTATOR_BESTS_KEY, JSON.stringify({
      version: 1,
      combos: { marked: 8, overclock: 5, echo: 3 },
    }));
    useClassicMutatorsStore.getState().hydrateFromStorage();

    render(<App />);
    expect(screen.getByTestId('mutator-marked')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('mutator-blind')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('score-best-label')).toHaveTextContent('Mutator Best');
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('8');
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

describe('Blind Finish in Weenie Hut Jr', () => {
  test('hides only centiseconds from :65–:99 while running and snaps back immediately on Stop', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-blind'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));

    act(() => { useTimerStore.getState().setElapsedMs(1640); }); // :64 -> visible
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');

    act(() => { useTimerStore.getState().setElapsedMs(1650); }); // :65 -> hidden
    const csCol = screen.getByTestId('timer-centiseconds-col');
    expect(csCol).toHaveAttribute('data-blind-hidden', 'true');
    expect(csCol.style.opacity).toBe('0');
    expect(screen.getByTestId('timer-digits').style.opacity).toBe('');

    act(() => { useTimerStore.getState().setElapsedMs(1990); }); // :99 -> hidden
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'true');

    // Stopping inside hidden window (:97, a hit in Weenie ±5 cs) reveals centiseconds immediately
    advance(SLOT_ARM_DELAY_MS);
    now += 1970;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');
    expect(screen.getByTestId('timer-centiseconds-col').style.opacity).toBe('');
  });

  test('combined with Marked Target :25 in Weenie, honors 200ms grace and :90–:99/:00–:24 wrap', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0); // target :25
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-marked'));
    fireEvent.click(screen.getByTestId('mutator-blind'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));

    act(() => { useTimerStore.getState().setElapsedMs(100); }); // grace
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');

    act(() => { useTimerStore.getState().setElapsedMs(900); }); // :90 -> hidden
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'true');

    act(() => { useTimerStore.getState().setElapsedMs(1100); }); // :10 -> hidden
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'true');

    act(() => { useTimerStore.getState().setElapsedMs(1250); }); // :25 -> visible
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');
  });
});

describe('Per-mode + combo best isolation and unranked Submit gating in Weenie Hut Jr', () => {
  test('Weenie mutator bests are isolated from Classic mutator bests and vanilla Weenie progress', () => {
    // Seed existing Classic mutator bests and vanilla Weenie progress
    localStorage.setItem(CLASSIC_MUTATOR_BESTS_KEY, JSON.stringify({
      version: 1,
      combos: { blind: 9 },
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

    // Enable Blind Finish in Weenie -> Mutator Best (0), fresh streak (0)
    fireEvent.click(screen.getByTestId('mutator-blind'));
    expect(screen.getByTestId('score-best-label')).toHaveTextContent('Mutator Best');
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('0');
    expect(useGameStore.getState().score).toBe(0);

    // Score a streak of 2 in Weenie Blind Finish, then miss
    startAndStop(1000);
    chainAndStop(1040); // :04 hits in Weenie (±5 cs)
    chainAndStop(500);
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('2');
    expect(JSON.parse(localStorage.getItem(WEENIE_MUTATOR_BESTS_KEY)).combos.blind).toBe(2);

    // Existing Classic mutator best (9) is untouched
    expect(JSON.parse(localStorage.getItem(CLASSIC_MUTATOR_BESTS_KEY)).combos.blind).toBe(9);

    // Reset returns to idle without touching vanilla Weenie progress
    advance(400); // Reset arms after a miss
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.weenie).toEqual({
      best: 6,
      streak: 4,
      bestStreak: 6,
    });

    // Switching to Classic + Blind Finish reads existing Classic best (9)
    fireEvent.click(modeTab('Classic'));
    fireEvent.click(screen.getByTestId('mutator-blind'));
    expect(screen.getByTestId('score-best-label')).toHaveTextContent('Mutator Best');
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('9');

    // Switching back to Weenie and turning Blind Finish off restores vanilla Weenie PB (6) & streak (4)
    fireEvent.click(modeTab('Weenie Hut Jr'));
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('2');
    fireEvent.click(screen.getByTestId('mutator-blind'));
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

    fireEvent.click(screen.getByTestId('mutator-blind'));
    startAndStop(1000); // hit 1
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('mutator-unranked-note')).toHaveTextContent("Mutator runs aren't ranked");

    // Miss, then toggle Blind Finish off on stopped-fail -> finished run stays unranked
    chainAndStop(500);
    fireEvent.click(screen.getByTestId('mutator-blind'));
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('mutator-unranked-note')).toHaveTextContent("Mutator runs aren't ranked");

    // After Reset with mutators off, a vanilla Weenie hit can submit normally
    advance(400); // Reset arms after a miss
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    await act(async () => { await Promise.resolve(); });
    startAndStop(1000);
    expect(screen.getByRole('button', { name: /submit/i })).toBeInTheDocument();
  });

  test('Weenie Hut Jr rules panel describes the two mutators', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'How Weenie Hut Jr Works' }));
    const dialog = screen.getByRole('dialog', { name: 'How Weenie Hut Jr Works' });
    expect(dialog).toHaveTextContent(/Marked Target/i);
    expect(dialog).toHaveTextContent(/Blind Finish/i);
  });
});
