import { render, screen, fireEvent, act } from '@testing-library/react';

// Milestone 4: Classic's fixed-slot Space / Enter Start → Stop → Chain,
// keyboard retries (Space / Enter / R on miss and end screens, with a
// double-tap guard), and Fever's live hit timing + honest "new best".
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
let getElapsedNow;
let useClassicMutatorsStore;
let useRunStatsStore;
let useSettingsStore;
let useAuthStore;
let stageFx;
let RULES_SEEN_KEY;
let SLOT_ARM_DELAY_MS;
let RETRY_ARM_DELAY_MS;
let confetti;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('./App').default;
  useGameStore = require('../../stores/useGameStore').default;
  ({ default: useTimerStore, timerClock, getElapsedNow } = require('../../stores/useTimerStore'));
  useClassicMutatorsStore = require('../../stores/useClassicMutatorsStore').default;
  useRunStatsStore = require('../../stores/useRunStatsStore').default;
  useSettingsStore = require('../../stores/useSettingsStore').default;
  useAuthStore = require('../../stores/useAuthStore').default;
  stageFx = require('../JourneyMode/stageFx');
  ({ RULES_SEEN_KEY } = require('../../lib/rulesSeen'));
  ({ SLOT_ARM_DELAY_MS, RETRY_ARM_DELAY_MS } = require('../Controls/Controls'));
  confetti = require('canvas-confetti');
});

afterAll(() => {
  process.env = originalEnv;
});

const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const phase = () => useTimerStore.getState().phase;
const score = () => useGameStore.getState().score;
const modeTab = (name) => screen.getAllByRole('button').find((b) => b.textContent.trim() === name);

// A fresh key press: keydown then keyup (on the window, focus on the body).
function tap(key) {
  fireEvent.keyDown(window, { key });
  fireEvent.keyUp(window, { key });
}
const space = () => tap(' ');

function resetCommon() {
  jest.useFakeTimers();
  localStorage.clear();
  localStorage.setItem(RULES_SEEN_KEY, JSON.stringify({
    classic: true, weenie: true, fever: true, journey: true,
  }));
  timerClock.startTime = null;
  timerClock.baseElapsed = 0;
  useTimerStore.getState().resetTimer();
  useClassicMutatorsStore.getState().hydrateFromStorage();
  useRunStatsStore.getState().clearAll();
  useAuthStore.setState({ user: null, profile: null });
  useSettingsStore.setState({
    muted: false, weenieExtraEasy: false, weenieStartGapMs: 0, feverDifficulty: 'normal',
  });
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
}

afterEach(() => {
  act(() => {
    useGameStore.getState().resetFever();
    jest.runOnlyPendingTimers();
  });
  jest.useRealTimers();
  jest.restoreAllMocks();
  confetti.mockClear();
  document.body.focus();
});

describe('Classic: fixed-slot Space / Enter Start → Stop → Chain', () => {
  // The game clock reads the mocked performance.now: move it with `now`.
  let now;
  beforeEach(() => {
    resetCommon();
    now = 1000;
    jest.spyOn(performance, 'now').mockImplementation(() => now);
    useGameStore.getState().setMode('classic');
    useGameStore.setState({ personalBest: 0, bestStreak: 0 });
  });

  // Space to Chain once it's armed, then wait for the clock and Stop to arm.
  function spaceChain() {
    advance(SLOT_ARM_DELAY_MS);
    space();
    advance(50);
    advance(SLOT_ARM_DELAY_MS);
    expect(phase()).toBe('running');
  }

  test('Space alone plays a whole streak: Start, Stop, Chain, Stop…', () => {
    render(<App />);
    space(); // Start
    expect(phase()).toBe('running');
    advance(SLOT_ARM_DELAY_MS);
    now += 1000;
    space(); // Stop on 01.00
    expect(phase()).toBe('stopped-success');
    expect(screen.getByTestId('classic-chain')).toHaveAttribute('data-primary-action');

    spaceChain();
    now += 2000;
    tap('Enter'); // Enter works the same
    expect(phase()).toBe('stopped-success');
    expect(score()).toBe(2);
  });

  test('a double tap at the stop cannot chain at once (Chain arms for 250 ms)', () => {
    render(<App />);
    space();
    advance(SLOT_ARM_DELAY_MS);
    now += 1000;
    space(); // hit
    space(); // the same press doubled: ignored
    advance(50);
    expect(phase()).toBe('stopped-success');
    // A Space pressed while Chain is arming and held past it never fires:
    // only its first keydown counts, and that one was too soon.
    fireEvent.keyDown(window, { key: ' ' });
    advance(SLOT_ARM_DELAY_MS);
    fireEvent.keyDown(window, { key: ' ', repeat: true });
    fireEvent.keyUp(window, { key: ' ' });
    advance(50);
    expect(phase()).toBe('stopped-success');
    space(); // a fresh press once armed chains
    advance(50);
    expect(phase()).toBe('running');
    expect(score()).toBe(1);
  });

  test('chains cleanly with Marked Target + Blind Finish, scoring against each new target', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0); // :25, then :33
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-marked'));
    fireEvent.click(screen.getByTestId('mutator-blind'));
    space();
    expect(useClassicMutatorsStore.getState().targetCs).toBe(25);
    advance(SLOT_ARM_DELAY_MS);
    now += 1250;
    space(); // 01.25: hit
    expect(phase()).toBe('stopped-success');
    expect(useClassicMutatorsStore.getState().targetCs).toBe(33);

    spaceChain();
    now += 1330;
    space(); // 01.33: hit
    expect(phase()).toBe('stopped-success');
    expect(score()).toBe(2);
    expect(useClassicMutatorsStore.getState().runMutators).toMatchObject({ marked: true, blind: true });
  });

  test('after a miss, Space waits out the arm delay, then Try Again starts a fresh run directly', () => {
    render(<App />);
    space();
    advance(SLOT_ARM_DELAY_MS);
    now += 1500;
    space(); // miss
    expect(phase()).toBe('stopped-fail');
    const tryAgain = screen.getByTestId('classic-try-again');
    expect(tryAgain).toHaveAttribute('data-primary-action');
    expect(screen.getByTestId('reset-button')).not.toHaveAttribute('data-primary-action');

    space(); // the press that missed, doubled: ignored
    advance(RETRY_ARM_DELAY_MS - 50);
    space(); // still too soon
    expect(phase()).toBe('stopped-fail');

    advance(50);
    space(); // Try Again starts a fresh attempt in one press
    expect(phase()).toBe('running');
  });

  test('R resets after a miss (once armed) and mid-streak, but never mid-run', () => {
    render(<App />);
    space();
    tap('r'); // running: no Reset on screen, nothing happens
    expect(phase()).toBe('running');
    advance(SLOT_ARM_DELAY_MS);
    now += 1000;
    space(); // hit
    tap('R'); // mid-streak Reset has no arm delay
    expect(phase()).toBe('idle');

    space();
    advance(SLOT_ARM_DELAY_MS);
    now += 1500;
    space(); // miss
    tap('r'); // too soon
    expect(phase()).toBe('stopped-fail');
    advance(RETRY_ARM_DELAY_MS);
    fireEvent.keyDown(window, { key: 'r', ctrlKey: true }); // Ctrl+R stays the browser's
    expect(phase()).toBe('stopped-fail');
    tap('r');
    expect(phase()).toBe('idle');
  });

  test('keys are not hijacked while typing or while a modal is open', () => {
    render(<App />);
    space();
    advance(SLOT_ARM_DELAY_MS);
    now += 1500;
    space(); // miss
    advance(RETRY_ARM_DELAY_MS);

    const input = document.createElement('input');
    document.body.appendChild(input);
    act(() => input.focus());
    fireEvent.keyDown(input, { key: 'r' });
    fireEvent.keyDown(input, { key: ' ' });
    expect(phase()).toBe('stopped-fail');
    act(() => input.blur());
    input.remove();

    const modal = document.createElement('div');
    modal.setAttribute('aria-modal', 'true');
    document.body.appendChild(modal);
    tap('r');
    space();
    expect(phase()).toBe('stopped-fail');
    modal.remove();

    tap('r');
    expect(phase()).toBe('idle');
  });

  test('Casual keeps its slot and gets one-press Space Try Again after a miss', () => {
    render(<App />);
    fireEvent.click(modeTab('Casual'));
    expect(screen.getByTestId('weenie-main-slot')).toBeInTheDocument();
    space();
    advance(SLOT_ARM_DELAY_MS);
    now += 1500;
    space(); // miss
    expect(phase()).toBe('stopped-fail');
    expect(screen.getByTestId('weenie-try-again')).toHaveAttribute('data-primary-action');
    space();
    expect(phase()).toBe('stopped-fail');
    advance(RETRY_ARM_DELAY_MS);
    space();
    expect(phase()).toBe('running');
  });
});

describe('Fever: keyboard Play Again, live hit timing, honest new best', () => {
  beforeEach(() => {
    resetCommon();
    useGameStore.getState().setMode('fever');
    useGameStore.setState({ personalBest: 0, bestStreak: 0 });
  });

  function advanceClockTo(ms) {
    advance(ms - getElapsedNow());
    expect(getElapsedNow()).toBe(ms);
  }
  function startFever() {
    space();
    advance(50);
    expect(useGameStore.getState().feverRunActive).toBe(true);
  }

  test('a held Space that misses never restarts; a fresh Space after the arm delay is Play Again', () => {
    render(<App />);
    startFever();
    advanceClockTo(1500);
    fireEvent.keyDown(window, { key: ' ' }); // off :00: a miss ends the run
    expect(useGameStore.getState().feverEnded).toBe(true);
    expect(screen.getByTestId('fever-play-again')).toHaveAttribute('data-primary-action');
    advance(RETRY_ARM_DELAY_MS);
    fireEvent.keyDown(window, { key: ' ', repeat: true }); // still held
    fireEvent.keyUp(window, { key: ' ' });
    expect(useGameStore.getState().feverEnded).toBe(true);

    space(); // fresh press: Play Again
    expect(useGameStore.getState().feverEnded).toBe(false);
    expect(screen.getByRole('button', { name: /start fever/i })).toBeInTheDocument();
  });

  test('a quick double tap at the end is ignored, then R plays again', () => {
    render(<App />);
    startFever();
    advanceClockTo(1500);
    space(); // miss
    space(); // doubled: ignored
    tap('r'); // too soon as well
    expect(useGameStore.getState().feverEnded).toBe(true);
    advance(RETRY_ARM_DELAY_MS);
    tap('r');
    expect(useGameStore.getState().feverEnded).toBe(false);
  });

  test('shows live hit timing during the run, and clears it when the run ends', () => {
    render(<App />);
    startFever();
    expect(screen.queryByTestId('hit-tier')).not.toBeInTheDocument();
    advanceClockTo(1000);
    space(); // dead on :00
    expect(screen.getByTestId('hit-tier')).toHaveTextContent(/^PERFECT$/);
    advanceClockTo(2030);
    space(); // 30 ms into the second: 21 ms past the :00 centisecond
    expect(screen.getByTestId('hit-tier')).toHaveTextContent(/· 21ms late$/);
    advanceClockTo(2960);
    space(); // 40 ms before :00 of 3.00, a hit (±5 cs)
    expect(screen.getByTestId('hit-tier')).toHaveTextContent(/· 40ms early$/);
    advanceClockTo(3500);
    space(); // miss: run ends
    expect(useGameStore.getState().feverEnded).toBe(true);
    expect(screen.queryByTestId('hit-tier')).not.toBeInTheDocument();
  });

  test('no mid-run "new best" when only the raw total beats the (efficiency-weighted) best', () => {
    const emitSpy = jest.spyOn(stageFx, 'emitStageFx');
    render(<App />);
    startFever();
    // The best is a final score; one perfect hit at 4.00 scores raw 1 but
    // only 1 × (1 hit / 4 s) = 0.25 if the run ended now.
    act(() => { useGameStore.setState({ personalBest: 0.5 }); });
    advanceClockTo(4000);
    space();
    const state = useGameStore.getState();
    expect(state.feverTotal).toBeGreaterThan(0.5); // the old check would have fired
    expect(confetti).not.toHaveBeenCalled();
    expect(emitSpy).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'newBest' }));
    expect(emitSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'celebrate', kind: 'perfect' }));
  });

  test('a run that would really beat the best still celebrates', () => {
    const emitSpy = jest.spyOn(stageFx, 'emitStageFx');
    render(<App />);
    startFever();
    act(() => { useGameStore.setState({ personalBest: 0.2 }); });
    advanceClockTo(4000);
    space(); // 0.25 > 0.2
    expect(confetti).toHaveBeenCalled();
    expect(emitSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'celebrate', kind: 'newBest' }));
  });
});
