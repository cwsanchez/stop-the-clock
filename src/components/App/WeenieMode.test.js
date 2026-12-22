import { render, screen, fireEvent, act } from '@testing-library/react';

// Weenie Hut Jr's own options (Extra easy, Countdown) and its Chain button,
// played through the real App. Fake timers throughout: no real waiting.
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
    advance(400); // Reset arms after a miss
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
    advance(400); // Reset arms after a miss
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
    advance(400);
    fireEvent.click(screen.getByRole('button', { name: /chain/i }));
    advance(50); // the clock restarts…
    advance(400); // …and Stop arms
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

describe('Countdown', () => {
  const slider = () => screen.queryByRole('slider', { name: /^countdown/i });
  const countdownEl = () => screen.queryByTestId('start-countdown');
  const phase = () => useTimerStore.getState().phase;

  test('a slider from 0 to 5 s in 0.5 s steps, shown only in Weenie while idle, saved locally', () => {
    render(<App />);
    expect(slider()).toHaveAttribute('min', '0');
    expect(slider()).toHaveAttribute('max', '5000');
    expect(slider()).toHaveAttribute('step', '500');
    expect(slider()).toHaveValue('0');
    expect(screen.getByText('Countdown: 0.0 s')).toBeInTheDocument();
    expect(screen.getByText('The clock starts as soon as you press Start')).toBeInTheDocument();

    fireEvent.change(slider(), { target: { value: '2000' } });
    expect(screen.getByText('Countdown: 2.0 s')).toBeInTheDocument();
    expect(screen.getByText('Seconds to get ready before the clock starts')).toBeInTheDocument();
    expect(slider()).toHaveAccessibleName('Countdown: 2.0 s');
    expect(screen.queryByText(/start gap/i)).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY))).toEqual({ weenieStartGapMs: 2000 });

    fireEvent.click(modeTab('Classic'));
    expect(slider()).not.toBeInTheDocument();
  });

  test('a value saved under the old weenieStartGapMs field still loads', () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ weenieStartGapMs: 1500 }));
    // What the store does on load (see useSettingsStore's readSettings).
    useSettingsStore.setState(require('../../stores/useSettingsStore').readSettings());
    render(<App />);
    expect(slider()).toHaveValue('1500');
    expect(screen.getByText('Countdown: 1.5 s')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    expect(countdownEl()).toHaveAccessibleName('Starting in 2');
  });

  test('with no gap, Start starts the clock at once (as before)', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    expect(phase()).toBe('running');
    expect(countdownEl()).not.toBeInTheDocument();
  });

  test('counts 3… 2… 1… for a 2.5 s gap, then starts the clock', () => {
    useSettingsStore.setState({ weenieStartGapMs: 2500 });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    expect(phase()).toBe('idle');
    expect(countdownEl()).toHaveAccessibleName('Starting in 3');
    expect(slider()).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(start|stop)$/i })).not.toBeInTheDocument();

    advance(500);
    expect(countdownEl()).toHaveAccessibleName('Starting in 2');
    advance(1000);
    expect(countdownEl()).toHaveAccessibleName('Starting in 1');
    advance(999);
    expect(phase()).toBe('idle');
    advance(1);
    expect(phase()).toBe('running');
    expect(countdownEl()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^stop$/i })).toBeInTheDocument();
  });

  test('presses and Space / Enter during the countdown never stop the clock', () => {
    useSettingsStore.setState({ weenieStartGapMs: 2000 });
    render(<App />);
    fireEvent.keyDown(window, { key: ' ' }); // Space presses Start
    fireEvent.keyUp(window, { key: ' ' });
    expect(countdownEl()).toBeInTheDocument();

    advance(500);
    ['Enter', ' '].forEach((key) => {
      fireEvent.keyDown(window, { key });
      fireEvent.keyUp(window, { key });
    });
    fireEvent.pointerDown(countdownEl());
    fireEvent.click(countdownEl());
    expect(phase()).toBe('idle');
    expect(sounds.playFail).not.toHaveBeenCalled();
    expect(sounds.playSuccess).not.toHaveBeenCalled();

    advance(1500);
    expect(phase()).toBe('running'); // the countdown carried on regardless
  });

  test('Reset cancels the countdown, with no timer left to start the clock', () => {
    useSettingsStore.setState({ weenieStartGapMs: 3000 });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    advance(1200);
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(countdownEl()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^start$/i })).toBeInTheDocument();
    expect(slider()).toBeInTheDocument();
    advance(10000);
    expect(phase()).toBe('idle');

    // A new Start counts from the full gap again.
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    expect(countdownEl()).toHaveAccessibleName('Starting in 3');
    advance(2999);
    expect(phase()).toBe('idle');
    advance(1);
    expect(phase()).toBe('running');
  });

  test('switching mode cancels the countdown', () => {
    useSettingsStore.setState({ weenieStartGapMs: 3000 });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    advance(1000);
    fireEvent.click(modeTab('Classic'));
    expect(countdownEl()).not.toBeInTheDocument();
    advance(10000);
    expect(phase()).toBe('idle');
    expect(useGameStore.getState().mode).toBe('classic');
  });

  test('unmounting mid-countdown leaves no timer behind', () => {
    useSettingsStore.setState({ weenieStartGapMs: 3000 });
    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    unmount();
    advance(10000);
    expect(phase()).toBe('idle');
  });

  test('Classic ignores the gap', () => {
    useSettingsStore.setState({ weenieStartGapMs: 3000 });
    render(<App />);
    fireEvent.click(modeTab('Classic'));
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    expect(phase()).toBe('running');
  });
});

describe('Chain sits where Stop was', () => {
  const { SLOT_ARM_DELAY_MS } = require('../Controls/Controls');
  const phase = () => useTimerStore.getState().phase;
  const slot = () => screen.getByTestId('weenie-main-slot');
  const chainBtn = () => screen.queryByRole('button', { name: /chain/i });
  const stopBtn = () => screen.queryByRole('button', { name: /^stop$/i });
  const space = () => {
    fireEvent.keyDown(window, { key: ' ' });
    fireEvent.keyUp(window, { key: ' ' });
  };

  // Start and land a hit at 01.00, pressing Stop once it is armed.
  function hit() {
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    advance(SLOT_ARM_DELAY_MS);
    now += 1000;
    fireEvent.click(stopBtn());
    expect(phase()).toBe('stopped-success');
  }

  test('after a hit, Chain replaces Stop in the same slot, at the same size; Submit / Reset go below', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    const stop = stopBtn();
    expect(slot()).toContainElement(stop);
    const stopClasses = stop.className;
    advance(SLOT_ARM_DELAY_MS);
    now += 1000;
    fireEvent.click(stop);

    const chain = chainBtn();
    expect(slot()).toContainElement(chain);
    expect(stopBtn()).not.toBeInTheDocument();
    // Same size classes as Stop had; only the colours differ.
    const size = (cls) => cls.split(/\s+/).filter((c) => /^(w-|h-|px-|py-|text-sm|rounded-)/.test(c)).sort();
    expect(size(chain.className)).toEqual(size(stopClasses));
    expect(size(chain.className)).toEqual(expect.arrayContaining(['w-44', 'h-[46px]']));
    // Chain is the primary action (Space / Enter), and alone in the slot.
    expect(chain).toHaveAttribute('data-primary-action');
    expect(slot().querySelectorAll('button')).toHaveLength(1);
    const reset = screen.getByRole('button', { name: /reset/i });
    expect(slot()).not.toContainElement(reset);
  });

  test('a quick second press after Stop does not chain; a later one does', () => {
    render(<App />);
    hit();
    fireEvent.click(chainBtn()); // the double click's second press
    advance(SLOT_ARM_DELAY_MS - 1);
    fireEvent.click(chainBtn());
    expect(phase()).toBe('stopped-success');
    advance(1);
    fireEvent.click(chainBtn());
    advance(50); // Chain restarts the clock after 50 ms
    expect(phase()).toBe('running');
  });

  test('a quick second press after Chain does not stop the restarted clock', () => {
    render(<App />);
    hit();
    advance(SLOT_ARM_DELAY_MS);
    fireEvent.click(chainBtn());
    advance(50);
    expect(phase()).toBe('running');
    fireEvent.click(stopBtn()); // too soon: ignored, not a miss
    expect(phase()).toBe('running');
    expect(sounds.playFail).not.toHaveBeenCalled();
    advance(SLOT_ARM_DELAY_MS);
    now += 1000;
    fireEvent.click(stopBtn());
    expect(phase()).toBe('stopped-success');
    expect(useGameStore.getState().score).toBe(2);
  });

  test('Space chains after a hit, but not as an instant second press', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    advance(SLOT_ARM_DELAY_MS);
    now += 1000;
    space(); // Stop
    expect(phase()).toBe('stopped-success');
    space(); // straight away: ignored
    expect(phase()).toBe('stopped-success');
    advance(SLOT_ARM_DELAY_MS);
    space(); // Chain
    advance(50);
    expect(phase()).toBe('running');
    space(); // straight away: ignored
    expect(phase()).toBe('running');
  });

  test('after a miss Try Again sits in the slot and Reset is below', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    advance(SLOT_ARM_DELAY_MS);
    now += 500;
    fireEvent.click(stopBtn());
    expect(phase()).toBe('stopped-fail');
    const tryAgain = screen.getByTestId('weenie-try-again');
    expect(slot()).toContainElement(tryAgain);
    expect(tryAgain).toHaveAttribute('data-primary-action');
    expect(screen.getByRole('button', { name: /reset/i })).toBeInTheDocument();
    expect(slot()).not.toContainElement(screen.getByRole('button', { name: /reset/i }));
  });

  test('Classic gets the same fixed slot: Chain replaces Stop, armed, primary for Space / Enter', () => {
    render(<App />);
    fireEvent.click(modeTab('Classic'));
    expect(screen.queryByTestId('weenie-main-slot')).not.toBeInTheDocument();
    const classicSlot = screen.getByTestId('classic-main-slot');
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    const stop = stopBtn();
    expect(classicSlot).toContainElement(stop);
    fireEvent.click(stop); // at once: ignored, Stop is still arming
    expect(phase()).toBe('running');
    advance(SLOT_ARM_DELAY_MS);
    now += 1000;
    fireEvent.click(stop);
    expect(phase()).toBe('stopped-success');
    const chain = chainBtn();
    expect(classicSlot).toContainElement(chain);
    expect(chain).toHaveAttribute('data-primary-action');
    expect(chain.className).toBe(stop.className.replace(/neon-pink/g, 'neon-green'));
    expect(classicSlot).not.toContainElement(screen.getByRole('button', { name: /reset/i }));
    space(); // at once: ignored, Chain is still arming
    advance(50);
    expect(phase()).toBe('stopped-success');
    advance(SLOT_ARM_DELAY_MS);
    space();
    advance(50);
    expect(phase()).toBe('running');
  });
});
