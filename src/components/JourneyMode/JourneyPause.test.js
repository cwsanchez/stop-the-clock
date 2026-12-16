import { render, screen, fireEvent, act, within } from '@testing-library/react';

jest.mock('canvas-confetti', () => jest.fn());
jest.mock('../../hooks/useSound', () => {
  const mockSounds = {};
  ['playSuccess', 'playFail', 'playNewBest', 'playFeverHit', 'playFeverPerfect',
    'playMultiplierChime', 'playFeverEnd', 'playLifeLost', 'playBossDefeat',
    'playPowerUp', 'playShieldBreak', 'playHitTier', 'playPowerUpUse', 'playBossEscape'].forEach((name) => { mockSounds[name] = jest.fn(); });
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
let RULES_SEEN_KEY;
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
  ({ RULES_SEEN_KEY } = require('../../lib/rulesSeen'));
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

  // The inactivity limit still counts from the run's last hit (its start):
  // the first life goes just after 5 s of game time, not 25 s.
  advanceClockTo(4900);
  expect(journey().lives).toBe(5);
  advanceClockTo(5300);
  expect(journey().lives).toBe(4);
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
    objectiveBonus: (0 / 6 + 2 / 60 + 0 / 4) / 3 * 150,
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
  const [resume, endRun] = Array.from(dialog.querySelectorAll('button'));

  fireEvent.keyDown(document.activeElement, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(endRun);
  fireEvent.keyDown(document.activeElement, { key: 'Tab' });
  expect(document.activeElement).toBe(resume);
  fireEvent.keyDown(document.activeElement, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(endRun);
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
