import { render, screen, fireEvent, act } from '@testing-library/react';

// Render the app the way a fresh clone runs it: no Supabase env vars.
// supabaseConfigured is computed at import time, so clear the vars and
// load App afterwards.
const originalEnv = process.env;
let App;
let useGameStore;
let useTimerStore;
let timerClock;
let PROGRESS_KEY;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('./App').default;
  useGameStore = require('../../stores/useGameStore').default;
  useTimerStore = require('../../stores/useTimerStore').default;
  timerClock = require('../../stores/useTimerStore').timerClock;
  PROGRESS_KEY = require('../../lib/localProgress').PROGRESS_KEY;
});

afterAll(() => {
  process.env = originalEnv;
});

let now = 0;
beforeEach(() => {
  localStorage.clear();
  now = 1000;
  jest.spyOn(performance, 'now').mockImplementation(() => now);
  freshTimer();
  useGameStore.getState().setMode('classic');
});

function freshTimer() {
  timerClock.startTime = null;
  timerClock.baseElapsed = 0;
  useTimerStore.getState().resetTimer();
}

afterEach(() => {
  jest.restoreAllMocks();
});

function bestValue() {
  return screen.getByText(/^best$/i).parentElement.nextSibling.textContent;
}

// The streak number animates with AnimatePresence, so outgoing values can
// linger in the DOM; the newest one is rendered last.
function streakValue() {
  return screen.getByText(/^streak$/i).parentElement.parentElement.lastElementChild.textContent;
}

// Start, let `ms` pass on the (mocked) clock, then Stop via keyboard-style
// activation so the press is judged at exactly that time.
function playOneStop(ms) {
  fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
  now += ms;
  fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
}

test('renders without Supabase configured, offline as a guest', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: /stop the clock/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^start$/i })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument();
  expect(screen.getAllByText(/leaderboards need supabase/i).length).toBeGreaterThan(0);
});

test('hides the sign-in hint when Supabase is not configured', () => {
  render(<App />);
  expect(screen.queryByText(/sign in to save scores/i)).not.toBeInTheDocument();
  // still hidden after a stop, when the hint used to appear
  playOneStop(3970);
  expect(screen.queryByText(/sign in to save scores/i)).not.toBeInTheDocument();
});

test('shows early / late / perfect after a Classic stop, from the judged time', () => {
  render(<App />);
  playOneStop(3970); // 03.97 -> missed, early by 0.03s
  expect(screen.getByTestId('press-offset')).toHaveTextContent('Early by 0.03s');
  fireEvent.click(screen.getByRole('button', { name: /reset/i }));
  expect(screen.queryByTestId('press-offset')).not.toBeInTheDocument();

  playOneStop(2004); // 02.00 -> hit
  expect(screen.getByTestId('press-offset')).toHaveTextContent('Perfect');
});

test('offline best and streak are saved locally and shown after reload', () => {
  const { unmount } = render(<App />);
  expect(bestValue()).toBe('0');

  playOneStop(2000); // hit
  fireEvent.click(screen.getByRole('button', { name: /chain/i }));
  return new Promise((resolve) => setTimeout(resolve, 80)).then(() => {
    now += 1000;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i })); // 01.00 -> hit
    expect(streakValue()).toBe('2');

    const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY));
    expect(saved.version).toBe(1);
    expect(saved.modes.classic).toEqual({ best: 2, streak: 2, bestStreak: 2 });

    // "Reload": fresh game state, same storage.
    unmount();
    freshTimer();
    useGameStore.setState({ score: 0, personalBest: 0, bestStreak: 0 });
    render(<App />);
    expect(bestValue()).toBe('2');
    expect(streakValue()).toBe('2');

    // A miss ends the stored streak but keeps the best.
    playOneStop(1500);
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.classic)
      .toEqual({ best: 2, streak: 0, bestStreak: 2 });
  });
});

test('corrupt saved progress does not break the app', () => {
  localStorage.setItem(PROGRESS_KEY, '{not json');
  render(<App />);
  expect(bestValue()).toBe('0');
});

test('mute toggle is remembered', () => {
  const { unmount } = render(<App />);
  const btn = screen.getByRole('button', { name: /mute sound/i });
  expect(btn).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(btn);
  expect(btn).toHaveAttribute('aria-pressed', 'true');
  expect(JSON.parse(localStorage.getItem('stc:v1:settings'))).toEqual({ muted: true });
  unmount();
  render(<App />);
  expect(screen.getByRole('button', { name: /mute sound/i })).toHaveAttribute('aria-pressed', 'true');
});

test('a clicked mode tab gives up focus so Space starts the game', () => {
  render(<App />);
  const tab = screen.getAllByRole('button').find((b) => /weenie hut jr/i.test(b.textContent));
  tab.focus();
  fireEvent.click(tab, { detail: 1 }); // a mouse click
  expect(document.activeElement).not.toBe(tab);
  fireEvent.keyDown(window, { key: ' ' });
  fireEvent.keyUp(window, { key: ' ' });
  expect(useTimerStore.getState().phase).toBe('running');
});
