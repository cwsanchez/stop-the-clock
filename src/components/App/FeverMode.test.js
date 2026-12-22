import { render, screen, fireEvent, act } from '@testing-library/react';

// Fever Easy difficulty selection, judging window, local/signed-in score
// separation, end screen / share labels, and Play Again behavior through App.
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
let useAuthStore;
let useLeaderboardStore;
let PROGRESS_KEY;
let RULES_SEEN_KEY;
let SETTINGS_KEY;
let sounds;
let confetti;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('./App').default;
  useGameStore = require('../../stores/useGameStore').default;
  ({ default: useTimerStore, timerClock, getElapsedNow } = require('../../stores/useTimerStore'));
  useSettingsStore = require('../../stores/useSettingsStore').default;
  ({ SETTINGS_KEY } = require('../../stores/useSettingsStore'));
  useAuthStore = require('../../stores/useAuthStore').default;
  useLeaderboardStore = require('../../stores/useLeaderboardStore').default;
  ({ PROGRESS_KEY } = require('../../lib/localProgress'));
  ({ RULES_SEEN_KEY } = require('../../lib/rulesSeen'));
  sounds = require('../../hooks/useSound').mockSounds;
  confetti = require('canvas-confetti');
});

afterAll(() => {
  process.env = originalEnv;
});

let submitScore;
let fetchUserScores;

beforeEach(() => {
  jest.useFakeTimers();
  localStorage.clear();
  localStorage.setItem(RULES_SEEN_KEY, JSON.stringify({
    classic: true, weenie: true, fever: true, journey: true,
  }));
  timerClock.startTime = null;
  timerClock.baseElapsed = 0;
  useTimerStore.getState().resetTimer();
  useSettingsStore.setState({
    muted: false, weenieExtraEasy: false, weenieStartGapMs: 0, feverDifficulty: 'normal',
  });
  useAuthStore.setState({ user: null, profile: null });
  submitScore = jest.fn();
  fetchUserScores = jest.fn().mockResolvedValue({ highScore: 77, bestStreak: 0 });
  useLeaderboardStore.setState({ submitScore, fetchUserScores });
  useGameStore.getState().setMode('fever');
  useGameStore.setState({ personalBest: 0, bestStreak: 0 });
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  act(() => {
    useGameStore.getState().resetFever();
    useAuthStore.setState({ user: null, profile: null });
    jest.runOnlyPendingTimers();
  });
  jest.useRealTimers();
  jest.restoreAllMocks();
  Object.values(sounds).forEach((fn) => fn.mockClear());
  confetti.mockClear();
});

const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });
function advanceClockTo(ms) {
  advance(ms - getElapsedNow());
  expect(getElapsedNow()).toBe(ms);
}

const normalBtn = () => screen.queryByTestId('fever-difficulty-normal');
const easyBtn = () => screen.queryByTestId('fever-difficulty-easy');
const modeTab = (name) => screen.getAllByRole('button').find((b) => b.textContent.trim() === name);

function bestValue() {
  return screen.getByText(/^best$/i).parentElement.nextSibling.textContent;
}

function startFever() {
  fireEvent.click(screen.getByRole('button', { name: /start fever/i }));
  advance(50);
  expect(useGameStore.getState().feverRunActive).toBe(true);
}

function hitAt(ms) {
  advanceClockTo(ms);
  fireEvent.click(screen.getByRole('button', { name: /hit!/i }));
}

describe('Fever difficulty selector and persistence', () => {
  test('shows Normal (±0.05s) and Easy (±0.10s) only in Fever while idle, and persists selection', () => {
    const { unmount } = render(<App />);
    expect(normalBtn()).toHaveAttribute('aria-pressed', 'true');
    expect(easyBtn()).toHaveAttribute('aria-pressed', 'false');
    expect(normalBtn()).toHaveTextContent('±0.05s');
    expect(easyBtn()).toHaveTextContent('±0.10s');

    fireEvent.click(easyBtn());
    expect(easyBtn()).toHaveAttribute('aria-pressed', 'true');
    expect(normalBtn()).toHaveAttribute('aria-pressed', 'false');
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY))).toEqual({ feverDifficulty: 'easy' });
    expect(screen.getByTestId('fever-easy-hint')).toHaveTextContent("Easy runs aren't on the Fever leaderboard");

    // Hidden while a Fever run is active.
    startFever();
    expect(screen.queryByTestId('fever-difficulty-select')).not.toBeInTheDocument();

    // End the run and reset: Easy stays selected.
    hitAt(1500);
    expect(useGameStore.getState().feverEnded).toBe(true);
    expect(screen.queryByTestId('fever-difficulty-select')).not.toBeInTheDocument();
    advance(400); // Play Again arms after the run ends
    fireEvent.click(screen.getByRole('button', { name: /play again/i }));
    expect(easyBtn()).toHaveAttribute('aria-pressed', 'true');

    // Hidden on other modes.
    ['Classic', 'Casual', 'Journey'].forEach((name) => {
      fireEvent.click(modeTab(name));
      expect(screen.queryByTestId('fever-difficulty-select')).not.toBeInTheDocument();
    });

    // Reloading reads persisted Easy setting.
    unmount();
    useSettingsStore.setState(require('../../stores/useSettingsStore').readSettings());
    useGameStore.getState().setMode('fever');
    render(<App />);
    expect(easyBtn()).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Fever Easy hit window', () => {
  test('Easy accepts 8 cs off while Normal rejects it, Easy rejects >10 cs, and Perfect stays exact :00', () => {
    render(<App />);

    // Normal rejects 8 cs late (1080 ms).
    startFever();
    hitAt(1080);
    expect(useGameStore.getState().feverEnded).toBe(true);
    expect(useGameStore.getState().totalHits).toBe(0);
    advance(400); // Play Again arms after the run ends
    fireEvent.click(screen.getByRole('button', { name: /play again/i }));

    // Switch to Easy: 8 cs late (1080 ms) and 8 cs early (1920 ms) are near hits.
    fireEvent.click(easyBtn());
    startFever();
    hitAt(1080); // +8 cs: near hit
    expect(useGameStore.getState().feverRunActive).toBe(true);
    expect(useGameStore.getState().totalHits).toBe(1);
    expect(useGameStore.getState().currentMultiplier).toBe(1); // near hit doesn't grow multiplier

    hitAt(1920); // -8 cs: near hit
    expect(useGameStore.getState().feverRunActive).toBe(true);
    expect(useGameStore.getState().totalHits).toBe(2);
    expect(useGameStore.getState().currentMultiplier).toBe(1);

    hitAt(3000); // exact :00: Perfect hit bumps multiplier by +0.5x
    expect(useGameStore.getState().totalHits).toBe(3);
    expect(useGameStore.getState().currentMultiplier).toBe(1.5);

    hitAt(4110); // +11 cs: outside ±10 cs -> miss, run ends
    expect(useGameStore.getState().feverEnded).toBe(true);
    expect(useGameStore.getState().totalHits).toBe(3);
  });

  test('changing the setting mid-run or on the end screen does not affect the active/ended run', () => {
    render(<App />);
    fireEvent.click(easyBtn());
    startFever();

    // Mutate setting to normal mid-run: active run still uses Easy (±10 cs).
    act(() => { useSettingsStore.getState().setFeverDifficulty('normal'); });
    hitAt(1080); // 8 cs off: still accepted because run started on Easy
    expect(useGameStore.getState().feverRunActive).toBe(true);
    expect(useGameStore.getState().totalHits).toBe(1);

    hitAt(2500); // miss -> end run
    expect(useGameStore.getState().feverEnded).toBe(true);
    expect(useGameStore.getState().feverRunDifficulty).toBe('easy');
    expect(screen.getByTestId('fever-end-difficulty')).toHaveTextContent('Easy');
    expect(screen.getByTestId('fever-easy-note')).toHaveTextContent("Easy runs aren't on the Fever leaderboard");
    expect(screen.getByRole('button', { name: 'Share your Fever (Easy) result' })).toBeInTheDocument();

    // Saved to feverEasy, never to normal fever.
    const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY));
    expect(saved.modes.fever.best).toBe(0);
    expect(saved.modes.feverEasy.best).toBe(useGameStore.getState().score);
  });
});

describe('Fever score separation and Reset', () => {
  test('Easy and Normal local bests stay separate and Play Again keeps difficulty and shows its best', () => {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({
      version: 1,
      modes: {
        classic: { best: 0, streak: 0, bestStreak: 0 },
        weenie: { best: 0, streak: 0, bestStreak: 0 },
        fever: { best: 50, streak: 0, bestStreak: 0 },
        journey: { best: 0, streak: 0, bestStreak: 0 },
      },
    }));

    render(<App />);
    // Old progress without feverEasy loads Normal best 50 and Easy best 0.
    expect(bestValue()).toBe('50');
    fireEvent.click(easyBtn());
    expect(bestValue()).toBe('0');

    // Play an Easy run: 3 perfect hits then miss -> score > 0.
    startFever();
    hitAt(1000);
    hitAt(2000);
    hitAt(3000);
    hitAt(3500); // miss
    const easyScore = useGameStore.getState().score;
    expect(easyScore).toBeGreaterThan(0);

    // Easy end screen labels Easy and shares Fever (Easy).
    expect(screen.getByTestId('fever-end-difficulty')).toHaveTextContent('Easy');
    expect(screen.getByRole('button', { name: 'Share your Fever (Easy) result' })).toBeInTheDocument();

    // Only feverEasy changed; Normal Fever best is still 50.
    const afterEasy = JSON.parse(localStorage.getItem(PROGRESS_KEY));
    expect(afterEasy.modes.feverEasy.best).toBe(easyScore);
    expect(afterEasy.modes.fever.best).toBe(50);

    // Play Again keeps Easy selected and shows the new Easy best.
    advance(400); // Play Again arms after the run ends
    fireEvent.click(screen.getByRole('button', { name: /play again/i }));
    expect(easyBtn()).toHaveAttribute('aria-pressed', 'true');
    expect(bestValue()).toBe(String(easyScore));

    // Play a second Easy run that beats the previous Easy best -> NEW BEST!
    startFever();
    for (let s = 1; s <= 6; s += 1) {
      hitAt(s * 1000);
    }
    hitAt(6500);
    const higherEasyScore = useGameStore.getState().score;
    expect(higherEasyScore).toBeGreaterThan(easyScore);
    expect(screen.getByTestId('best-delta')).toHaveTextContent(/NEW BEST!/);
    advance(400); // Play Again arms after the run ends
    fireEvent.click(screen.getByRole('button', { name: /play again/i }));
    expect(bestValue()).toBe(String(higherEasyScore));

    // Switching back to Normal shows Normal's 50; a Normal run never changes feverEasy.
    fireEvent.click(normalBtn());
    expect(bestValue()).toBe('50');
    startFever();
    hitAt(1000);
    hitAt(1500);
    expect(screen.queryByTestId('fever-end-difficulty')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share your Fever result' })).toBeInTheDocument();
    expect(screen.getByTestId('best-delta')).toHaveTextContent(/Best 50 · .* short/);
    const afterNormal = JSON.parse(localStorage.getItem(PROGRESS_KEY));
    expect(afterNormal.modes.fever.best).toBe(50);
    expect(afterNormal.modes.feverEasy.best).toBe(higherEasyScore);
  });

  test('signed-in player: Easy Fever hides Submit, never submits, and uses local Easy best', async () => {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({
      version: 1,
      modes: { feverEasy: { best: 1, streak: 0, bestStreak: 0 } },
    }));
    useAuthStore.setState({ user: { id: 'user-1', email: 'test@example.com' } });

    render(<App />);
    // Normal Fever fetches from Supabase user scores (77).
    await act(async () => { await Promise.resolve(); });
    expect(fetchUserScores).toHaveBeenCalledWith('user-1', 'fever');
    expect(bestValue()).toBe('77');

    // Switching to Easy uses the local Easy best (1), not Supabase.
    fetchUserScores.mockClear();
    fireEvent.click(easyBtn());
    expect(fetchUserScores).not.toHaveBeenCalled();
    expect(bestValue()).toBe('1');

    // Play an Easy run and beat the local Easy best (1).
    startFever();
    hitAt(1000);
    hitAt(2000);
    hitAt(3000);
    hitAt(3500);
    const easyScore = useGameStore.getState().score;
    expect(easyScore).toBeGreaterThan(1);

    // Submit Score is hidden and note explains why; submitScore is never called.
    expect(screen.queryByRole('button', { name: /submit score/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('fever-easy-note')).toHaveTextContent("Easy runs aren't on the Fever leaderboard");
    expect(screen.getByTestId('best-delta')).toHaveTextContent(/NEW BEST!/);
    expect(submitScore).not.toHaveBeenCalled();

    // Play Again keeps Easy selected and shows the updated local Easy best.
    advance(400); // Play Again arms after the run ends
    fireEvent.click(screen.getByRole('button', { name: /play again/i }));
    expect(easyBtn()).toHaveAttribute('aria-pressed', 'true');
    expect(bestValue()).toBe(String(easyScore));
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.feverEasy.best).toBe(easyScore);

    // Switching back to Normal still loads the signed-in Normal Fever best (77).
    fireEvent.click(normalBtn());
    await act(async () => { await Promise.resolve(); });
    expect(fetchUserScores).toHaveBeenCalledWith('user-1', 'fever');
    expect(bestValue()).toBe('77');
  });
});
