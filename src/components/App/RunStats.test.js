import { render, screen, fireEvent, act, within } from '@testing-library/react';

jest.mock('canvas-confetti', () => jest.fn());
jest.mock('../../hooks/useSound', () => {
  const mockSounds = {};
  ['playSuccess', 'playFail', 'playNewBest', 'playFeverHit', 'playFeverPerfect',
    'playMultiplierChime', 'playFeverEnd', 'playLifeLost', 'playBossDefeat',
    'playPowerUp', 'playShieldBreak', 'playHitTier', 'playPowerUpUse', 'playBossEscape', 'playOrbPop'].forEach((name) => { mockSounds[name] = jest.fn(); });
  return { __esModule: true, default: () => mockSounds, mockSounds };
});

// Offline, like a fresh clone. Fake timers drive Date.now(),
// performance.now() (the game clock) and animation frames together.
const originalEnv = process.env;
let App;
let useGameStore;
let useTimerStore;
let timerClock;
let getElapsedNow;
let useJourneyStore;
let useRunStatsStore;
let useLeaderboardStore;
let PROGRESS_KEY;
let RULES_SEEN_KEY;
let DAILY_KEY;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('./App').default;
  useGameStore = require('../../stores/useGameStore').default;
  ({ default: useTimerStore, timerClock, getElapsedNow } = require('../../stores/useTimerStore'));
  useJourneyStore = require('../../stores/useJourneyStore').default;
  useRunStatsStore = require('../../stores/useRunStatsStore').default;
  useLeaderboardStore = require('../../stores/useLeaderboardStore').default;
  ({ PROGRESS_KEY } = require('../../lib/localProgress'));
  ({ RULES_SEEN_KEY } = require('../../lib/rulesSeen'));
  ({ DAILY_KEY } = require('../../lib/dailyBest'));
});

afterAll(() => {
  process.env = originalEnv;
});

let submitScore;
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 16, 10, 0, 0)); // local 16 Dec 2026
  localStorage.clear();
  localStorage.setItem(RULES_SEEN_KEY, JSON.stringify({
    classic: true, weenie: true, fever: true, journey: true,
  }));
  timerClock.startTime = null;
  timerClock.baseElapsed = 0;
  useTimerStore.getState().resetTimer();
  useJourneyStore.getState().resetJourney();
  useGameStore.getState().setMode('classic');
  useRunStatsStore.getState().clearAll();
  submitScore = jest.fn();
  useLeaderboardStore.setState({ submitScore });
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  act(() => useJourneyStore.getState().resetJourney());
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });
function advanceClockTo(ms) {
  advance(ms - getElapsedNow());
  expect(getElapsedNow()).toBe(ms);
}
const button = (name) => screen.getByRole('button', { name });
const modeTab = (name) => screen.getAllByRole('button').find((b) => b.textContent.trim() === name);

describe('Classic: offsets recorded, histogram + Share after the miss', () => {
  test('a streak of two then a miss', () => {
    render(<App />);
    fireEvent.click(button(/^start$/i));
    advanceClockTo(2000);
    fireEvent.click(button(/^stop$/i)); // 02:00 hit
    expect(screen.queryByTestId('run-summary')).not.toBeInTheDocument(); // not mid-streak

    advance(400); // Chain arms
    fireEvent.click(button(/chain/i));
    advance(50);
    advanceClockTo(1000);
    fireEvent.click(button(/^stop$/i)); // 01:00 hit
    advance(400); // Chain arms
    fireEvent.click(button(/chain/i));
    advance(50);
    advanceClockTo(1980);
    fireEvent.click(button(/^stop$/i)); // 01:98: early by 0.02s, a miss

    // Scoring unchanged by recording.
    expect(useGameStore.getState().score).toBe(2);
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.classic).toEqual({ best: 2, streak: 0, bestStreak: 2 });

    expect(useRunStatsStore.getState().offsets.classic.map((e) => e.cs)).toEqual([0, 0, -2]);
    const summary = screen.getByTestId('run-summary');
    expect(within(summary).getByTestId('accuracy-summary')).toHaveTextContent('avg 7 ms early · 2 of 3 perfect');
    expect(within(summary).getByRole('button', { name: 'Share your Classic result' })).toBeInTheDocument();

    // Reset ends it: summary gone, fresh log.
    advance(400); // Reset arms after a miss
    fireEvent.click(button(/reset/i));
    expect(screen.queryByTestId('run-summary')).not.toBeInTheDocument();
    expect(useRunStatsStore.getState().offsets.classic).toEqual([]);
  });

  test('Share copies the streak text with the emoji grid', async () => {
    const writeText = jest.fn().mockResolvedValue();
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<App />);
    fireEvent.click(button(/^start$/i));
    advanceClockTo(1000);
    fireEvent.click(button(/^stop$/i));
    advance(400); // Chain arms
    fireEvent.click(button(/chain/i));
    advance(50);
    advanceClockTo(1300);
    fireEvent.click(button(/^stop$/i));
    await act(async () => { fireEvent.click(button(/share your classic result/i)); });
    expect(writeText).toHaveBeenCalledWith(
      '⏱️ Stop the Clock! Classic — Streak 1\n🟩🟥\navg 146 ms late · 1 of 2 perfect',
    );
    expect(screen.getByTestId('share-feedback')).toHaveTextContent('Copied!');
    delete window.navigator.clipboard;
  });

  test('switching mode starts a fresh log', () => {
    render(<App />);
    fireEvent.click(button(/^start$/i));
    advanceClockTo(1500);
    fireEvent.click(button(/^stop$/i));
    expect(useRunStatsStore.getState().offsets.classic).toHaveLength(1);
    advance(400); // Reset arms after a miss
    fireEvent.click(button(/reset/i));
    fireEvent.click(button(/^start$/i));
    advanceClockTo(1000);
    fireEvent.click(button(/^stop$/i));
    advance(400); // Reset arms after a miss
    fireEvent.click(button(/reset/i));
    fireEvent.click(modeTab('Weenie Hut Jr') || screen.getAllByRole('button').find((b) => /weenie/i.test(b.textContent)));
    expect(useRunStatsStore.getState().offsets.classic).toEqual([]);
  });
});

test('Weenie on Extra easy: the summary is labelled Extra easy', () => {
  localStorage.setItem('stc:v1:settings', JSON.stringify({ weenieExtraEasy: true }));
  const useSettingsStore = require('../../stores/useSettingsStore').default;
  useSettingsStore.setState({ weenieExtraEasy: true });
  useGameStore.getState().setMode('weenie');
  render(<App />);
  fireEvent.click(button(/^start$/i));
  advanceClockTo(1400);
  fireEvent.click(screen.getByTestId('weenie-stop')); // miss
  expect(button('Share your Weenie Hut Jr (Extra easy) result')).toBeInTheDocument();
  act(() => { useSettingsStore.setState({ weenieExtraEasy: false }); });
});

test('Fever: each judged press is recorded; the end screen shows the histogram and Share', () => {
  useGameStore.getState().setMode('fever');
  render(<App />);
  fireEvent.click(button(/start fever/i));
  advance(50);
  const start = getElapsedNow();
  advanceClockTo(start + 1000 - (start % 1000)); // next :00
  fireEvent.click(button(/hit!/i));
  advance(30);
  fireEvent.click(button(/hit!/i)); // same window: ignored, not recorded
  advanceClockTo(getElapsedNow() + 970 + 1000 + 20); // :02 late by 2 cs (window ±5)
  fireEvent.click(button(/hit!/i));
  advance(600); // the next window, 0.38 s early
  fireEvent.click(button(/hit!/i)); // miss: run ends

  const log = useRunStatsStore.getState().offsets.fever;
  expect(log.map((e) => [e.cs, e.hit])).toEqual([[0, true], [2, true], [-38, false]]);
  expect(useGameStore.getState().totalHits).toBe(2);
  expect(screen.getByText(/fever run complete/i)).toBeInTheDocument();
  expect(screen.getByTestId('accuracy-summary')).toHaveTextContent('1 of 3 perfect');
  expect(button('Share your Fever result')).toBeInTheDocument();

  // Play Again → Start clears the log.
  advance(400); // Play Again arms after the run ends
  fireEvent.click(button(/play again/i));
  fireEvent.click(button(/start fever/i));
  expect(useRunStatsStore.getState().offsets.fever).toEqual([]);
  act(() => { useGameStore.getState().resetFever(); });
});

describe('Daily Challenge', () => {
  function endJourneyRun() {
    fireEvent.click(button(/end run/i));
    const confirm = screen.getByRole('dialog', { name: /end this run/i });
    fireEvent.click(within(confirm).getByRole('button', { name: /end run/i }));
  }

  function playDaily(hits) {
    fireEvent.click(screen.getByTestId('daily-start'));
    advance(50);
    expect(useJourneyStore.getState().journeyActive).toBe(true);
    for (let s = 1; s <= hits; s += 1) {
      advanceClockTo(s * 1000);
      fireEvent.click(button(/hit!/i));
    }
    advanceClockTo(hits * 1000 + 300);
    endJourneyRun();
  }

  test('entry from the mode switcher: date, best, attempt rule; a daily run plays on Normal', () => {
    render(<App />);
    const link = screen.getByTestId('daily-link');
    expect(link).toHaveTextContent(/daily challenge/i);
    expect(link).toHaveTextContent(/16/);
    expect(link).toHaveTextContent('best 0.0');
    fireEvent.click(link);
    expect(useGameStore.getState().mode).toBe('journey');

    const card = screen.getByTestId('daily-challenge-card');
    expect(within(card).getByTestId('daily-rule')).toHaveTextContent(/best score today counts/i);
    expect(within(card).getByTestId('daily-best')).toHaveTextContent("Today's best 0.0");

    // The player's own pick is Insanity; the daily still plays Normal.
    fireEvent.click(button(/insanity/i));
    fireEvent.click(screen.getByTestId('daily-start'));
    advance(50);
    expect(useJourneyStore.getState()).toMatchObject({ difficulty: 'normal', daily: { date: '2026-12-16' } });
  });

  test('a finished daily: result, histogram, Share; saved as today\'s best; no leaderboard, no normal best', () => {
    useGameStore.getState().setMode('journey');
    render(<App />);
    playDaily(3);

    expect(screen.getByText(/daily challenge complete/i)).toBeInTheDocument();
    const score = useJourneyStore.getState().finalScore;
    expect(score).toBeGreaterThan(0);
    const result = screen.getByTestId('daily-result');
    expect(result).toHaveTextContent(`Today's best ${score.toFixed(1)}`);
    expect(result).toHaveTextContent('1 try');
    expect(result).toHaveTextContent(/new best today/i);
    expect(result).toHaveTextContent(/not sent to the leaderboards/i);
    expect(screen.getByTestId('accuracy-summary')).toHaveTextContent('3 of 3 perfect');
    expect(button('Share your Journey (Normal) result')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit score/i })).not.toBeInTheDocument();

    expect(JSON.parse(localStorage.getItem(DAILY_KEY)).days['2026-12-16']).toEqual({ best: score, attempts: 1 });
    // The normal Journey best and the leaderboards are untouched.
    const progress = JSON.parse(localStorage.getItem(PROGRESS_KEY));
    expect(progress ? progress.modes.journey.best : 0).toBe(0);
    expect(submitScore).not.toHaveBeenCalled();
  });

  test('a worse retry keeps the best; the next day starts from 0', () => {
    useGameStore.getState().setMode('journey');
    render(<App />);
    playDaily(4);
    const best = useJourneyStore.getState().finalScore;
    advance(400); // Play Again arms after the run ends
  fireEvent.click(button(/play again/i));
    playDaily(1);
    expect(useJourneyStore.getState().finalScore).toBeLessThan(best);
    expect(screen.getByTestId('daily-result')).toHaveTextContent(`Today's best ${best.toFixed(1)} · 2 tries`);
    expect(screen.getByTestId('daily-result')).not.toHaveTextContent(/new best today/i);
    advance(400); // Play Again arms after the run ends
  fireEvent.click(button(/play again/i));
    expect(screen.getByTestId('daily-best')).toHaveTextContent(`Today's best ${best.toFixed(1)}`);

    // Next local day: a new seed and an empty best; yesterday is history.
    act(() => { jest.setSystemTime(new Date(2026, 11, 17, 0, 0, 5)); });
    fireEvent.click(button(/easy/i)); // any re-render
    expect(screen.getByTestId('daily-best')).toHaveTextContent("Today's best 0.0");
    expect(within(screen.getByTestId('daily-history')).getByText(best.toFixed(1))).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('daily-start'));
    advance(50);
    expect(useJourneyStore.getState().daily.date).toBe('2026-12-17');
  });

  test('a normal Journey run after a daily is saved as normal again', () => {
    useGameStore.getState().setMode('journey');
    render(<App />);
    playDaily(2);
    advance(400); // Play Again arms after the run ends
  fireEvent.click(button(/play again/i));
    fireEvent.click(button(/begin journey/i));
    advance(50);
    expect(useJourneyStore.getState().daily).toBeNull();
    advanceClockTo(1000);
    fireEvent.click(button(/hit!/i));
    advanceClockTo(1300);
    endJourneyRun();
    expect(screen.getByText(/^journey complete/i)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.journey.best).toBeGreaterThan(0);
    expect(JSON.parse(localStorage.getItem(DAILY_KEY)).days['2026-12-16'].attempts).toBe(1);
  });

  test('Easy / Normal toggle (M6): defaults to Normal; an Easy daily records only the Easy best', () => {
    useGameStore.getState().setMode('journey');
    render(<App />);
    expect(screen.getByTestId('daily-difficulty-normal')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('daily-difficulty-easy')).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(screen.getByTestId('daily-difficulty-easy'));
    expect(screen.getByTestId('daily-difficulty-easy')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('daily-challenge-card')).toHaveTextContent(/seeded Journey on Easy/);

    playDaily(3);
    expect(useJourneyStore.getState()).toMatchObject({ difficulty: 'easy', daily: { mutators: { difficulty: 'easy' } } });
    const score = useJourneyStore.getState().finalScore;
    expect(screen.getByTestId('daily-result')).toHaveTextContent(/Daily Challenge · Easy/);
    expect(screen.getByTestId('daily-result')).toHaveTextContent(`Today's best ${score.toFixed(1)}`);
    expect(JSON.parse(localStorage.getItem(DAILY_KEY)).days['2026-12-16']).toEqual({
      best: 0, attempts: 0, easy: { best: score, attempts: 1 },
    });
    // Daily runs never touch the normal Journey best.
    const progress = JSON.parse(localStorage.getItem(PROGRESS_KEY));
    expect(progress ? progress.modes.journey.best : 0).toBe(0);

    // Back on the start screen the card shows the selected difficulty's best.
    advance(400);
    fireEvent.click(button(/play again/i));
    expect(screen.getByTestId('daily-difficulty-normal')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('daily-best')).toHaveTextContent("Today's best 0.0");
    fireEvent.click(screen.getByTestId('daily-difficulty-easy'));
    expect(screen.getByTestId('daily-best')).toHaveTextContent(`Today's best ${score.toFixed(1)} · 1 try`);
  });
});
