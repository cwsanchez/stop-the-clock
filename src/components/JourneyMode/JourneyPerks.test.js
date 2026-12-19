import { render, screen, fireEvent, act, within } from '@testing-library/react';

jest.mock('canvas-confetti', () => jest.fn());
jest.mock('../../hooks/useSound', () => {
  const mockSounds = {};
  ['playSuccess', 'playFail', 'playNewBest', 'playFeverHit', 'playFeverPerfect',
    'playMultiplierChime', 'playFeverEnd', 'playLifeLost', 'playBossDefeat',
    'playPowerUp', 'playShieldBreak', 'playHitTier', 'playPowerUpUse', 'playBossEscape', 'playOrbPop'].forEach((name) => { mockSounds[name] = jest.fn(); });
  return { __esModule: true, default: () => mockSounds, mockSounds };
});

// Offline, like a fresh clone. Fake timers drive Date.now(), the game clock
// and animation frames together.
const originalEnv = process.env;
let App;
let useGameStore;
let useTimerStore;
let timerClock;
let getElapsedNow;
let useJourneyStore;
let MINI_BOSSES;
let SPECIAL_BOSSES;
let isEffectOn;
let RULES_SEEN_KEY;
let perks;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('../App/App').default;
  useGameStore = require('../../stores/useGameStore').default;
  ({ default: useTimerStore, timerClock, getElapsedNow } = require('../../stores/useTimerStore'));
  ({ default: useJourneyStore, MINI_BOSSES, SPECIAL_BOSSES, isEffectOn } = require('../../stores/useJourneyStore'));
  ({ RULES_SEEN_KEY } = require('../../lib/rulesSeen'));
  perks = require('../../game/perks');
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
  jest.restoreAllMocks();
  delete window.matchMedia;
});

const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const journey = () => useJourneyStore.getState();
const hitButton = () => screen.getByRole('button', { name: /hit!/i });
const draftDialog = () => screen.queryByRole('dialog', { name: /choose a perk/i });
const cards = () => within(draftDialog()).getAllByRole('button');
const key = (k) => fireEvent.keyDown(document.activeElement, { key: k });

function beginJourney() {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: /begin journey/i }));
  advance(50);
  expect(journey().journeyActive).toBe(true);
}

function advanceClockTo(ms) {
  advance(ms - getElapsedNow());
  expect(getElapsedNow()).toBe(ms);
}

// Beats a one-hit Sentinel (a regular mini-boss) with a HIT at `ms`.
function beatMiniBossAt(ms) {
  const sentinel = MINI_BOSSES.find((b) => b.id === 'sentinel');
  const before = journey().bossesDefeated;
  advanceClockTo(ms); // (lets an earlier boss's defeat animation finish first)
  act(() => useJourneyStore.setState({
    currentBoss: { ...sentinel, requirement: 1, objectiveDesc: '', timeLimitMs: 60000 },
    bossDeadline: Date.now() + 60000,
    bossProgress: 0,
    hitsWithoutMiss: 0,
    bossSpawnTime: 0,
    bossDefeatedAnimation: false,
  }));
  fireEvent.click(hitButton());
  expect(journey().bossesDefeated).toBe(before + 1);
}

// Accepts the Lich King (a special boss) one hit from its goal, then beats
// it with a HIT at `ms`. Only a beaten special boss opens a perk draft.
// Math.random is pinned for that press, so the draft is the first three
// perks: Steady Hand, Extra Pocket, Long Shield.
function beatBossAt(ms) {
  advanceClockTo(ms);
  act(() => {
    useJourneyStore.setState({
      specialBossOffer: { ...SPECIAL_BOSSES.hits, objectiveId: 'hits' },
      pendingSpecialBosses: ['hits'],
    });
    useJourneyStore.getState().acceptSpecialBoss();
    useJourneyStore.setState({ specialBossProgress: SPECIAL_BOSSES.hits.goal - 1 });
  });
  const spy = jest.spyOn(Math, 'random').mockReturnValue(0);
  fireEvent.click(hitButton());
  spy.mockRestore();
  expect(journey().currentSpecialBoss).toBeNull();
}

const FIRST_THREE = ['steadyHand', 'extraPocket', 'longShield'];

test('a beaten regular mini-boss opens no draft and the run keeps going', () => {
  beginJourney();
  beatMiniBossAt(1000);
  expect(journey().perkDraft).toBeNull();
  expect(draftDialog()).not.toBeInTheDocument();
  advance(1000);
  expect(getElapsedNow()).toBe(2000); // not frozen
});

test('an accepted special boss, beaten, opens a draft of three cards, and the run is frozen until a pick', () => {
  beginJourney();
  beatBossAt(1000);
  expect(journey().perkDraft).toEqual(FIRST_THREE);
  expect(draftDialog()).toBeInTheDocument();
  expect(cards()).toHaveLength(3);
  expect(cards()[0]).toHaveAccessibleName(/steady hand/i);
  expect(document.activeElement).toBe(draftDialog());

  // A Shield running and the next boss due: neither moves while drafting.
  const now = Date.now();
  act(() => useJourneyStore.setState({ powerUpEndsAt: { doublePoints: 0, shield: now + 3000 } }));
  const spawnIn = journey().bossSpawnTime - now;

  advance(30000); // far past the inactivity limit, the Shield and the spawn
  expect(getElapsedNow()).toBe(1000);
  expect(journey().lives).toBe(5);
  expect(journey().currentBoss === null || journey().bossDefeatedAnimation).toBe(true);
  expect(isEffectOn(journey(), 'shield')).toBe(true);
  // HIT does nothing while the draft is open.
  fireEvent.click(hitButton());
  expect(journey().totalHits).toBe(1);

  fireEvent.click(cards()[2]); // Long Shield
  expect(draftDialog()).not.toBeInTheDocument();
  expect(journey().perks).toEqual({ longShield: 1 });
  const later = Date.now();
  expect(journey().powerUpEndsAt.shield - later).toBe(3000);
  expect(journey().bossSpawnTime - later).toBe(spawnIn);

  // Resumed exactly where it froze; the inactivity limit counts from the hit.
  advance(1000);
  expect(getElapsedNow()).toBe(2000);
  advanceClockTo(5900);
  expect(journey().lives).toBe(5);
  expect(document.activeElement).toBe(document.body);
});

test('keys 1 / 2 / 3 pick a card and never use a power-up slot', () => {
  beginJourney();
  act(() => useJourneyStore.setState({ powerUpSlots: ['doublePoints', 'shield'] }));
  beatBossAt(1000);
  key('2'); // Extra Pocket
  expect(journey().perks).toEqual({ extraPocket: 1 });
  expect(journey().powerUpSlots).toEqual(['doublePoints', 'shield', null]);
  expect(isEffectOn(journey(), 'doublePoints')).toBe(false);
  expect(isEffectOn(journey(), 'shield')).toBe(false);
  // The new slot shows, and key 3 now reaches it.
  expect(within(screen.getByTestId('powerup-slots')).getAllByRole('button')).toHaveLength(3);
  act(() => useJourneyStore.setState({ powerUpSlots: [null, null, 'shield'] }));
  fireEvent.keyDown(window, { key: '3' });
  expect(isEffectOn(journey(), 'shield')).toBe(true);
});

test('Enter / Space on the dialog do nothing; arrows pick a card, Enter or Space takes it; neither is a HIT', () => {
  beginJourney();
  beatBossAt(1000);
  // Mashing HIT keys as the boss falls: no pick, no hit, no miss.
  key('Enter');
  key(' ');
  fireEvent.keyDown(window, { key: 'Enter' });
  expect(draftDialog()).toBeInTheDocument();
  expect(journey()).toMatchObject({ totalHits: 1, lives: 5 });

  key('ArrowRight');
  expect(document.activeElement).toBe(cards()[0]);
  key('ArrowRight');
  expect(document.activeElement).toBe(cards()[1]);
  key('ArrowLeft');
  key('ArrowLeft');
  expect(document.activeElement).toBe(cards()[2]); // wraps
  key('Enter');
  expect(journey().perks).toEqual({ longShield: 1 });
  expect(journey()).toMatchObject({ totalHits: 1, lives: 5, perkDraft: null });

  // A second draft, taken with Space.
  beatBossAt(4000);
  key('ArrowDown');
  key(' ');
  expect(journey().perks).toEqual({ longShield: 1, steadyHand: 1 });
  expect(journey()).toMatchObject({ totalHits: 2, lives: 5 });
});

test('Tab stays inside the draft; P and Escape do not close it', () => {
  beginJourney();
  beatBossAt(1000);
  const [first, , last] = cards();
  fireEvent.keyDown(document.activeElement, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(last);
  key('Tab');
  expect(document.activeElement).toBe(first);
  key('p');
  key('Escape');
  expect(draftDialog()).toBeInTheDocument();
  expect(journey().paused).toBe(false);
  expect(screen.queryByRole('dialog', { name: /paused/i })).not.toBeInTheDocument();
});

test('hiding the tab while drafting leaves the run paused after the pick', () => {
  beginJourney();
  beatBossAt(1000);
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  key('1');
  expect(screen.getByRole('dialog', { name: /paused/i })).toBeInTheDocument();
  advance(5000);
  expect(getElapsedNow()).toBe(1000);
});

test('the HUD shows owned perks as small pills with their effect in the title', () => {
  beginJourney();
  expect(screen.queryByTestId('journey-perks')).not.toBeInTheDocument();
  beatBossAt(1000);
  key('1'); // Steady Hand
  const list = screen.getByTestId('journey-perks');
  const [pill] = within(list).getAllByRole('listitem');
  expect(pill).toHaveAttribute('title', expect.stringMatching(/^Steady Hand: .*\(20 hits left\)$/));
  expect(pill.textContent).toBe(`🎯${perks.STEADY_HAND_HITS}`);
  // Wraps within the slots' width (3 × 44px + gaps), so it fits at 360px.
  expect(list.className).toMatch(/flex-wrap/);
  expect(list.className).toMatch(/max-w-\[9rem\]/);

  act(() => useJourneyStore.setState({ perks: { steadyHand: 2, heartAtPrice: 1 }, lives: 6 }));
  expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  expect(within(list).getAllByRole('listitem')[0]).toHaveAttribute('title', expect.stringMatching(/^Steady Hand ×2/));
  expect(screen.getByText('6')).toBeInTheDocument(); // the lives count past 5
});

test('the draft pops in, except with reduced motion', () => {
  const setReducedMotion = (reduce) => {
    window.matchMedia = jest.fn().mockImplementation((query) => ({
      matches: reduce && query === '(prefers-reduced-motion: reduce)',
      media: query,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    }));
  };
  setReducedMotion(false);
  beginJourney();
  beatBossAt(1000);
  expect(draftDialog().style.animation).toMatch(/journey-draft-in/);
  key('1');

  setReducedMotion(true);
  beatBossAt(4000);
  expect(draftDialog()).toBeInTheDocument();
  expect(draftDialog().style.animation).toBe('');
});

test('the rules panel lists every perk from the constants', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: /how journey mode works|rules/i }));
  const text = document.body.textContent;
  perks.PERKS.forEach((p) => {
    expect(text).toContain(p.name);
  });
  expect(text).toContain(perks.PERKS[0].description);
});
