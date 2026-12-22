import { render, screen, fireEvent, act, within } from '@testing-library/react';

jest.mock('canvas-confetti', () => jest.fn());
jest.mock('../../hooks/useSound', () => {
  const mockSounds = {};
  ['playSuccess', 'playFail', 'playNewBest', 'playFeverHit', 'playFeverPerfect',
    'playMultiplierChime', 'playFeverEnd', 'playLifeLost', 'playBossDefeat',
    'playPowerUp', 'playShieldBreak', 'playHitTier', 'playPowerUpUse', 'playBossEscape', 'playOrbPop'].forEach((name) => { mockSounds[name] = jest.fn(); });
  return { __esModule: true, default: () => mockSounds, mockSounds };
});

// Offline, like a fresh clone: no Supabase env vars. Fake timers drive
// Date.now(), performance.now() (the game clock) and animation frames
// together, so every number below is exact.
const originalEnv = process.env;
let App;
let useGameStore;
let useTimerStore;
let timerClock;
let getElapsedNow;
let useJourneyStore;
let isEffectOn;
let journeyFinalScore;
let PROGRESS_KEY;
let DAILY_KEY;
let getDailyRecord;
let RULES_SEEN_KEY;
let useRunStatsStore;
let mockSounds;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('../App/App').default;
  useGameStore = require('../../stores/useGameStore').default;
  ({ default: useTimerStore, timerClock, getElapsedNow } = require('../../stores/useTimerStore'));
  ({ default: useJourneyStore, isEffectOn } = require('../../stores/useJourneyStore'));
  ({ journeyFinalScore } = require('../../game/judge'));
  ({ PROGRESS_KEY } = require('../../lib/localProgress'));
  ({ DAILY_KEY, getDailyRecord } = require('../../lib/dailyBest'));
  ({ RULES_SEEN_KEY } = require('../../lib/rulesSeen'));
  useRunStatsStore = require('../../stores/useRunStatsStore').default;
  ({ mockSounds } = require('../../hooks/useSound'));
});

afterAll(() => {
  process.env = originalEnv;
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  localStorage.clear();
  localStorage.setItem(RULES_SEEN_KEY, JSON.stringify({
    classic: true, weenie: true, fever: true, journey: true,
  }));
  timerClock.startTime = null;
  timerClock.baseElapsed = 0;
  useTimerStore.getState().resetTimer();
  useGameStore.getState().setMode('journey');
  useJourneyStore.getState().resetJourney();
  useJourneyStore.getState().setDifficulty('normal');
});

afterEach(() => {
  act(() => useJourneyStore.getState().resetJourney());
  jest.useRealTimers();
  setVisibility('visible');
});

const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const journey = () => useJourneyStore.getState();

function beginJourney() {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: /begin journey/i }));
  advance(50);
  expect(journey().journeyActive).toBe(true);
  expect(getElapsedNow()).toBe(0);
}

// Moves the game clock to exactly `ms` into the run.
function advanceClockTo(ms) {
  advance(ms - getElapsedNow());
  expect(getElapsedNow()).toBe(ms);
}

const hitButton = () => screen.getByRole('button', { name: /hit!/i });
const pausedDialog = () => screen.queryByRole('dialog', { name: /paused/i });

function setVisibility(state) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
}

test('Pause freezes the clock and inactivity life loss, and Resume carries on exactly', () => {
  beginJourney();
  advanceClockTo(3000);

  fireEvent.click(screen.getByRole('button', { name: /^pause$/i }));
  expect(pausedDialog()).toBeInTheDocument();

  // Twenty seconds paused: far past the 5 s inactivity limit.
  advance(20000);
  expect(getElapsedNow()).toBe(3000);
  expect(useTimerStore.getState().elapsedMs).toBe(3000);
  expect(journey().lives).toBe(5);

  fireEvent.click(screen.getByRole('button', { name: /resume/i }));
  expect(pausedDialog()).not.toBeInTheDocument();
  advance(1000);
  expect(getElapsedNow()).toBe(4000);

  // The 8 s run-start warm-up grace still counts in game time, not wall time:
  // the first inactivity life goes just after 8 s of game time (not 28 s),
  // then the normal 5 s inactivity cadence applies after.
  advanceClockTo(7900);
  expect(journey().lives).toBe(5);
  advanceClockTo(8300);
  expect(journey().lives).toBe(4);
  advanceClockTo(13000);
  expect(journey().lives).toBe(4);
  advanceClockTo(13500);
  expect(journey().lives).toBe(3);
});

test('a press during the pause does nothing; after Resume, Space hits again', () => {
  beginJourney();
  advanceClockTo(1500);
  fireEvent.keyDown(window, { key: 'p' });
  expect(pausedDialog()).toBeInTheDocument();

  advanceClockTo(1500);
  fireEvent.click(hitButton()); // 1.50 would be a miss
  fireEvent.keyDown(window, { key: ' ' });
  fireEvent.keyUp(window, { key: ' ' });
  expect(journey().lives).toBe(5);
  expect(journey().totalHits).toBe(0);
  expect(journey().lastJudgedWindow).toBe(null);

  fireEvent.keyDown(window, { key: 'p' });
  expect(pausedDialog()).not.toBeInTheDocument();
  // Focus is back on the page, so Space reaches HIT!.
  expect(document.activeElement).toBe(document.body);
  advanceClockTo(2000);
  fireEvent.keyDown(window, { key: ' ' });
  fireEvent.keyUp(window, { key: ' ' });
  expect(journey().totalHits).toBe(1);
});

test('hiding the tab pauses the run instead of costing a life', () => {
  beginJourney();
  advanceClockTo(4000);

  setVisibility('hidden');
  advance(30000);
  setVisibility('visible');
  advance(1000);

  expect(journey().lives).toBe(5);
  expect(getElapsedNow()).toBe(4000);
  // It stays paused until the player is ready.
  expect(pausedDialog()).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /resume/i }));
  advanceClockTo(4900);
  expect(journey().lives).toBe(5);
});

test('boss, orb and power-up timers are frozen during a pause', () => {
  beginJourney();
  advanceClockTo(1000);
  const now = Date.now();
  act(() => useJourneyStore.setState({
    bossSpawnTime: now + 5000,
    powerUpEndsAt: { doublePoints: now + 4000, shield: 0 },
    floatingTargets: [{
      id: 7, powerUp: { id: 'shield', name: 'Shield', emoji: '🛡️', duration: 15000, color: '#3b82f6' },
      side: 'left', y: 30, spawnTime: now, expiresAt: now + 3000,
    }],
  }));

  fireEvent.click(screen.getByRole('button', { name: /^pause$/i }));
  advance(60000);
  expect(journey().currentBoss).toBe(null);
  expect(isEffectOn(journey(), 'doublePoints')).toBe(true);
  expect(journey().floatingTargets).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: /resume/i }));
  // Everything has exactly as long left as when the pause began.
  const later = Date.now();
  expect(journey().bossSpawnTime - later).toBe(5000);
  expect(journey().powerUpEndsAt.doublePoints - later).toBe(4000);
  expect(journey().floatingTargets[0].expiresAt - later).toBe(3000);

  advance(3250);
  expect(journey().floatingTargets).toHaveLength(0);
  expect(isEffectOn(journey(), 'doublePoints')).toBe(true);
  advance(1000);
  expect(isEffectOn(journey(), 'doublePoints')).toBe(false);
});

test('the special-boss offer freezes the run until it is answered', () => {
  beginJourney();
  advanceClockTo(2000);
  // An objective is done and the run is long enough for an offer.
  act(() => useJourneyStore.setState({
    pendingSpecialBosses: ['hits'],
    completedObjectives: { hits: true },
    journeyStartMs: -120000,
    lastHitElapsedMs: 2000,
    lastInactivityPenaltyMs: 2000,
  }));
  advance(250);
  expect(journey().specialBossOffer).not.toBe(null);
  const frozenAt = getElapsedNow();

  advance(15000);
  expect(getElapsedNow()).toBe(frozenAt);
  expect(journey().lives).toBe(5);

  fireEvent.click(screen.getByRole('button', { name: /accept/i }));
  expect(journey().currentSpecialBoss.id).toBe('lichKing');
  // The ×3 runs its full 60 s from the moment it was accepted.
  expect(journey().specialBossMultiplierEndMs - Date.now()).toBe(60000);
  advance(1000);
  expect(getElapsedNow()).toBe(frozenAt + 1000);
});

test('End Run (after confirming) shows the end screen with the score so far', () => {
  beginJourney();
  advanceClockTo(1000);
  fireEvent.click(hitButton()); // exact :00
  advanceClockTo(2000);
  fireEvent.click(hitButton());
  expect(journey().totalHits).toBe(2);
  const rawScore = journey().journeyScore;
  expect(rawScore).toBeGreaterThan(0);

  advanceClockTo(2500);
  fireEvent.click(screen.getByRole('button', { name: /end run/i })); // the HUD button
  // Confirm step: the run is paused while it's open; Escape goes back.
  expect(screen.getByRole('dialog', { name: /end this run/i })).toBeInTheDocument();
  advance(10000);
  expect(getElapsedNow()).toBe(2500);
  fireEvent.keyDown(document.activeElement, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: /end this run/i })).not.toBeInTheDocument();
  expect(pausedDialog()).toBeInTheDocument();
  expect(journey().journeyActive).toBe(true);

  fireEvent.click(within(pausedDialog()).getByRole('button', { name: /end run/i }));
  const confirm = screen.getByRole('dialog', { name: /end this run/i });
  fireEvent.click(within(confirm).getByRole('button', { name: /end run/i }));

  expect(journey().journeyActive).toBe(false);
  expect(journey().journeyEnded).toBe(true);
  expect(screen.getByText(/journey complete/i)).toBeInTheDocument();

  // Scored like any finished run, over the 2.5 s actually played.
  const expected = journeyFinalScore({
    rawScore,
    objectiveBonus: (0 / 4 + 2 / 40 + 0 / 3) / 3 * 150,
    efficiency: 2 / 2.5,
    difficulty: 'normal',
  });
  expect(journey().finalScore).toBe(expected);
  expect(screen.getByText(expected.toFixed(1))).toBeInTheDocument();
  expect(useGameStore.getState().score).toBe(Math.round(expected));
  // Saved as this device's best, the same as a lost run.
  expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.journey.best).toBe(Math.round(expected));
});

test('Tab stays inside the pause dialog', () => {
  beginJourney();
  fireEvent.keyDown(window, { key: 'p' });
  const dialog = pausedDialog();
  expect(document.activeElement).toBe(dialog);
  const [resume, restart, endRun] = Array.from(dialog.querySelectorAll('button'));
  expect(restart).toHaveAccessibleName(/restart/i);

  fireEvent.keyDown(document.activeElement, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(endRun);
  fireEvent.keyDown(document.activeElement, { key: 'Tab' });
  expect(document.activeElement).toBe(resume);
  fireEvent.keyDown(document.activeElement, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(endRun);
});

describe('Quick Restart', () => {
  const restartConfirm = () => screen.queryByRole('dialog', { name: /restart now/i });
  const cornerRestart = () => screen.getByRole('button', { name: /^restart$/i });

  test('Pause -> Restart restarts immediately with full lives, running clock, and same difficulty', () => {
    useJourneyStore.getState().setDifficulty('easy');
    beginJourney();
    advanceClockTo(1000);
    fireEvent.click(hitButton());
    advanceClockTo(2400);
    fireEvent.click(hitButton()); // lose a life
    expect(journey().lives).toBe(4);
    expect(journey().totalHits).toBe(1);
    expect(useRunStatsStore.getState().offsets.journey).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: /^pause$/i }));
    expect(pausedDialog()).toBeInTheDocument();
    fireEvent.click(within(pausedDialog()).getByRole('button', { name: /restart/i }));

    expect(pausedDialog()).not.toBeInTheDocument();
    expect(restartConfirm()).not.toBeInTheDocument();
    expect(journey()).toMatchObject({
      journeyActive: true,
      journeyEnded: false,
      difficulty: 'easy',
      lives: 5,
      totalHits: 0,
      journeyScore: 0,
      paused: false,
      pausedAt: null,
    });
    expect(useRunStatsStore.getState().offsets.journey).toEqual([]);
    // Timer clock is reset and running (not left paused).
    expect(useTimerStore.getState().running).toBe(true);
    expect(getElapsedNow()).toBe(0);
    advance(1000);
    expect(getElapsedNow()).toBe(1000);
    // Abandoned run is never recorded in local progress.
    expect(localStorage.getItem(PROGRESS_KEY)).toBeNull();
    expect(mockSounds.playFeverEnd).not.toHaveBeenCalled();
  });

  test('pressing R (or r) while the Pause dialog is open restarts immediately', () => {
    beginJourney();
    advanceClockTo(1400);
    fireEvent.click(hitButton()); // miss -> 4 lives
    expect(journey().lives).toBe(4);

    fireEvent.keyDown(window, { key: 'p' });
    expect(pausedDialog()).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'r' });

    expect(pausedDialog()).not.toBeInTheDocument();
    expect(journey().lives).toBe(5);
    expect(journey().paused).toBe(false);
    expect(useTimerStore.getState().running).toBe(true);
    expect(getElapsedNow()).toBe(0);
    advance(1000);
    expect(getElapsedNow()).toBe(1000);
  });

  test('corner Restart pill opens "Restart now?" with Back focused; Back/Escape cancel to PAUSED; Restart Now restarts', () => {
    beginJourney();
    advanceClockTo(1000);
    fireEvent.click(hitButton());
    advanceClockTo(2500);

    fireEvent.click(cornerRestart());
    const confirm = restartConfirm();
    expect(confirm).toBeInTheDocument();
    expect(journey().paused).toBe(true);
    // Focus starts on Back so a stray Space / Enter cancels safely.
    const backBtn = within(confirm).getByRole('button', { name: /^back$/i });
    expect(document.activeElement).toBe(backBtn);

    // Clock is frozen while confirm is open; P and R do nothing inside it.
    advance(10000);
    expect(getElapsedNow()).toBe(2500);
    fireEvent.keyDown(window, { key: 'p' });
    fireEvent.keyDown(window, { key: 'r' });
    expect(restartConfirm()).toBeInTheDocument();

    // Escape cancels back to PAUSED.
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(restartConfirm()).not.toBeInTheDocument();
    expect(pausedDialog()).toBeInTheDocument();
    expect(journey().totalHits).toBe(1);

    // Resume, open again via corner pill, and cancel with Back button.
    fireEvent.click(within(pausedDialog()).getByRole('button', { name: /resume/i }));
    fireEvent.click(cornerRestart());
    fireEvent.click(within(restartConfirm()).getByRole('button', { name: /^back$/i }));
    expect(restartConfirm()).not.toBeInTheDocument();
    expect(pausedDialog()).toBeInTheDocument();

    // Resume, open again, and confirm Restart Now.
    fireEvent.click(within(pausedDialog()).getByRole('button', { name: /resume/i }));
    fireEvent.click(cornerRestart());
    fireEvent.click(within(restartConfirm()).getByRole('button', { name: /restart now/i }));

    expect(restartConfirm()).not.toBeInTheDocument();
    expect(pausedDialog()).not.toBeInTheDocument();
    expect(journey()).toMatchObject({
      journeyActive: true,
      journeyEnded: false,
      lives: 5,
      totalHits: 0,
      paused: false,
      pausedAt: null,
    });
    expect(useTimerStore.getState().running).toBe(true);
    expect(getElapsedNow()).toBe(0);
    advance(1000);
    expect(getElapsedNow()).toBe(1000);
    expect(localStorage.getItem(PROGRESS_KEY)).toBeNull();
  });

  test('Shift+R opens the Restart confirm; bare R and Ctrl/Cmd+R are ignored', () => {
    beginJourney();
    advanceClockTo(1000);

    // Bare r / R during live play does nothing.
    fireEvent.keyDown(window, { key: 'r' });
    fireEvent.keyDown(window, { key: 'R' }); // without shiftKey
    expect(restartConfirm()).not.toBeInTheDocument();
    expect(journey().paused).toBe(false);

    // Browser reload shortcuts Ctrl+R / Cmd+R are never intercepted.
    fireEvent.keyDown(window, { key: 'r', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'R', ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(window, { key: 'r', metaKey: true });
    fireEvent.keyDown(window, { key: 'R', metaKey: true, shiftKey: true });
    expect(restartConfirm()).not.toBeInTheDocument();
    expect(journey().paused).toBe(false);

    // Shift+R pauses and opens the Restart confirm.
    fireEvent.keyDown(window, { key: 'R', shiftKey: true });
    expect(restartConfirm()).toBeInTheDocument();
    expect(journey().paused).toBe(true);
    expect(getElapsedNow()).toBe(1000);

    // Ctrl+R / Cmd+R while paused is also ignored.
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(pausedDialog()).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'r', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'r', metaKey: true });
    expect(pausedDialog()).toBeInTheDocument();
  });

  test('R inside the End Run confirm does nothing', () => {
    beginJourney();
    advanceClockTo(1000);
    fireEvent.click(hitButton());
    fireEvent.click(screen.getByRole('button', { name: /end run/i }));
    expect(screen.getByRole('dialog', { name: /end this run/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'r' });
    fireEvent.keyDown(window, { key: 'R', shiftKey: true });
    expect(screen.getByRole('dialog', { name: /end this run/i })).toBeInTheDocument();
    expect(journey().totalHits).toBe(1);
  });

  test('Shift+R is ignored when typing in an input or when another modal is open', () => {
    beginJourney();
    advanceClockTo(1000);

    // Typing in an input.
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    fireEvent.keyDown(input, { key: 'R', shiftKey: true });
    expect(restartConfirm()).not.toBeInTheDocument();
    expect(journey().paused).toBe(false);
    document.body.removeChild(input);

    // Perk draft modal open.
    act(() => useJourneyStore.setState({ perkDraft: ['extraTime', 'longDouble', 'perfectChain'] }));
    fireEvent.keyDown(window, { key: 'R', shiftKey: true });
    expect(restartConfirm()).not.toBeInTheDocument();
    act(() => useJourneyStore.setState({ perkDraft: null }));

    // Rules panel open.
    fireEvent.click(screen.getByRole('button', { name: /how journey mode works/i }));
    fireEvent.keyDown(window, { key: 'R', shiftKey: true });
    expect(restartConfirm()).not.toBeInTheDocument();
  });

  test('Daily Challenge restart keeps the same Daily, re-seeds from scratch, and does not record an attempt', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /play daily/i }));
    advance(50);
    expect(journey().journeyActive).toBe(true);
    const initialDaily = journey().daily;
    expect(initialDaily).not.toBeNull();

    // Advance into the run, draw the first boss, lose a life.
    advanceClockTo(1000);
    fireEvent.click(hitButton());
    act(() => journey().spawnBoss(6000));
    const firstBossId = journey().currentBoss.id;
    advanceClockTo(2400);
    fireEvent.click(hitButton());
    expect(journey().lives).toBe(4);

    // Quick restart via Pause -> Restart.
    fireEvent.keyDown(window, { key: 'p' });
    fireEvent.click(within(pausedDialog()).getByRole('button', { name: /restart/i }));

    expect(journey()).toMatchObject({
      journeyActive: true,
      journeyEnded: false,
      lives: 5,
      totalHits: 0,
      difficulty: 'normal',
      paused: false,
      pausedAt: null,
    });
    expect(journey().daily).toEqual(initialDaily);
    // Re-seeded PRNG produces the exact same first boss again.
    act(() => journey().spawnBoss(6000));
    expect(journey().currentBoss.id).toBe(firstBossId);
    // No Daily attempt recorded for the abandoned run.
    expect(getDailyRecord(initialDaily.date)).toEqual({ best: 0, attempts: 0 });
    expect(localStorage.getItem(DAILY_KEY)).toBeNull();
    expect(localStorage.getItem(PROGRESS_KEY)).toBeNull();
  });
});

describe('power-up slots', () => {
  const slotButton = (n) => within(screen.getByTestId('powerup-slots')).getAllByRole('button')[n - 1];

  test('keys 1 and 2 use the slots; neither is a hit, and Space is still HIT', () => {
    beginJourney();
    act(() => useJourneyStore.setState({ powerUpSlots: ['doublePoints', 'shield'] }));
    expect(slotButton(1)).toHaveAccessibleName(/use 2× points \(key 1\)/i);
    expect(slotButton(2)).toHaveAccessibleName(/use shield \(key 2\)/i);

    advanceClockTo(1500); // off :00: a HIT here would be a miss
    fireEvent.keyDown(window, { key: '1' });
    fireEvent.keyDown(window, { key: '2' });
    expect(journey().powerUpSlots).toEqual([null, null]);
    expect(isEffectOn(journey(), 'doublePoints')).toBe(true);
    expect(isEffectOn(journey(), 'shield')).toBe(true);
    expect(journey()).toMatchObject({ lives: 5, totalHits: 0, lastJudgedWindow: null });
    expect(mockSounds.playPowerUpUse).toHaveBeenCalledTimes(2);
    expect(slotButton(1)).toBeDisabled();

    advanceClockTo(2000);
    fireEvent.keyDown(window, { key: ' ' });
    fireEvent.keyUp(window, { key: ' ' });
    expect(journey().totalHits).toBe(1);
    expect(journey().journeyScore).toBe(2);
  });

  test('tapping a slot uses it; while paused, slots and keys do nothing', () => {
    beginJourney();
    act(() => useJourneyStore.setState({ powerUpSlots: ['doublePoints', 'shield'] }));
    fireEvent.keyDown(window, { key: 'p' });
    fireEvent.keyDown(window, { key: '1' });
    expect(journey().powerUpSlots).toEqual(['doublePoints', 'shield']);
    fireEvent.keyDown(window, { key: 'p' });

    fireEvent.click(slotButton(2));
    expect(journey().powerUpSlots).toEqual(['doublePoints', null]);
    expect(isEffectOn(journey(), 'shield')).toBe(true);
  });
});
