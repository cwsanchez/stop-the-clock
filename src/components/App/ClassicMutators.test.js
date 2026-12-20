import { render, screen, fireEvent, act, within } from '@testing-library/react';
import {
  MARKED_TARGET_POOL,
  ECHO_GHOST_OPACITY,
  formatTargetCs,
} from '../../game/classicMutators';
import {
  CLASSIC_MUTATORS_KEY,
  CLASSIC_MUTATOR_BESTS_KEY,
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
let useClassicMutatorsStore;
let useRunStatsStore;
let useAuthStore;
let PROGRESS_KEY;
let RULES_SEEN_KEY;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('./App').default;
  useGameStore = require('../../stores/useGameStore').default;
  ({ default: useTimerStore, timerClock } = require('../../stores/useTimerStore'));
  useClassicMutatorsStore = require('../../stores/useClassicMutatorsStore').default;
  useRunStatsStore = require('../../stores/useRunStatsStore').default;
  useAuthStore = require('../../stores/useAuthStore').default;
  PROGRESS_KEY = require('../../lib/localProgress').PROGRESS_KEY;
  RULES_SEEN_KEY = require('../../lib/rulesSeen').RULES_SEEN_KEY;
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
  useClassicMutatorsStore.getState().hydrateFromStorage();
  useRunStatsStore.getState().clearAll();
  useAuthStore.setState({ user: null });
  useGameStore.getState().setMode('classic');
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
  now += realMs;
  fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
}

function chainAndStop(realMs) {
  fireEvent.click(screen.getByRole('button', { name: /chain/i }));
  advance(50);
  now += realMs;
  fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
}

describe('Classic Mutators toggles, persistence, and locking', () => {
  test('defaults all off, shown in Classic and Weenie Hut Jr, hidden in Fever/Journey, persisted under stc:v1:classicMutators', () => {
    const { unmount } = render(<App />);

    const marked = screen.getByTestId('mutator-marked');
    const overclock = screen.getByTestId('mutator-overclock');
    const echo = screen.getByTestId('mutator-echo');

    expect(marked).toHaveAttribute('aria-pressed', 'false');
    expect(overclock).toHaveAttribute('aria-pressed', 'false');
    expect(echo).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(marked);
    fireEvent.click(overclock);
    expect(marked).toHaveAttribute('aria-pressed', 'true');
    expect(overclock).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(localStorage.getItem(CLASSIC_MUTATORS_KEY))).toEqual({
      marked: true,
      overclock: true,
      echo: false,
    });

    // Visible in Weenie Hut Jr (with its own separate default-off selection)
    fireEvent.click(modeTab('Weenie Hut Jr'));
    expect(screen.getByTestId('classic-mutators')).toBeInTheDocument();
    expect(screen.getByTestId('mutator-marked')).toHaveAttribute('aria-pressed', 'false');

    // Hidden in Fever and Journey
    ['Fever', 'Journey'].forEach((name) => {
      fireEvent.click(modeTab(name));
      expect(screen.queryByTestId('classic-mutators')).not.toBeInTheDocument();
    });

    // Persisted across reload
    unmount();
    useGameStore.getState().setMode('classic');
    useClassicMutatorsStore.getState().hydrateFromStorage();
    render(<App />);
    expect(screen.getByTestId('mutator-marked')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('mutator-overclock')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('mutator-echo')).toHaveAttribute('aria-pressed', 'false');
  });

  test('toggles are locked during an active run and unlocked again after a miss', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-overclock'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));

    // Locked while running
    expect(screen.getByTestId('mutator-marked')).toBeDisabled();
    expect(screen.getByTestId('mutator-overclock')).toBeDisabled();
    expect(screen.getByTestId('mutator-echo')).toBeDisabled();
    expect(screen.getByTestId('mutator-overclock')).toHaveAttribute('aria-pressed', 'true');

    // Hit at 800ms real (= 1000ms clock): still locked mid-streak (stopped-success)
    now += 800;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(screen.getByTestId('mutator-overclock')).toBeDisabled();

    // Miss on next chain: unlocked again after run ends
    chainAndStop(500);
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    expect(screen.getByTestId('mutator-overclock')).not.toBeDisabled();
  });
});

describe('Marked Target mutator', () => {
  test('shows glowing TARGET badge on Start, scores against target, advances without repeat, and computes relative offset', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-marked'));
    // Idle: badge not shown until Start
    expect(screen.queryByTestId('marked-target-badge')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    const firstTarget = useClassicMutatorsStore.getState().targetCs;
    expect(MARKED_TARGET_POOL).toContain(firstTarget);
    expect(screen.getByTestId('marked-target-badge')).toHaveTextContent(`TARGET ${formatTargetCs(firstTarget)}`);

    // Stop exactly on the marked target -> scores & readout is Perfect
    now += 1000 + firstTarget * 10;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(useGameStore.getState().score).toBe(1);
    expect(screen.getByTestId('press-offset')).toHaveTextContent('Perfect');

    // Next target picked after hit and never repeats previous target
    const secondTarget = useClassicMutatorsStore.getState().targetCs;
    expect(MARKED_TARGET_POOL).toContain(secondTarget);
    expect(secondTarget).not.toBe(firstTarget);
    expect(screen.getByTestId('marked-target-badge')).toHaveTextContent(`TARGET ${formatTargetCs(secondTarget)}`);

    // Chain and miss 3 cs late relative to secondTarget
    chainAndStop(1000 + (secondTarget + 3) * 10);
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    expect(screen.getByTestId('press-offset')).toHaveTextContent('Late by 0.03s');

    // Accuracy stats are relative to each press's target (0 cs on hit, +3 cs on miss)
    expect(useRunStatsStore.getState().offsets.classic.map((e) => e.cs)).toEqual([0, 3]);
    expect(screen.getByTestId('run-summary-mutators')).toHaveTextContent('Marked Target');
  });

  test('stopping on :00 misses when Marked Target is active', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-marked'));
    startAndStop(2000); // :00
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    expect(useGameStore.getState().score).toBe(0);
  });
});

describe('Overclock mutator', () => {
  test('real elapsed 800ms maps to 1000ms (:00) and scores; 1000ms maps to 1250ms (:25) and misses', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-overclock'));

    // 800ms real * 1.25 = 1000ms clock (:00) -> hit, frozen display matches judged value
    startAndStop(800);
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(useTimerStore.getState().elapsedMs).toBe(1000);
    expect(screen.getByTestId('timer-centiseconds')).toHaveTextContent('00');
    expect(useGameStore.getState().score).toBe(1);

    // Chaining preserves 1.25x speed
    chainAndStop(800);
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(useTimerStore.getState().elapsedMs).toBe(1000);
    expect(useGameStore.getState().score).toBe(2);

    // 1000ms real (would score at 1x) * 1.25 = 1250ms (:25) -> miss
    chainAndStop(1000);
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    expect(useTimerStore.getState().elapsedMs).toBe(1250);
    expect(screen.getByTestId('timer-centiseconds')).toHaveTextContent('25');
    expect(screen.getByTestId('press-offset')).toHaveTextContent('Late by 0.25s');

    // Reset restores normal timer scale and other modes are unaffected
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(timerClock.speedScale).toBe(1);
    fireEvent.click(modeTab('Weenie Hut Jr'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    advance(400);
    now += 1000;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
    expect(useTimerStore.getState().elapsedMs).toBe(1000);
  });
});

describe('Echo mutator', () => {
  test('dims digits mid-second while running, keeps them visible when stopped, and keeps target badge visible', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-echo'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));

    // Mid-second (:50): dimmed
    act(() => { useTimerStore.getState().setElapsedMs(1500); });
    const digits = screen.getByTestId('timer-digits');
    expect(digits).toHaveAttribute('data-echo-hidden', 'true');
    expect(digits.style.opacity).toBe(String(ECHO_GHOST_OPACITY));

    // Near :00 (:90): visible again
    act(() => { useTimerStore.getState().setElapsedMs(1900); });
    expect(screen.getByTestId('timer-digits')).toHaveAttribute('data-echo-hidden', 'false');
    expect(screen.getByTestId('timer-digits').style.opacity).toBe('');

    // Stopping inside the Echo window makes digits visible immediately
    now += 1500;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    expect(screen.getByTestId('timer-digits')).toHaveAttribute('data-echo-hidden', 'false');
  });

  test('combined with Marked Target, dims only :10–:18 and keeps the TARGET badge visible', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-marked'));
    fireEvent.click(screen.getByTestId('mutator-echo'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));

    act(() => { useTimerStore.getState().setElapsedMs(1150); }); // :15 -> dimmed
    expect(screen.getByTestId('timer-digits')).toHaveAttribute('data-echo-hidden', 'true');
    // Target badge is outside timer-digits so it stays fully visible
    const badge = screen.getByTestId('marked-target-badge');
    expect(badge).toBeInTheDocument();
    expect(screen.getByTestId('timer-digits')).not.toContainElement(badge);

    // Visible again before the earliest target (:25)
    act(() => { useTimerStore.getState().setElapsedMs(1250); });
    expect(screen.getByTestId('timer-digits')).toHaveAttribute('data-echo-hidden', 'false');
  });
});

describe('Personal best, saved streak isolation, and unranked Submit gating', () => {
  test('mutator runs track combo PB separately and never touch vanilla Classic PB or saved streak', () => {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({
      version: 1,
      modes: { classic: { best: 5, streak: 3, bestStreak: 5 } },
    }));

    render(<App />);
    // Vanilla Classic loads saved best (5) and guest streak (3)
    expect(screen.getByTestId('score-best-label')).toHaveTextContent(/^Best$/);
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('5');
    expect(useGameStore.getState().score).toBe(3);

    // Turn on Overclock + Echo -> switches to Mutator Best (0) and fresh streak (0)
    fireEvent.click(screen.getByTestId('mutator-overclock'));
    fireEvent.click(screen.getByTestId('mutator-echo'));
    expect(screen.getByTestId('score-best-label')).toHaveTextContent('Mutator Best');
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('0');
    expect(useGameStore.getState().score).toBe(0);

    // Score a streak of 2 in Overclock + Echo, then miss
    startAndStop(800); // 1000ms -> hit 1
    chainAndStop(800); // 1000ms -> hit 2
    chainAndStop(500); // 625ms -> miss
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('2');
    expect(JSON.parse(localStorage.getItem(CLASSIC_MUTATOR_BESTS_KEY)).combos['overclock+echo']).toBe(2);

    // RunSummary lists both active mutators
    const summary = screen.getByTestId('run-summary');
    expect(within(summary).getByTestId('run-summary-mutators')).toHaveTextContent('Overclock');
    expect(within(summary).getByTestId('run-summary-mutators')).toHaveTextContent('Echo');

    // Vanilla Classic progress is completely untouched even after Reset
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.classic).toEqual({
      best: 5,
      streak: 3,
      bestStreak: 5,
    });

    // Turning mutators back OFF restores vanilla Classic PB (5) and guest streak (3)
    fireEvent.click(screen.getByTestId('mutator-overclock'));
    fireEvent.click(screen.getByTestId('mutator-echo'));
    expect(screen.getByTestId('score-best-label')).toHaveTextContent(/^Best$/);
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('5');
    expect(useGameStore.getState().score).toBe(3);
  });

  test('hides leaderboard Submit on mutator runs even when signed in', async () => {
    useAuthStore.setState({ user: { id: 'u1' } });
    render(<App />);
    await act(async () => { await Promise.resolve(); });
    fireEvent.click(screen.getByTestId('mutator-overclock'));

    startAndStop(800); // hit 1
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('mutator-unranked-note')).toHaveTextContent("Mutator runs aren't ranked");

    // Even if user toggles Overclock off on stopped-fail, finished mutator run stays unranked
    chainAndStop(500); // miss
    fireEvent.click(screen.getByTestId('mutator-overclock'));
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('mutator-unranked-note')).toHaveTextContent("Mutator runs aren't ranked");

    // After Reset with mutators off, a vanilla Classic hit can submit normally
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    await act(async () => { await Promise.resolve(); });
    startAndStop(1000);
    expect(screen.getByRole('button', { name: /submit/i })).toBeInTheDocument();
  });

  test('all three mutators combine cleanly (Marked Target + Overclock + Echo)', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-marked'));
    fireEvent.click(screen.getByTestId('mutator-overclock'));
    fireEvent.click(screen.getByTestId('mutator-echo'));

    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    const target = useClassicMutatorsStore.getState().targetCs;
    expect(MARKED_TARGET_POOL).toContain(target);

    // Real elapsed required to hit clock time (1000 + target * 10) at 1.25x:
    const desiredClockMs = 1000 + target * 10;
    const realMs = desiredClockMs / 1.25;
    now += realMs;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));

    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(useTimerStore.getState().elapsedMs).toBe(desiredClockMs);
    expect(screen.getByTestId('press-offset')).toHaveTextContent('Perfect');
    expect(JSON.parse(localStorage.getItem(CLASSIC_MUTATOR_BESTS_KEY)).combos['marked+overclock+echo']).toBe(1);
  });

  test('Classic rules panel describes the three mutators', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'How Classic Works' }));
    const dialog = screen.getByRole('dialog', { name: 'How Classic Works' });
    expect(dialog).toHaveTextContent(/Marked Target/i);
    expect(dialog).toHaveTextContent(/Overclock/i);
    expect(dialog).toHaveTextContent(/Echo/i);
  });
});
