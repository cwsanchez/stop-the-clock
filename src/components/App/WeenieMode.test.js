import { render, screen, fireEvent, act } from '@testing-library/react';

// Weenie Hut Jr's own options (Extra easy, start gap) and its Chain button,
// played through the real App. Fake timers throughout: no real waiting.
jest.mock('canvas-confetti', () => jest.fn());
jest.mock('../../hooks/useSound', () => {
  const mockSounds = {};
  ['playSuccess', 'playFail', 'playNewBest', 'playFeverHit', 'playFeverPerfect',
    'playMultiplierChime', 'playFeverEnd', 'playLifeLost', 'playBossDefeat',
    'playPowerUp', 'playShieldBreak', 'playHitTier', 'playPowerUpUse', 'playBossEscape'].forEach((name) => { mockSounds[name] = jest.fn(); });
  return { __esModule: true, default: () => mockSounds, mockSounds };
});

const originalEnv = process.env;
let App;
let useGameStore;
let useTimerStore;
let timerClock;
let useSettingsStore;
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
  useTimerStore = require('../../stores/useTimerStore').default;
  timerClock = require('../../stores/useTimerStore').timerClock;
  useSettingsStore = require('../../stores/useSettingsStore').default;
  SETTINGS_KEY = require('../../stores/useSettingsStore').SETTINGS_KEY;
  PROGRESS_KEY = require('../../lib/localProgress').PROGRESS_KEY;
  RULES_SEEN_KEY = require('../../lib/rulesSeen').RULES_SEEN_KEY;
  sounds = require('../../hooks/useSound').mockSounds;
  confetti = require('canvas-confetti');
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
  useGameStore.getState().setMode('weenie');
  useGameStore.setState({ personalBest: 0, bestStreak: 0 });
});

afterEach(() => {
  act(() => { jest.runOnlyPendingTimers(); });
  jest.useRealTimers();
  jest.restoreAllMocks();
  Object.values(sounds).forEach((fn) => fn.mockClear());
  confetti.mockClear();
});

const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const extraEasyBox = () => screen.queryByRole('checkbox', { name: /extra easy/i });

function modeTab(name) {
  return screen.getAllByRole('button').find((b) => b.textContent.trim() === name);
}

function bestValue() {
  return screen.getByText(/^best$/i).parentElement.nextSibling.textContent;
}

// The streak on screen animates, so read the number it shows from the store.
const streak = () => useGameStore.getState().score;

// Start, let `ms` of game clock pass, then Stop (keyboard-style click so it
// is judged at exactly that time). Advances past the Stop button's arming
// delay first, so the press counts.
function playOneStop(ms) {
  fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
  advance(400);
  now += ms;
  fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
}

describe('Extra easy', () => {
  test('the toggle shows only in Weenie Hut Jr, and only while idle', () => {
    render(<App />);
    expect(extraEasyBox()).toBeInTheDocument();
    expect(extraEasyBox()).not.toBeChecked();
    expect(screen.getByTestId('weenie-options')).toHaveTextContent('±0.1s window (normally ±0.05s)');

    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    expect(extraEasyBox()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));

    ['Classic', 'Fever', 'Journey'].forEach((name) => {
      act(() => { useTimerStore.getState().resetTimer(); });
      fireEvent.click(modeTab(name));
      expect(extraEasyBox()).not.toBeInTheDocument();
    });
  });

  test('widens the window to ±10 cs, and only in Weenie', () => {
    render(<App />);
    playOneStop(3080); // 03.08: a miss on normal Weenie (±5 cs)
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));

    fireEvent.click(extraEasyBox());
    expect(useSettingsStore.getState().weenieExtraEasy).toBe(true);
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY))).toEqual({ weenieExtraEasy: true });
    playOneStop(3080);
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    playOneStop(3110); // 03.11: outside even ±10 cs
    expect(useTimerStore.getState().phase).toBe('stopped-fail');

    // Classic ignores the setting.
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    fireEvent.click(modeTab('Classic'));
    playOneStop(3010);
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
  });

  test('the mode hint and footer show the window in use', () => {
    render(<App />);
    expect(screen.getByText(/^±0\.05s forgiveness — you got this/)).toBeInTheDocument();
    expect(screen.getByText(/Stop near :00 \(±0\.05s\)/)).toBeInTheDocument();
    fireEvent.click(extraEasyBox());
    expect(screen.getByText(/^±0\.1s forgiveness \(extra easy\)/)).toBeInTheDocument();
    expect(screen.getByText(/Stop near :00 \(±0\.1s\)/)).toBeInTheDocument();
  });

  test('runs are unranked: no Best, no saved streak, no celebration, and it says so', () => {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({
      version: 1, modes: { weenie: { best: 1, streak: 1, bestStreak: 1 } },
    }));
    render(<App />);
    expect(bestValue()).toBe('1');
    expect(streak()).toBe(1); // a guest's saved streak carries on…

    fireEvent.click(extraEasyBox());
    expect(streak()).toBe(0); // …but not into an Extra easy run

    playOneStop(2000);
    fireEvent.click(screen.getByRole('button', { name: /chain/i }));
    advance(400);
    now += 1000;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
    advance(400);
    expect(streak()).toBe(2);
    expect(bestValue()).toBe('1');
    expect(useGameStore.getState().isNewBest).toBe(false);
    expect(sounds.playNewBest).not.toHaveBeenCalled();
    expect(confetti).not.toHaveBeenCalled();
    expect(screen.getByTestId('unranked-note')).toHaveTextContent("Extra easy runs aren't ranked");
    // The saved normal Weenie progress is untouched, even by Reset.
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.weenie)
      .toEqual({ best: 1, streak: 1, bestStreak: 1 });

    // Turning it off brings the saved ranked streak back.
    fireEvent.click(extraEasyBox());
    expect(streak()).toBe(1);
  });
});
