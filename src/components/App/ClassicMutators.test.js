import { render, screen, fireEvent, act, within } from '@testing-library/react';
import {
  MARKED_TARGET_POOL,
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
// Classic's Stop / Chain (250 ms) and Reset after a miss (400 ms) ignore
// presses for a moment after they appear: wait that out, then press.
const clickArmed = (name) => {
  advance(400);
  fireEvent.click(screen.getByRole('button', { name }));
};

function startAndStop(realMs) {
  fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
  now += realMs;
  clickArmed(/^stop$/i);
}

function chainAndStop(realMs) {
  clickArmed(/chain/i);
  advance(50);
  now += realMs;
  clickArmed(/^stop$/i);
}

describe('Classic Mutators toggles, persistence, and locking', () => {
  test('renders exactly two pills (Marked Target, Blind Finish) in Classic, Weenie, and Fever, hidden in Journey, persisted under stc:v1:classicMutators', () => {
    const { unmount } = render(<App />);

    const mutatorsEl = screen.getByTestId('classic-mutators');
    expect(within(mutatorsEl).getAllByRole('button')).toHaveLength(2);

    const marked = screen.getByTestId('mutator-marked');
    const blind = screen.getByTestId('mutator-blind');
    expect(marked).toHaveTextContent('Marked Target');
    expect(blind).toHaveTextContent('Blind Finish');
    expect(marked).toHaveAttribute('aria-pressed', 'false');
    expect(blind).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(marked);
    fireEvent.click(blind);
    expect(marked).toHaveAttribute('aria-pressed', 'true');
    expect(blind).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(localStorage.getItem(CLASSIC_MUTATORS_KEY))).toEqual({
      marked: true,
      blind: true,
    });

    // Visible in Weenie Hut Jr (exactly 2 pills, separate default-off selection)
    fireEvent.click(modeTab('Weenie Hut Jr'));
    const weenieMutators = screen.getByTestId('classic-mutators');
    expect(within(weenieMutators).getAllByRole('button')).toHaveLength(2);
    expect(screen.getByTestId('mutator-marked')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('mutator-blind')).toHaveAttribute('aria-pressed', 'false');

    // Visible in Fever (exactly 2 pills, separate default-off selection)
    fireEvent.click(modeTab('Fever'));
    const feverMutators = screen.getByTestId('classic-mutators');
    expect(within(feverMutators).getAllByRole('button')).toHaveLength(2);
    expect(screen.getByTestId('mutator-marked')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('mutator-blind')).toHaveAttribute('aria-pressed', 'false');

    // Hidden in Journey
    fireEvent.click(modeTab('Journey'));
    expect(screen.queryByTestId('classic-mutators')).not.toBeInTheDocument();

    // Persisted across reload
    unmount();
    useGameStore.getState().setMode('classic');
    useClassicMutatorsStore.getState().hydrateFromStorage();
    render(<App />);
    expect(screen.getByTestId('mutator-marked')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('mutator-blind')).toHaveAttribute('aria-pressed', 'true');
  });

  test('toggles are locked during an active run and unlocked again after a miss', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-blind'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));

    // Locked while running
    expect(screen.getByTestId('mutator-marked')).toBeDisabled();
    expect(screen.getByTestId('mutator-blind')).toBeDisabled();
    expect(screen.getByTestId('mutator-blind')).toHaveAttribute('aria-pressed', 'true');

    // Hit at 1000ms (:00): still locked mid-streak (stopped-success)
    now += 1000;
    clickArmed(/^stop$/i);
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(screen.getByTestId('mutator-blind')).toBeDisabled();

    // Miss on next chain: unlocked again after run ends
    chainAndStop(500);
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    expect(screen.getByTestId('mutator-blind')).not.toBeDisabled();
  });

  test('ignores stale removed mutator keys in localStorage without crashing while keeping marked', () => {
    localStorage.setItem(CLASSIC_MUTATORS_KEY, JSON.stringify({
      marked: true,
      overclock: true,
      echo: true,
    }));
    localStorage.setItem(CLASSIC_MUTATOR_BESTS_KEY, JSON.stringify({
      version: 1,
      combos: { marked: 6, overclock: 9, 'marked+echo': 4 },
    }));
    useClassicMutatorsStore.getState().hydrateFromStorage();

    render(<App />);
    expect(screen.getByTestId('mutator-marked')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('mutator-blind')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('score-best-label')).toHaveTextContent('Mutator Best');
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('6');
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
    clickArmed(/^stop$/i);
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

describe('Blind Finish mutator', () => {
  test('hides only centiseconds from :65–:99 for target :00, keeps min/sec visible, and snaps back on Stop', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-blind'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));

    // :64 -> visible
    act(() => { useTimerStore.getState().setElapsedMs(1640); });
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');
    expect(screen.getByTestId('timer-centiseconds-col').style.opacity).toBe('');
    expect(screen.getByTestId('timer-digits').style.opacity).toBe('');

    // :65 and :99 -> ONLY centiseconds column is opacity 0; minutes & seconds stay visible
    act(() => { useTimerStore.getState().setElapsedMs(1650); });
    const csCol = screen.getByTestId('timer-centiseconds-col');
    expect(csCol).toHaveAttribute('data-blind-hidden', 'true');
    expect(csCol.style.opacity).toBe('0');
    expect(screen.getByTestId('timer-digits').style.opacity).toBe('');

    act(() => { useTimerStore.getState().setElapsedMs(1990); });
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'true');
    expect(screen.getByTestId('timer-centiseconds-col').style.opacity).toBe('0');

    // :00 -> visible again
    act(() => { useTimerStore.getState().setElapsedMs(2000); });
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');
    expect(screen.getByTestId('timer-centiseconds-col').style.opacity).toBe('');

    // Stopping inside the hidden window (:80) immediately snaps centiseconds back to visible
    act(() => { useTimerStore.getState().setElapsedMs(1800); });
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'true');
    now += 1800;
    clickArmed(/^stop$/i);
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');
    expect(screen.getByTestId('timer-centiseconds-col').style.opacity).toBe('');
  });

  test('combined with Marked Target :25, respects 200ms start/chain grace, wraps :90–:99/:00–:24, and keeps TARGET badge visible', () => {
    // Math.random() = 0 picks index 0 -> :25 on first run, then :33 on chain
    jest.spyOn(Math, 'random').mockReturnValue(0);
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-marked'));
    fireEvent.click(screen.getByTestId('mutator-blind'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));

    expect(useClassicMutatorsStore.getState().targetCs).toBe(25);
    const badge = screen.getByTestId('marked-target-badge');
    expect(badge).toHaveTextContent('TARGET :25');
    expect(screen.getByTestId('timer-centiseconds-col')).not.toContainElement(badge);

    // First 200 ms grace: visible even though :00–:19 is within 35 cs of :25
    act(() => { useTimerStore.getState().setElapsedMs(0); });
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');
    act(() => { useTimerStore.getState().setElapsedMs(199); });
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');

    // Past 200 ms (:20, :24): hidden
    act(() => { useTimerStore.getState().setElapsedMs(200); });
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'true');
    expect(screen.getByTestId('timer-centiseconds-col').style.opacity).toBe('0');

    // :25 and :89: visible
    act(() => { useTimerStore.getState().setElapsedMs(250); });
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');
    act(() => { useTimerStore.getState().setElapsedMs(890); });
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');

    // Wrap across :00 -> :90, :99, 1.00 (:00), 1.24 (:24) hidden; 1.25 (:25) visible
    [900, 990, 1000, 1240].forEach((ms) => {
      act(() => { useTimerStore.getState().setElapsedMs(ms); });
      expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'true');
    });
    act(() => { useTimerStore.getState().setElapsedMs(1250); });
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');

    // Score a hit on :25 and Chain -> new target :33, elapsedMs resets to 0 so 200ms grace applies again
    now += 1250;
    clickArmed(/^stop$/i);
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(useClassicMutatorsStore.getState().targetCs).toBe(33);
    expect(JSON.parse(localStorage.getItem(CLASSIC_MUTATOR_BESTS_KEY)).combos['marked+blind']).toBe(1);

    clickArmed(/chain/i);
    advance(50);
    // At 100 ms (:10, within 35 cs of :33), 200 ms grace keeps centiseconds visible
    act(() => { useTimerStore.getState().setElapsedMs(100); });
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');
    // At 200 ms (:20, within 35 cs of :33), now hidden
    act(() => { useTimerStore.getState().setElapsedMs(200); });
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'true');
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

    // Turn on Marked Target + Blind Finish -> switches to Mutator Best (0) and fresh streak (0)
    fireEvent.click(screen.getByTestId('mutator-marked'));
    fireEvent.click(screen.getByTestId('mutator-blind'));
    expect(screen.getByTestId('score-best-label')).toHaveTextContent('Mutator Best');
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('0');
    expect(useGameStore.getState().score).toBe(0);

    // Score a streak of 2 in Marked Target + Blind Finish, then miss
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    const t1 = useClassicMutatorsStore.getState().targetCs;
    now += 1000 + t1 * 10;
    clickArmed(/^stop$/i);
    const t2 = useClassicMutatorsStore.getState().targetCs;
    chainAndStop(1000 + t2 * 10);
    chainAndStop(1000); // :00 always misses Marked Target
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('2');
    expect(JSON.parse(localStorage.getItem(CLASSIC_MUTATOR_BESTS_KEY)).combos['marked+blind']).toBe(2);

    // RunSummary lists both active mutators
    const summary = screen.getByTestId('run-summary');
    expect(within(summary).getByTestId('run-summary-mutators')).toHaveTextContent('Marked Target');
    expect(within(summary).getByTestId('run-summary-mutators')).toHaveTextContent('Blind Finish');

    // Vanilla Classic progress is completely untouched even after Reset
    clickArmed(/reset/i);
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.classic).toEqual({
      best: 5,
      streak: 3,
      bestStreak: 5,
    });

    // Turning mutators back OFF restores vanilla Classic PB (5) and guest streak (3)
    fireEvent.click(screen.getByTestId('mutator-marked'));
    fireEvent.click(screen.getByTestId('mutator-blind'));
    expect(screen.getByTestId('score-best-label')).toHaveTextContent(/^Best$/);
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('5');
    expect(useGameStore.getState().score).toBe(3);
  });

  test('hides leaderboard Submit on mutator runs even when signed in', async () => {
    useAuthStore.setState({ user: { id: 'u1' } });
    render(<App />);
    await act(async () => { await Promise.resolve(); });
    fireEvent.click(screen.getByTestId('mutator-blind'));

    startAndStop(1000); // hit 1
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('mutator-unranked-note')).toHaveTextContent("Mutator runs aren't ranked");

    // Even if user toggles Blind Finish off on stopped-fail, finished mutator run stays unranked
    chainAndStop(500); // miss
    fireEvent.click(screen.getByTestId('mutator-blind'));
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('mutator-unranked-note')).toHaveTextContent("Mutator runs aren't ranked");

    // After Reset with mutators off, a vanilla Classic hit can submit normally
    clickArmed(/reset/i);
    await act(async () => { await Promise.resolve(); });
    startAndStop(1000);
    expect(screen.getByRole('button', { name: /submit/i })).toBeInTheDocument();
  });

  test('Classic rules panel describes the two mutators', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'How Classic Works' }));
    const dialog = screen.getByRole('dialog', { name: 'How Classic Works' });
    expect(dialog).toHaveTextContent(/Marked Target/i);
    expect(dialog).toHaveTextContent(/Blind Finish/i);
  });
});
