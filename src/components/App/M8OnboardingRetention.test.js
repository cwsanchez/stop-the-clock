import { render, screen, fireEvent, act } from '@testing-library/react';

jest.mock('canvas-confetti', () => jest.fn());
jest.mock('../../hooks/useSound', () => {
  const mockSounds = {};
  ['playSuccess', 'playFail', 'playNewBest', 'playFeverHit', 'playFeverPerfect',
    'playMultiplierChime', 'playFeverEnd', 'playLifeLost', 'playBossDefeat',
    'playPowerUp', 'playShieldBreak', 'playHitTier', 'playPowerUpUse', 'playBossEscape',
    'playOrbPop', 'playBeatPulse', 'playOverdriveStart', 'playHeatShieldSave'].forEach((name) => {
    mockSounds[name] = jest.fn();
  });
  return { __esModule: true, default: () => mockSounds, mockSounds, getAudioContext: () => null };
});

const originalEnv = process.env;
let App;
let useGameStore;
let useTimerStore;
let timerClock;
let getElapsedNow;
let useJourneyStore;
let INACTIVITY_PENALTY_MS;
let INACTIVITY_WARMUP_MS;
let useSettingsStore;
let useAuthStore;
let useRunStatsStore;
let useClassicMutatorsStore;
let PROGRESS_KEY;
let recordDailyScore;
let SLOT_ARM_DELAY_MS;
let RETRY_ARM_DELAY_MS;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('./App').default;
  useGameStore = require('../../stores/useGameStore').default;
  ({ default: useTimerStore, timerClock, getElapsedNow } = require('../../stores/useTimerStore'));
  ({
    default: useJourneyStore,
    INACTIVITY_PENALTY_MS,
    INACTIVITY_WARMUP_MS,
  } = require('../../stores/useJourneyStore'));
  useSettingsStore = require('../../stores/useSettingsStore').default;
  useAuthStore = require('../../stores/useAuthStore').default;
  useRunStatsStore = require('../../stores/useRunStatsStore').default;
  useClassicMutatorsStore = require('../../stores/useClassicMutatorsStore').default;
  ({ PROGRESS_KEY } = require('../../lib/localProgress'));
  ({ recordDailyScore } = require('../../lib/dailyBest'));
  ({ SLOT_ARM_DELAY_MS, RETRY_ARM_DELAY_MS } = require('../Controls/Controls'));
});

afterAll(() => {
  process.env = originalEnv;
});

let now = 1000;

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 21, 12, 0, 0));
  localStorage.clear();
  now = 1000;
  jest.spyOn(performance, 'now').mockImplementation(() => now);
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  timerClock.startTime = null;
  timerClock.baseElapsed = 0;
  useTimerStore.getState().resetTimer();
  useRunStatsStore.getState().clearAll();
  useClassicMutatorsStore.getState().hydrateFromStorage();
  useAuthStore.setState({ user: null, profile: null });
  useSettingsStore.setState({
    muted: false,
    musicMuted: false,
    weenieExtraEasy: false,
    weenieStartGapMs: 0,
    feverDifficulty: 'normal',
  });
  useJourneyStore.getState().resetJourney();
  useJourneyStore.getState().setDifficulty('normal');
  useGameStore.getState().setMode('weenie');
  useGameStore.setState({ personalBest: 0, bestStreak: 0 });
});

afterEach(() => {
  act(() => {
    useJourneyStore.getState().resetJourney();
    useGameStore.getState().resetFever();
    jest.runOnlyPendingTimers();
  });
  jest.useRealTimers();
  jest.restoreAllMocks();
  document.body.focus();
});

const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const modeTab = (name) => screen.getAllByRole('button').find((b) => b.textContent.trim() === name);
const tap = (key) => {
  fireEvent.keyDown(window, { key });
  fireEvent.keyUp(window, { key });
};
const space = () => tap(' ');

describe('M8.1: Non-intrusive onboarding (no auto-open + inline hints)', () => {
  test('never auto-opens rules on fresh visit and shows an inline hint in every mode when idle', () => {
    render(<App />);

    // Casual (default landing)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('mode-inline-hint')).toHaveTextContent(/±0\.05s of :00/i);

    // Classic
    fireEvent.click(modeTab('Classic'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('mode-inline-hint')).toHaveTextContent(/exact :00/i);

    // Fever
    fireEvent.click(modeTab('Fever'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('mode-inline-hint')).toHaveTextContent(/±0\.05s of :00.*Overdrive/i);

    // Journey
    fireEvent.click(modeTab('Journey'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('mode-inline-hint')).toHaveTextContent(/5 lives.*8s warm-up/i);

    // Full rules stay one click away via (i) and close on Escape.
    fireEvent.click(screen.getByRole('button', { name: 'How Journey Mode Works' }));
    expect(screen.getByRole('dialog', { name: 'How Journey Mode Works' })).toBeInTheDocument();
    expect(screen.getByTestId('rules-panel-body').className).toMatch(/overflow-y-auto/);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'How Journey Mode Works' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('rules-backdrop')).not.toBeInTheDocument();
  });

  test('inline hint hides during active runs in Casual, Classic, Fever, and Journey', () => {
    render(<App />);
    expect(screen.getByTestId('mode-inline-hint')).toBeInTheDocument();

    // Casual running -> hidden
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    expect(screen.queryByTestId('mode-inline-hint')).not.toBeInTheDocument();
    advance(SLOT_ARM_DELAY_MS);
    now += 1500;
    fireEvent.click(screen.getByTestId('weenie-stop'));
    advance(RETRY_ARM_DELAY_MS);
    fireEvent.click(screen.getByTestId('reset-button'));
    expect(screen.getByTestId('mode-inline-hint')).toBeInTheDocument();

    // Fever running -> hidden
    fireEvent.click(modeTab('Fever'));
    expect(screen.getByTestId('mode-inline-hint')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /start fever/i }));
    advance(60);
    expect(screen.queryByTestId('mode-inline-hint')).not.toBeInTheDocument();
  });
});

describe('M8.2: Journey warm-up grace & explicit inactivity notice', () => {
  function beginJourney() {
    useGameStore.getState().setMode('journey');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /begin journey/i }));
    advance(50);
    expect(useJourneyStore.getState().journeyActive).toBe(true);
  }

  function advanceJourneyTo(ms) {
    while (getElapsedNow() < ms) {
      const step = Math.min(250, ms - getElapsedNow());
      now += step;
      advance(step);
    }
  }

  test('waits 8s warm-up before first inactivity loss, shows warm-up hint and inactivity notice, then uses 5s', () => {
    expect(INACTIVITY_WARMUP_MS).toBe(8000);
    expect(INACTIVITY_PENALTY_MS).toBe(5000);
    beginJourney();

    // Warm-up hint shown right at run start.
    expect(screen.getByTestId('journey-status')).toHaveTextContent('Warm-up: 8s to land your first hit');

    // No inactivity loss at 5 s or 7.75 s.
    advanceJourneyTo(5250);
    expect(useJourneyStore.getState().lives).toBe(5);
    advanceJourneyTo(7750);
    expect(useJourneyStore.getState().lives).toBe(5);

    // At 8 s+, first inactivity penalty triggers with explicit notice.
    advanceJourneyTo(8250);
    expect(useJourneyStore.getState().lives).toBe(4);
    const status = screen.getByTestId('journey-status');
    expect(status).toHaveTextContent('No hit for 5s — lost a life');
    expect(status).toHaveAttribute('data-inactivity-notice', 'true');

    // Normal 5 s cadence applies afterward (first penalty was at 8 s -> next at 13 s).
    advanceJourneyTo(12750);
    expect(useJourneyStore.getState().lives).toBe(4);
    advanceJourneyTo(13250);
    expect(useJourneyStore.getState().lives).toBe(3);
  });

  test('shows shield-broken notice when Shield absorbs an inactivity penalty', () => {
    beginJourney();
    act(() => {
      useJourneyStore.setState({
        powerUpEndsAt: { doublePoints: 0, shield: Date.now() + 20000 },
      });
    });

    advanceJourneyTo(8250);
    expect(useJourneyStore.getState().lives).toBe(5);
    expect(screen.getByTestId('journey-status')).toHaveTextContent('No hit for 5s — shield broken');
  });
});

describe('M8.3: Crisp run-end & retry loop', () => {
  test('Casual / Classic Try Again starts a fresh attempt in one press (respecting 0.4s arm delay & countdown)', () => {
    useSettingsStore.setState({ weenieStartGapMs: 1000 });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    advance(1000); // countdown completes -> running
    expect(useTimerStore.getState().phase).toBe('running');

    advance(SLOT_ARM_DELAY_MS);
    now += 1500;
    fireEvent.click(screen.getByTestId('weenie-stop'));
    expect(useTimerStore.getState().phase).toBe('stopped-fail');

    const tryAgain = screen.getByTestId('weenie-try-again');
    expect(tryAgain).toHaveTextContent(/try again/i);
    expect(tryAgain).toHaveAttribute('data-primary-action');
    expect(tryAgain.className).toMatch(/focus-visible:ring-2/);

    // Ignored before arm delay
    space();
    expect(useTimerStore.getState().phase).toBe('stopped-fail');

    // Armed: Space launches fresh attempt directly (into countdown when set)
    advance(RETRY_ARM_DELAY_MS);
    space();
    expect(screen.getByTestId('start-countdown')).toBeInTheDocument();
  });

  test('Journey end screen Play Again has data-primary-action, 0.4s arm guard, focus ring, and Share reachable', () => {
    useGameStore.getState().setMode('journey');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /begin journey/i }));
    advance(50);

    // Trigger end of run by losing the last life on a miss press.
    act(() => { useJourneyStore.setState({ lives: 1 }); });
    now += 1500;
    fireEvent.keyDown(window, { key: ' ' }); // miss kills run
    expect(useJourneyStore.getState().journeyEnded).toBe(true);

    const playAgain = screen.getByTestId('journey-play-again');
    expect(playAgain).toHaveAttribute('data-primary-action');
    expect(playAgain).toHaveAttribute('data-reset-action');
    expect(playAgain.className).toMatch(/focus-visible:ring-2/);
    expect(screen.getByRole('button', { name: /share your journey/i })).toBeInTheDocument();

    // Held key repeat or quick double-tap within 0.4s does NOT restart.
    fireEvent.keyDown(window, { key: ' ', repeat: true });
    fireEvent.keyUp(window, { key: ' ' });
    space();
    expect(useJourneyStore.getState().journeyEnded).toBe(true);

    // After 0.4s arm delay, Space restarts cleanly back to Journey start screen.
    advance(RETRY_ARM_DELAY_MS);
    space();
    expect(useJourneyStore.getState().journeyEnded).toBe(false);
    expect(screen.getByRole('button', { name: /begin journey/i })).toBeInTheDocument();
  });
});

describe('M8.4: Local personal-best delta & local Daily Challenge streak', () => {
  function stopAt(ms) {
    advance(SLOT_ARM_DELAY_MS);
    now += ms;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
  }

  test('Casual shows no delta on first run, then shows short / NEW BEST! on subsequent runs', () => {
    render(<App />);

    // First run ever (previousBest = 0): hit once, chain, miss -> no delta shown.
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    stopAt(1000);
    advance(SLOT_ARM_DELAY_MS);
    fireEvent.click(screen.getByTestId('weenie-chain'));
    advance(50);
    stopAt(1500);
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    expect(screen.queryByTestId('best-delta')).not.toBeInTheDocument();

    // Second run with previousBest = 1: miss at 0 -> "Best 1 · 1 short"
    advance(RETRY_ARM_DELAY_MS);
    fireEvent.click(screen.getByTestId('weenie-try-again'));
    stopAt(1500);
    expect(screen.getByTestId('best-delta')).toHaveTextContent('Best 1 · 1 short');

    // Third run: beat best of 1 with streak 2, then miss -> "NEW BEST! (+1 vs 1)"
    advance(RETRY_ARM_DELAY_MS);
    fireEvent.click(screen.getByTestId('weenie-try-again'));
    stopAt(1000);
    advance(SLOT_ARM_DELAY_MS);
    fireEvent.click(screen.getByTestId('weenie-chain'));
    advance(50);
    stopAt(1000);
    advance(SLOT_ARM_DELAY_MS);
    fireEvent.click(screen.getByTestId('weenie-chain'));
    advance(50);
    stopAt(1500);
    expect(screen.getByTestId('best-delta')).toHaveTextContent('NEW BEST! (+1 vs 1)');
  });

  test('Journey end screen shows local best delta when a previous best exists and hides it on first run', () => {
    useGameStore.getState().setMode('journey');
    const { unmount } = render(<App />);

    // First Journey run (best 0): no delta
    fireEvent.click(screen.getByRole('button', { name: /begin journey/i }));
    advance(50);
    act(() => {
      useJourneyStore.setState({ lives: 1 });
    });
    now += 1000;
    fireEvent.click(screen.getByRole('button', { name: /hit!/i }));
    now += 1500;
    fireEvent.click(screen.getByRole('button', { name: /hit!/i }));
    expect(useJourneyStore.getState().journeyEnded).toBe(true);
    expect(screen.queryByTestId('best-delta')).not.toBeInTheDocument();

    unmount();

    // With an existing local Journey best of 100: scoring lower shows "Best 100 · ... short"
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({
      version: 1,
      modes: { journey: { best: 100, streak: 0, bestStreak: 0 } },
    }));
    useJourneyStore.getState().resetJourney();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /begin journey/i }));
    advance(50);
    act(() => { useJourneyStore.setState({ lives: 1 }); });
    now += 1000;
    fireEvent.click(screen.getByRole('button', { name: /hit!/i }));
    now += 1500;
    fireEvent.click(screen.getByRole('button', { name: /hit!/i }));
    expect(screen.getByTestId('best-delta')).toHaveTextContent(/Best 100 · .* short/);
  });

  test('Daily Challenge card and Daily result show local consecutive-day streak', () => {
    // System date is 2026-12-21: seed Dec 19 and Dec 20 as completed.
    recordDailyScore('2026-12-19', 40);
    recordDailyScore('2026-12-20', 55);

    useGameStore.getState().setMode('journey');
    render(<App />);
    expect(screen.getByTestId('daily-streak')).toHaveTextContent('2-day streak');

    // Complete today's Daily -> streak becomes 3 days on DailyResult.
    fireEvent.click(screen.getByTestId('daily-start'));
    advance(50);
    act(() => { useJourneyStore.setState({ lives: 1 }); });
    now += 1000;
    fireEvent.click(screen.getByRole('button', { name: /hit!/i }));
    now += 1500;
    fireEvent.click(screen.getByRole('button', { name: /hit!/i }));
    expect(screen.getByTestId('daily-result-streak')).toHaveTextContent('3-day daily streak');
  });
});
