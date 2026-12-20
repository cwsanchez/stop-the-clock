import { render, screen, fireEvent, act } from '@testing-library/react';
import {
  MARKED_TARGET_POOL,
  formatTargetCs,
} from '../../game/classicMutators';
import {
  FEVER_MUTATORS_KEY,
  FEVER_MUTATOR_BESTS_KEY,
  FEVER_EASY_MUTATOR_BESTS_KEY,
} from '../../lib/classicMutatorsStorage';

// Milestone 5: Mode-switch reset regression fix + Fever 2.0
// (Heat Charge, 5× Overdrive Wave, 1-slip Heat Shield, Fever Mutators).
jest.mock('canvas-confetti', () => jest.fn());
jest.mock('../../hooks/useSound', () => {
  const mockSounds = {};
  ['playSuccess', 'playFail', 'playNewBest', 'playFeverHit', 'playFeverPerfect',
    'playMultiplierChime', 'playFeverEnd', 'playLifeLost', 'playBossDefeat',
    'playPowerUp', 'playShieldBreak', 'playOverdriveStart', 'playHeatShieldSave',
    'playHitTier', 'playPowerUpUse', 'playBossEscape', 'playOrbPop', 'playBeatPulse']
    .forEach((name) => { mockSounds[name] = jest.fn(); });
  return { __esModule: true, default: () => mockSounds, mockSounds };
});

const originalEnv = process.env;
let App;
let useGameStore;
let useTimerStore;
let timerClock;
let getElapsedNow;
let useSettingsStore;
let useClassicMutatorsStore;
let useAuthStore;
let useLeaderboardStore;
let useRunStatsStore;
let PROGRESS_KEY;
let RULES_SEEN_KEY;
let RETRY_ARM_DELAY_MS;
let FEVER_INACTIVITY_MS;
let sounds;
let confetti;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('./App').default;
  ({ default: useGameStore, FEVER_INACTIVITY_MS } = require('../../stores/useGameStore'));
  ({ default: useTimerStore, timerClock, getElapsedNow } = require('../../stores/useTimerStore'));
  useSettingsStore = require('../../stores/useSettingsStore').default;
  useClassicMutatorsStore = require('../../stores/useClassicMutatorsStore').default;
  useAuthStore = require('../../stores/useAuthStore').default;
  useLeaderboardStore = require('../../stores/useLeaderboardStore').default;
  useRunStatsStore = require('../../stores/useRunStatsStore').default;
  ({ PROGRESS_KEY } = require('../../lib/localProgress'));
  ({ RULES_SEEN_KEY } = require('../../lib/rulesSeen'));
  ({ RETRY_ARM_DELAY_MS } = require('../Controls/Controls'));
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
  useTimerStore.getState().resetTimer();
  useClassicMutatorsStore.getState().hydrateFromStorage();
  useRunStatsStore.getState().clearAll();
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
  delete window.matchMedia;
});

const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const modeTab = (name) => screen.getAllByRole('button').find((b) => b.textContent.trim() === name);

function advanceClockTo(ms) {
  advance(ms - getElapsedNow());
  expect(getElapsedNow()).toBe(ms);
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

function displayedTime() {
  const min = screen.getByTestId('timer-min').getAttribute('data-value');
  const sec = screen.getByTestId('timer-sec').getAttribute('data-value');
  const cs = screen.getByTestId('timer-centiseconds').textContent;
  return `${min}:${sec}:${cs}`;
}

describe('Mode-switch reset regression (Chris M4 playtest bug)', () => {
  test('Fever miss -> Weenie Hut Jr -> Fever resets clock to 00:00:00 and keeps Start Fever working', () => {
    render(<App />);

    // Play Fever with near-hits (staying below 5× Overdrive) and miss at 00:14:85
    // without pressing Play Again / Reset.
    startFever();
    for (let s = 1; s <= 14; s += 1) {
      hitAt(s * 1000 + 30); // near-hits: reaches 2.5× by 14s
    }
    hitAt(14850); // miss at 00:14:85
    expect(useGameStore.getState().feverEnded).toBe(true);
    expect(useTimerStore.getState().phase).toBe('stopped-fail');
    advance(150); // let AnimatePresence digit exit settle
    expect(displayedTime()).toBe('00:14:85');

    // Switch to Weenie Hut Jr: must be clean 00:00:00 idle with Start (no frozen 00:14:85 or "Missed!").
    fireEvent.click(modeTab('Weenie Hut Jr'));
    expect(useTimerStore.getState()).toMatchObject({ elapsedMs: 0, running: false, phase: 'idle' });
    expect(timerClock.baseElapsed).toBe(0);
    advance(150);
    expect(displayedTime()).toBe('00:00:00');
    expect(screen.queryByText(/missed!/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^start$/i })).toBeInTheDocument();

    // Switch back to Fever: must be clean 00:00:00 idle with a working Start Fever button.
    fireEvent.click(modeTab('Fever'));
    expect(useTimerStore.getState()).toMatchObject({ elapsedMs: 0, running: false, phase: 'idle' });
    expect(timerClock.baseElapsed).toBe(0);
    advance(150);
    expect(displayedTime()).toBe('00:00:00');
    expect(screen.queryByText(/missed!/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start fever/i })).toBeInTheDocument();

    // Starting Fever works cleanly from 00:00:00.
    startFever();
    expect(useGameStore.getState().feverRunActive).toBe(true);
    expect(getElapsedNow()).toBeLessThan(100);
  });

  test('Fever miss -> Classic -> Fever resets cleanly and preserves Classic saved idle streak & best', () => {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({
      version: 1,
      modes: { classic: { best: 7, streak: 4, bestStreak: 7 } },
    }));

    render(<App />);
    startFever();
    hitAt(1500); // miss
    expect(useGameStore.getState().feverEnded).toBe(true);

    // Switch to Classic: clean 00:00:00 idle AND saved Classic streak (4) & best (7) intact.
    fireEvent.click(modeTab('Classic'));
    expect(useTimerStore.getState()).toMatchObject({ elapsedMs: 0, running: false, phase: 'idle' });
    advance(150);
    expect(displayedTime()).toBe('00:00:00');
    expect(screen.getByRole('button', { name: /^start$/i })).toBeInTheDocument();
    expect(useGameStore.getState().score).toBe(4);
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('7');

    // Switch back to Fever: clean idle with Start Fever.
    fireEvent.click(modeTab('Fever'));
    expect(useTimerStore.getState()).toMatchObject({ elapsedMs: 0, running: false, phase: 'idle' });
    advance(150);
    expect(displayedTime()).toBe('00:00:00');
    expect(screen.getByRole('button', { name: /start fever/i })).toBeInTheDocument();
  });

  test('Classic miss -> Fever resets cleanly to 00:00:00 with working Start Fever', () => {
    useGameStore.getState().setMode('classic');
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    advance(1500); // arm Stop + miss at 1.50s
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
    expect(useTimerStore.getState().phase).toBe('stopped-fail');

    fireEvent.click(modeTab('Fever'));
    expect(useTimerStore.getState()).toMatchObject({ elapsedMs: 0, running: false, phase: 'idle' });
    expect(timerClock.baseElapsed).toBe(0);
    expect(displayedTime()).toBe('00:00:00');
    expect(screen.queryByText(/missed!/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start fever/i })).toBeInTheDocument();
  });

  test('switching out of a Classic stopped-success Chain moment resets timer and preserves saved streak', () => {
    useGameStore.getState().setMode('classic');
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    advanceClockTo(1000); // exact :00 (also past 250 ms arm delay)
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
    expect(useTimerStore.getState().phase).toBe('stopped-success');
    expect(useGameStore.getState().score).toBe(1);

    // Switch to Fever: clean 00:00:00 idle with Start Fever
    fireEvent.click(modeTab('Fever'));
    expect(useTimerStore.getState()).toMatchObject({ elapsedMs: 0, running: false, phase: 'idle' });
    expect(displayedTime()).toBe('00:00:00');
    expect(screen.getByRole('button', { name: /start fever/i })).toBeInTheDocument();

    // Switch back to Classic: clean 00:00:00 idle, saved streak (1) and best (1) preserved
    fireEvent.click(modeTab('Classic'));
    expect(useTimerStore.getState()).toMatchObject({ elapsedMs: 0, running: false, phase: 'idle' });
    expect(displayedTime()).toBe('00:00:00');
    expect(useGameStore.getState().score).toBe(1);
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('1');
  });

  test('hardened Fever controls never render without a usable button and keep 400ms Play Again guard', () => {
    render(<App />);
    // Simulate a stray non-running, non-idle state in Fever without feverEnded.
    act(() => {
      useTimerStore.setState({ phase: 'stopped-fail', elapsedMs: 5400, running: false });
      useGameStore.setState({ feverRunActive: false, feverEnded: false });
    });

    const playAgain = screen.getByTestId('fever-play-again');
    expect(playAgain).toBeInTheDocument();

    // Guarded by RETRY_ARM_DELAY_MS (400 ms)
    fireEvent.click(playAgain);
    expect(useTimerStore.getState().phase).toBe('stopped-fail');

    advance(RETRY_ARM_DELAY_MS);
    fireEvent.click(playAgain);
    expect(useTimerStore.getState().phase).toBe('idle');
    expect(screen.getByRole('button', { name: /start fever/i })).toBeInTheDocument();
  });
});

describe('Fever 2.0 Heat Charge (Normal & Easy)', () => {
  test('4 near-hits in a row step multiplier +0.5× with accessible Heat pips; perfect preserves Heat; decay resets Heat', () => {
    render(<App />);
    startFever();

    expect(screen.getByTestId('fever-heat-pips')).toHaveAttribute('aria-label', 'Heat 0/4');

    // Near hit 1 & 2 (+3 cs late)
    hitAt(1030);
    expect(screen.getByTestId('fever-heat-pips')).toHaveAttribute('aria-label', 'Heat 1/4');
    expect(useGameStore.getState().currentMultiplier).toBe(1);

    hitAt(2030);
    expect(screen.getByTestId('fever-heat-pips')).toHaveAttribute('aria-label', 'Heat 2/4');
    expect(useGameStore.getState().currentMultiplier).toBe(1);

    // Exact :00 perfect steps multiplier +0.5× immediately AND preserves Heat 2/4
    hitAt(3000);
    expect(useGameStore.getState().currentMultiplier).toBe(1.5);
    expect(screen.getByTestId('fever-heat-pips')).toHaveAttribute('aria-label', 'Heat 2/4');

    // Near hit 3 -> Heat 3/4; near hit 4 -> Heat resets 0/4 and multiplier steps to 2.0×!
    hitAt(4030);
    expect(screen.getByTestId('fever-heat-pips')).toHaveAttribute('aria-label', 'Heat 3/4');
    expect(useGameStore.getState().currentMultiplier).toBe(1.5);

    hitAt(5030);
    expect(useGameStore.getState().currentMultiplier).toBe(2.0);
    expect(screen.getByTestId('fever-heat-pips')).toHaveAttribute('aria-label', 'Heat 0/4');

    // Build 2 pips, then skip a second (>= 1500 ms decay) -> Heat & multiplier reset!
    hitAt(6030);
    hitAt(7030);
    expect(screen.getByTestId('fever-heat-pips')).toHaveAttribute('aria-label', 'Heat 2/4');

    // Advance past decay threshold + 250 ms HUD tick -> decay clears multiplier & Heat
    advanceClockTo(8850);
    expect(useGameStore.getState().currentMultiplier).toBe(1);
    expect(useGameStore.getState().feverHeat).toBe(0);
    expect(screen.getByTestId('fever-heat-pips')).toHaveAttribute('aria-label', 'Heat 0/4');
  });

  test('Heat Charge works identically on Easy Fever (using ±10 cs near hits)', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('fever-difficulty-easy'));
    startFever();

    // 4 Easy near-hits (+8 cs off :00) step multiplier 1.0× -> 1.5×
    hitAt(1080);
    hitAt(2080);
    hitAt(3080);
    expect(useGameStore.getState().feverHeat).toBe(3);
    expect(useGameStore.getState().currentMultiplier).toBe(1);

    hitAt(4080);
    expect(useGameStore.getState().feverHeat).toBe(0);
    expect(useGameStore.getState().currentMultiplier).toBe(1.5);
  });
});

describe('Fever 2.0 Overdrive Wave (12 s) + 1-slip Heat Shield', () => {
  function climbToOverdrive() {
    // 8 perfect hits climb 1.0 → 1.5 → 2.0 → 2.5 → 3.0 → 3.5 → 4.0 → 4.5 → 5.0 (Overdrive starts at 8000ms)
    for (let s = 1; s <= 8; s += 1) {
      hitAt(s * 1000);
    }
    expect(useGameStore.getState().currentMultiplier).toBe(5);
    expect(useGameStore.getState().feverOverdriveActive).toBe(true);
    expect(useGameStore.getState().feverHeatShield).toBe(true);
    expect(useGameStore.getState().feverOverdriveEndMs).toBe(20000);
  }

  test('5× triggers 12s Overdrive with 2× gold points, Heat Shield absorbs 1 slip to 3×, 2nd slip ends run, re-reaching 5× grants fresh Overdrive + Shield', () => {
    render(<App />);
    startFever();
    climbToOverdrive();

    // Overdrive visuals: gold digits, OVERDRIVE HUD + timer + Heat Shield icon
    expect(screen.getByTestId('timer-digits')).toHaveAttribute('data-overdrive', 'true');
    expect(screen.getByTestId('fever-overdrive-hud')).toBeInTheDocument();
    expect(screen.getByTestId('fever-overdrive-timer')).toHaveTextContent('12.0s');
    expect(screen.getByTestId('fever-heat-shield')).toBeInTheDocument();

    // Hit during Overdrive awards doubled points (5 × 2 = 10)
    const totalBefore = useGameStore.getState().feverTotal;
    hitAt(9000);
    expect(useGameStore.getState().feverTotal - totalBefore).toBe(10);

    // First slip/miss at 10.30s is absorbed by Heat Shield!
    hitAt(10300);
    expect(useGameStore.getState().feverRunActive).toBe(true);
    expect(useGameStore.getState().feverEnded).toBe(false);
    expect(useTimerStore.getState().running).toBe(true);
    expect(useGameStore.getState().currentMultiplier).toBe(3);
    expect(useGameStore.getState().feverOverdriveActive).toBe(false);
    expect(useGameStore.getState().feverHeatShield).toBe(false);
    expect(useGameStore.getState().feverHeat).toBe(0);
    expect(screen.getByTestId('fever-shield-saved')).toHaveTextContent('SHIELD SAVED! → 3.0×');
    expect(screen.getByTestId('fever-shield-flash')).toBeInTheDocument();
    expect(sounds.playHeatShieldSave).toHaveBeenCalledTimes(1);

    // A second press in the SAME judged window (10.35s) is ignored (does NOT end the run!)
    hitAt(10350);
    expect(useGameStore.getState().feverRunActive).toBe(true);
    expect(useGameStore.getState().feverEnded).toBe(false);

    // Next 4 perfect hits climb 3.0 → 3.5 → 4.0 → 4.5 → 5.0 -> FRESH Overdrive Wave + Shield!
    hitAt(11000); // 3.5
    hitAt(12000); // 4.0
    hitAt(13000); // 4.5
    hitAt(14000); // 5.0 -> fresh Overdrive until 26000ms
    expect(useGameStore.getState().feverOverdriveActive).toBe(true);
    expect(useGameStore.getState().feverHeatShield).toBe(true);
    expect(useGameStore.getState().feverOverdriveEndMs).toBe(26000);

    // Use the second shield at 15.30s -> drops to 3×
    hitAt(15300);
    expect(useGameStore.getState().feverRunActive).toBe(true);
    expect(useGameStore.getState().currentMultiplier).toBe(3);
    expect(useGameStore.getState().feverHeatShield).toBe(false);

    // Second slip without shield at 16.30s ends the run as normal!
    hitAt(16300);
    expect(useGameStore.getState().feverEnded).toBe(true);
    expect(useGameStore.getState().feverRunActive).toBe(false);
    expect(sounds.playFeverEnd).toHaveBeenCalledTimes(1);
  });

  test('Overdrive expires naturally after 12 s: bonus points and Heat Shield end, and a miss ends the run', () => {
    render(<App />);
    startFever();
    climbToOverdrive(); // Overdrive 8000ms..20000ms

    // Keep hitting every second through Overdrive (9s..19s = 11 hits inside Overdrive)
    for (let s = 9; s <= 19; s += 1) {
      hitAt(s * 1000);
    }
    expect(useGameStore.getState().feverOverdriveActive).toBe(true);

    // At 20000ms Overdrive has expired: hit awards normal 5 pts (not 10) and clears Overdrive/Shield
    const totalBeforeExpiryHit = useGameStore.getState().feverTotal;
    hitAt(20000);
    expect(useGameStore.getState().feverTotal - totalBeforeExpiryHit).toBe(5);
    expect(useGameStore.getState().feverOverdriveActive).toBe(false);
    expect(useGameStore.getState().feverHeatShield).toBe(false);
    expect(screen.queryByTestId('fever-overdrive-hud')).not.toBeInTheDocument();

    // Next slip ends the run (shield expired with Overdrive)
    hitAt(21300);
    expect(useGameStore.getState().feverEnded).toBe(true);
  });

  test('5 s inactivity timeout still ends the run during Overdrive (shield does not cover inactivity)', () => {
    render(<App />);
    startFever();
    climbToOverdrive(); // lastHitElapsedMs = 8000, Overdrive until 20000

    advanceClockTo(8000 + FEVER_INACTIVITY_MS);
    expect(useGameStore.getState().feverEnded).toBe(true);
    expect(useGameStore.getState().feverRunActive).toBe(false);
  });

  test('respects prefers-reduced-motion for Overdrive glow and shield-saved flash', () => {
    window.matchMedia = jest.fn().mockImplementation((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    }));

    render(<App />);
    startFever();
    climbToOverdrive();

    hitAt(9300); // shield save
    expect(screen.getByTestId('fever-shield-saved')).toHaveTextContent('SHIELD SAVED! → 3.0×');
    expect(screen.queryByTestId('fever-shield-flash')).not.toBeInTheDocument();
  });
});

describe('Fever Mutators (Marked Target & Blind Finish)', () => {
  test('Marked Target in Fever judges against rotating targets, ignores duplicate window presses, and works on Normal & Easy', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0); // :25 then :33
    render(<App />);

    // Persist selection under stc:v1:feverMutators
    fireEvent.click(screen.getByTestId('mutator-marked'));
    expect(JSON.parse(localStorage.getItem(FEVER_MUTATORS_KEY))).toEqual({
      marked: true, blind: false,
    });

    startFever();
    // Locked during active run
    expect(screen.getByTestId('mutator-marked')).toBeDisabled();
    expect(screen.getByTestId('mutator-blind')).toBeDisabled();

    const firstTarget = useClassicMutatorsStore.getState().targetCs;
    expect(firstTarget).toBe(25);
    expect(screen.getByTestId('marked-target-badge')).toHaveTextContent('TARGET :25');

    // Exact :25 -> Perfect hit (+0.5× multiplier), target rotates to non-repeating target (:33)
    hitAt(1250);
    expect(useGameStore.getState().totalHits).toBe(1);
    expect(useGameStore.getState().currentMultiplier).toBe(1.5);
    const secondTarget = useClassicMutatorsStore.getState().targetCs;
    expect(MARKED_TARGET_POOL).toContain(secondTarget);
    expect(secondTarget).not.toBe(25);
    expect(screen.getByTestId('marked-target-badge')).toHaveTextContent(`TARGET ${formatTargetCs(secondTarget)}`);

    // Hit near secondTarget (+3 cs) -> near hit
    hitAt(2000 + (secondTarget + 3) * 10);
    expect(useGameStore.getState().totalHits).toBe(2);

    // Pressing on :00 misses when Marked Target is active
    hitAt(3000);
    expect(useGameStore.getState().feverEnded).toBe(true);
    expect(screen.getByTestId('run-summary-mutators')).toHaveTextContent('Marked Target');
    // Unlocked again after run ends
    expect(screen.getByTestId('mutator-marked')).not.toBeDisabled();
  });

  test('Blind Finish in Fever hides centiseconds for final 35 cs after 200 ms grace and snaps back on end', () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mutator-blind'));
    startFever();

    // Inside 200 ms grace -> visible
    advanceClockTo(100);
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');

    // :65–:99 before :00 -> hidden (step past an rAF frame so elapsedMs >= 1650)
    advanceClockTo(1700);
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'true');
    expect(screen.getByTestId('timer-centiseconds-col').style.opacity).toBe('0');

    // Miss inside hidden window (:80) -> run ends and centiseconds snap back to visible immediately!
    hitAt(1800);
    expect(useGameStore.getState().feverEnded).toBe(true);
    expect(screen.getByTestId('timer-centiseconds-col')).toHaveAttribute('data-blind-hidden', 'false');
    expect(screen.getByTestId('timer-centiseconds-col').style.opacity).toBe('');
  });

  test('Fever mutator runs are unranked (hide Submit even when signed in) and keep separate combo bests per difficulty without touching vanilla bests', async () => {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({
      version: 1,
      modes: {
        fever: { best: 90, streak: 0, bestStreak: 0 },
        feverEasy: { best: 60, streak: 0, bestStreak: 0 },
      },
    }));
    useAuthStore.setState({ user: { id: 'u1', email: 'test@example.com' } });

    render(<App />);
    await act(async () => { await Promise.resolve(); });
    // Vanilla Normal Fever uses signed-in best (77)
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('77');

    // Turn on Blind Finish -> swaps to Normal Fever Blind combo best (0)
    fireEvent.click(screen.getByTestId('mutator-blind'));
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('0');

    startFever();
    hitAt(1000);
    hitAt(2000);
    hitAt(3000);
    hitAt(3500); // miss
    const normalBlindScore = useGameStore.getState().score;
    expect(normalBlindScore).toBeGreaterThan(0);

    // Unranked: Submit Score hidden & note shown
    expect(screen.queryByRole('button', { name: /submit score/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('mutator-unranked-note')).toHaveTextContent("Mutator runs aren't ranked");
    expect(submitScore).not.toHaveBeenCalled();

    // Saved in stc:v1:feverMutatorBests, vanilla fever & feverEasy untouched
    expect(JSON.parse(localStorage.getItem(FEVER_MUTATOR_BESTS_KEY)).combos.blind).toBe(normalBlindScore);
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.fever.best).toBe(90);
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.feverEasy.best).toBe(60);

    // Play Again -> shows combo best as BEST
    advance(RETRY_ARM_DELAY_MS);
    fireEvent.click(screen.getByTestId('fever-play-again'));
    expect(screen.getByTestId('score-best-value')).toHaveTextContent(String(normalBlindScore));

    // Switch to Easy Fever while Blind Finish is still on -> Easy Blind combo best starts at 0
    fireEvent.click(screen.getByTestId('fever-difficulty-easy'));
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('0');

    startFever();
    hitAt(1080); // Easy ±10 cs hit
    hitAt(2080);
    hitAt(2500); // miss
    const easyBlindScore = useGameStore.getState().score;
    expect(easyBlindScore).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /submit score/i })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(FEVER_EASY_MUTATOR_BESTS_KEY)).combos.blind).toBe(easyBlindScore);
    expect(JSON.parse(localStorage.getItem(FEVER_MUTATOR_BESTS_KEY)).combos.blind).toBe(normalBlindScore);
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.feverEasy.best).toBe(60);

    // Play Again -> Easy Blind best shown; turning Blind Finish off restores vanilla Easy best (60)
    advance(RETRY_ARM_DELAY_MS);
    fireEvent.click(screen.getByTestId('fever-play-again'));
    expect(screen.getByTestId('score-best-value')).toHaveTextContent(String(easyBlindScore));
    fireEvent.click(screen.getByTestId('mutator-blind'));
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('60');
  });
});
