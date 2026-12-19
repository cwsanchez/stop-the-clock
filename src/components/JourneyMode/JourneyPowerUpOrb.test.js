import { render, screen, fireEvent, act } from '@testing-library/react';

jest.mock('canvas-confetti', () => jest.fn());
jest.mock('../../hooks/useSound', () => {
  const mockSounds = {};
  ['playSuccess', 'playFail', 'playNewBest', 'playFeverHit', 'playFeverPerfect',
    'playMultiplierChime', 'playFeverEnd', 'playLifeLost', 'playBossDefeat',
    'playPowerUp', 'playShieldBreak', 'playHitTier', 'playPowerUpUse', 'playBossEscape', 'playOrbPop'].forEach((name) => { mockSounds[name] = jest.fn(); });
  return { __esModule: true, default: () => mockSounds, mockSounds };
});

// Power-up orbs pressed with a real mouse / finger, the way a browser does
// it. Regression: a press on an orb used to leave focus on the orb, so the
// player's next Space presses went to the orb (fired by the browser on
// keyup, i.e. late) instead of HIT: misses, and the orb never collected.
const originalEnv = process.env;
let App;
let useGameStore;
let useTimerStore;
let timerClock;
let getElapsedNow;
let useJourneyStore;
let POWERUPS;
let MINI_BOSSES;
let SPECIAL_BOSSES;
let FloatingTarget;
let BossOrb;
let ReaperOrb;
let mockSounds;
let RULES_SEEN_KEY;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  if (!window.PointerEvent) {
    window.PointerEvent = class PointerEvent extends MouseEvent {
      constructor(type, init = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
      }
    };
  }
  App = require('../App/App').default;
  useGameStore = require('../../stores/useGameStore').default;
  ({ default: useTimerStore, timerClock, getElapsedNow } = require('../../stores/useTimerStore'));
  ({ default: useJourneyStore, POWERUPS, MINI_BOSSES, SPECIAL_BOSSES } = require('../../stores/useJourneyStore'));
  ({ FloatingTarget } = require('./PowerUps'));
  ({ BossOrb, ReaperOrb } = require('./BossVisuals'));
  ({ mockSounds } = require('../../hooks/useSound'));
  ({ RULES_SEEN_KEY } = require('../../lib/rulesSeen'));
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
  useJourneyStore.getState().setDifficulty('normal'); // ±5 cs window
});

afterEach(() => {
  act(() => useJourneyStore.getState().resetJourney());
  jest.useRealTimers();
});

const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const journey = () => useJourneyStore.getState();

function beginJourney() {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: /begin journey/i }));
  advance(50);
  expect(journey().journeyActive).toBe(true);
  act(() => useJourneyStore.setState({ nextPowerUpAt: 0 })); // no random orbs
}

function advanceClockTo(ms) {
  advance(ms - getElapsedNow());
  expect(getElapsedNow()).toBe(ms);
}

const powerUp = (id) => POWERUPS.find((p) => p.id === id);

function spawnOrb(id, powerUpId = 'doublePoints', side = 'right') {
  act(() => useJourneyStore.setState({
    floatingTargets: [{
      id, powerUp: powerUp(powerUpId), side, y: 40, spawnTime: Date.now(), expiresAt: Date.now() + 6000,
    }],
  }));
  return screen.getByRole('button', { name: `${powerUp(powerUpId).name} orb` });
}

// jsdom marks every event a script dispatches as untrusted, and
// pressHandlers ignores untrusted pointerdowns (framer-motion's synthetic
// ones). Dispatch through jsdom's internals so it counts as a real press.
const jsdomImpl = (o) => o[Object.getOwnPropertySymbols(o).find((s) => s.description === 'impl')];
function trusted(target, event) {
  jsdomImpl(event).isTrusted = true;
  act(() => { jsdomImpl(target)._dispatch(jsdomImpl(event)); });
}

// A mouse press as Chrome does it: pointerdown, then mousedown, whose
// default action focuses the button (jsdom doesn't, so do it here), then
// pointerup and the click.
function mousePress(el) {
  trusted(el, new window.PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 1 }));
  if (el.isConnected && fireEvent.mouseDown(el)) act(() => el.focus());
  const target = el.isConnected ? el : document.body;
  trusted(target, new window.PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0, pointerId: 1 }));
  fireEvent.mouseUp(target);
  fireEvent.click(target, { detail: 1 });
}

// Space held for `holdMs`, as Chrome does it: if nothing took the keydown
// and a button has focus, the browser clicks that button on keyup.
function pressSpace(holdMs = 90) {
  const notPrevented = fireEvent.keyDown(document.activeElement, { key: ' ' });
  advance(holdMs);
  const focused = document.activeElement;
  fireEvent.keyUp(focused, { key: ' ' });
  if (notPrevented && focused.tagName === 'BUTTON') fireEvent.click(focused, { detail: 0 });
}

test('a mouse press on the 2× orb on :00 collects it: a hit, no miss, the clock keeps running', () => {
  beginJourney();
  advanceClockTo(1000);
  const orb = spawnOrb(1, 'doublePoints');

  mousePress(orb);

  expect(journey().powerUpSlots[0]).toBe('doublePoints');
  expect(journey().floatingTargets).toHaveLength(0);
  expect(screen.queryByRole('button', { name: /2× points orb/i })).not.toBeInTheDocument();
  expect(journey().totalHits).toBe(1);
  expect(journey().lives).toBe(5);
  expect(mockSounds.playLifeLost).not.toHaveBeenCalled();
  expect(mockSounds.playPowerUp).toHaveBeenCalledTimes(1);
  // The clock never stops in Journey.
  expect(useTimerStore.getState().running).toBe(true);
  advance(500);
  expect(getElapsedNow()).toBe(1500);
});

test('a mouse press on a power-up orb off :00 collects it immediately with no life lost and no accuracy entry', () => {
  const useRunStatsStore = require('../../stores/useRunStatsStore').default;
  beginJourney();
  advanceClockTo(1400);
  const orb = spawnOrb(1, 'doublePoints');

  mousePress(orb);

  expect(journey().powerUpSlots[0]).toBe('doublePoints');
  expect(journey().floatingTargets).toHaveLength(0);
  expect(screen.queryByRole('button', { name: /2× points orb/i })).not.toBeInTheDocument();
  expect(journey().totalHits).toBe(0);
  expect(journey().lives).toBe(5);
  expect(mockSounds.playLifeLost).not.toHaveBeenCalled();
  expect(mockSounds.playPowerUp).toHaveBeenCalledTimes(1);
  expect(useRunStatsStore.getState().offsets.journey).toEqual([]);

  // Following Space HITs on :00 are judged normally, and plain HIT off :00 is still a miss.
  advanceClockTo(2000);
  pressSpace(90);
  expect(journey().totalHits).toBe(1);
  expect(journey().lives).toBe(5);

  advanceClockTo(3400);
  pressSpace(90);
  expect(journey().lives).toBe(4);
  expect(mockSounds.playLifeLost).toHaveBeenCalledTimes(1);
});

test.each([
  ['off :00', { pressAt: 1400, hitsAfter: 0 }],
  ['on :00', { pressAt: 1000, hitsAfter: 0 }], // an orb it can't take is not a press
])('after a press %s with both slots full (the orb stays), no life is lost and the next Space presses are HITs', (_name, { pressAt, hitsAfter }) => {
  beginJourney();
  act(() => useJourneyStore.setState({ powerUpSlots: ['shield', 'shield'] }));
  advanceClockTo(pressAt);
  const orb = spawnOrb(2, 'doublePoints');

  mousePress(orb);
  expect(orb).toBeInTheDocument(); // not collected
  expect(journey().lives).toBe(5);
  expect(journey().totalHits).toBe(hitsAfter);
  expect(mockSounds.playLifeLost).not.toHaveBeenCalled();
  // The press didn't take focus, so Space still belongs to HIT.
  expect(document.activeElement).not.toBe(orb);

  for (const ms of [2000, 3000, 4000]) {
    advanceClockTo(ms);
    pressSpace(90); // judged on keydown (:00), not on keyup (.09, a miss)
  }
  expect(journey().totalHits).toBe(hitsAfter + 3);
  expect(journey().lives).toBe(5);

  // Once a slot frees up, the orb can be collected anytime.
  act(() => useJourneyStore.setState({ powerUpSlots: [null, null] }));
  advanceClockTo(4400);
  mousePress(orb);
  expect(journey().powerUpSlots[0]).toBe('doublePoints');
  expect(journey().lives).toBe(5);
});

test('a mouse press on a boss orb off :00 advances progress with no life lost and does not take focus', () => {
  const useRunStatsStore = require('../../stores/useRunStatsStore').default;
  beginJourney();
  advanceClockTo(1400);
  const bucky = MINI_BOSSES.find((b) => b.id === 'bucky');
  act(() => useJourneyStore.setState({
    currentBoss: { ...bucky, requirement: 3, objectiveDesc: '', timeLimitMs: 60000 },
    bossDeadline: Date.now() + 60000,
    bossProgress: 0,
    bossOrbs: [{ id: 3, x: 50, y: 50, spawnTime: Date.now(), expiresAt: Date.now() + 3000 }],
    lastBossOrbSpawnTime: Date.now(),
  }));
  const orb = screen.getByRole('button', { name: /boss orb/i });

  mousePress(orb);
  expect(orb).not.toBeInTheDocument();
  expect(journey().bossProgress).toBe(1);
  expect(journey().lives).toBe(5);
  expect(journey().totalHits).toBe(0);
  expect(document.activeElement).not.toBe(orb);
  expect(mockSounds.playLifeLost).not.toHaveBeenCalled();
  // Off :00 there's no hit chime, but the orb still pops.
  expect(mockSounds.playHitTier).not.toHaveBeenCalled();
  expect(mockSounds.playOrbPop).toHaveBeenCalledTimes(1);
  expect(useRunStatsStore.getState().offsets.journey).toEqual([]);

  advanceClockTo(2000);
  pressSpace(90);
  expect(journey().totalHits).toBe(1);
  expect(journey().lives).toBe(5);
});

test('orb clicks do nothing while the run is paused', () => {
  beginJourney();
  advanceClockTo(1400);
  const orb = spawnOrb(4, 'doublePoints');
  fireEvent.keyDown(window, { key: 'p' });
  expect(journey().pausedAt).not.toBeNull();

  mousePress(orb);
  expect(journey().powerUpSlots).toEqual([null, null]);
  expect(journey().floatingTargets).toHaveLength(1);
  expect(journey().lives).toBe(5);
});

test('power-up and Bucky boss orbs collect anytime off :00 without stopping the clock or costing a life', () => {
  beginJourney();
  advanceClockTo(1350);
  const powerUpOrb = spawnOrb(10, 'shield');
  const bucky = MINI_BOSSES.find((b) => b.id === 'bucky');
  act(() => useJourneyStore.setState({
    currentBoss: { ...bucky, requirement: 4, objectiveDesc: '', timeLimitMs: 60000 },
    bossDeadline: Date.now() + 60000,
    bossProgress: 0,
    bossOrbs: [{ id: 11, x: 50, y: 50, spawnTime: Date.now(), expiresAt: Date.now() + 3000 }],
    lastBossOrbSpawnTime: Date.now(),
  }));
  const bossOrb = screen.getByRole('button', { name: /boss orb/i });

  mousePress(powerUpOrb);
  expect(journey().powerUpSlots[0]).toBe('shield');
  expect(useTimerStore.getState().running).toBe(true);

  advanceClockTo(1650);
  mousePress(bossOrb);
  expect(journey().bossProgress).toBe(1);
  expect(journey().lives).toBe(5);
  expect(mockSounds.playLifeLost).not.toHaveBeenCalled();
  expect(useTimerStore.getState().running).toBe(true);
  advance(350);
  expect(getElapsedNow()).toBe(2000);
});

test('pressing inner child elements of power-up, boss, and reaper orbs registers the press and never bubbles', () => {
  const parentPointerDown = jest.fn();
  const parentClick = jest.fn();
  const onCollect = jest.fn();
  const onBossOrb = jest.fn();
  const onReaperOrb = jest.fn();
  const now = Date.now();

  render(
    <div onPointerDown={parentPointerDown} onClick={parentClick}>
      <FloatingTarget
        target={{ id: 1, powerUp: powerUp('doublePoints'), side: 'left', y: 35, spawnTime: now, expiresAt: now + 6000 }}
        onCollect={onCollect}
      />
      <BossOrb
        orb={{ id: 2, x: 50, y: 50, spawnTime: now, expiresAt: now + 3000 }}
        bossColor="#10b981"
        lifespan={3000}
        onClick={onBossOrb}
      />
      <ReaperOrb
        orb={{ id: 3, x: 40, y: 40, spawnTime: now, expiresAt: now + 8000 }}
        onClick={onReaperOrb}
      />
    </div>,
  );

  const powerUpBtn = screen.getByRole('button', { name: /2× points orb/i });
  const bossBtn = screen.getByRole('button', { name: /boss orb/i });
  const reaperBtn = screen.getByRole('button', { name: /reaper orb/i });

  // Full-circle hit area; power-up orbs (z-40) stack above boss / reaper orbs (z-30) so an overlapping
  // boss orb never swallows the power-up click. Inner children are pointer-events-none.
  // Sizes (88 / 84 / 84 px tap areas, ~90% under 400px) live in index.css.
  expect(powerUpBtn).toHaveClass('rounded-full', 'orb-tap-powerup', 'z-40');
  expect(bossBtn).toHaveClass('rounded-full', 'orb-tap-boss', '-translate-x-1/2', '-translate-y-1/2', 'z-30');
  expect(reaperBtn).toHaveClass('rounded-full', 'orb-tap-reaper', 'z-30');

  for (const btn of [powerUpBtn, bossBtn, reaperBtn]) {
    const descendants = Array.from(btn.querySelectorAll('*'));
    expect(descendants.length).toBeGreaterThan(0);
    for (const child of descendants) {
      expect(child).toHaveClass('pointer-events-none');
    }
  }

  // Pressing inner emoji span and inner circle div triggers each orb without bubbling.
  const powerUpEmoji = powerUpBtn.querySelector('span');
  const powerUpCircle = powerUpBtn.querySelector('.orb-core-powerup');
  mousePress(powerUpEmoji);
  mousePress(powerUpCircle);
  expect(onCollect).toHaveBeenCalledTimes(2);
  expect(onCollect).toHaveBeenCalledWith(1);

  const bossCircle = bossBtn.querySelector('.orb-core-boss');
  const bossCore = bossBtn.querySelector('.w-5.h-5');
  mousePress(bossCircle);
  mousePress(bossCore);
  expect(onBossOrb).toHaveBeenCalledTimes(2);
  expect(onBossOrb).toHaveBeenCalledWith(2);

  const reaperEmoji = reaperBtn.querySelector('span');
  mousePress(reaperEmoji);
  expect(onReaperOrb).toHaveBeenCalledTimes(1);
  expect(onReaperOrb).toHaveBeenCalledWith(3);

  expect(parentPointerDown).not.toHaveBeenCalled();
  expect(parentClick).not.toHaveBeenCalled();
});

test('reaper orb collects on real pointerdown without taking focus or losing a life', () => {
  beginJourney();
  advanceClockTo(1400);
  const now = Date.now();
  act(() => {
    useJourneyStore.setState({ specialBossOffer: { ...SPECIAL_BOSSES.bosses, objectiveId: 'bosses' } });
    journey().acceptSpecialBoss();
    useJourneyStore.setState({
      reaperOrbs: [{ id: 20, x: 40, y: 40, spawnTime: now, expiresAt: now + 8000 }],
    });
  });

  const reaperBtn = screen.getByRole('button', { name: /reaper orb/i });
  mousePress(reaperBtn.querySelector('span'));

  expect(journey().specialBossProgress).toBe(1);
  expect(journey().lives).toBe(5);
  expect(document.activeElement).not.toBe(reaperBtn);
  expect(mockSounds.playLifeLost).not.toHaveBeenCalled();
  expect(mockSounds.playOrbPop).toHaveBeenCalledTimes(1);
});

describe('orb juice (visual only, never touches the clock)', () => {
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
  afterEach(() => { delete window.matchMedia; });

  test('orbs pop in on their visual layer only, so the tap area is live from the first frame', () => {
    beginJourney();
    const orb = spawnOrb(30, 'shield');
    expect(orb).not.toHaveClass('orb-pop-in');
    const pop = orb.querySelector('.orb-pop-in');
    expect(pop).toHaveClass('pointer-events-none');
    // Pressed the moment it appears: collected.
    mousePress(orb);
    expect(journey().powerUpSlots[0]).toBe('shield');
  });

  test('a press squashes the orb without stopping the clock', () => {
    beginJourney();
    advanceClockTo(1400);
    act(() => useJourneyStore.setState({ powerUpSlots: ['shield', 'shield'] })); // full: the orb stays
    const orb = spawnOrb(31, 'doublePoints');
    mousePress(orb);
    expect(orb.querySelector('[data-orb-squash]')).toHaveClass('orb-squash', 'pointer-events-none');
    expect(useTimerStore.getState().running).toBe(true);
    advance(600);
    expect(getElapsedNow()).toBe(2000);
  });

  test('a taken orb bursts on the stage canvas; under reduced motion a static bright ring shows instead', () => {
    const { subscribeStageFx } = require('./stageFx');
    const events = [];
    const unsubscribe = subscribeStageFx((e) => events.push(e));
    setReducedMotion(false);
    beginJourney();
    advanceClockTo(1400);
    mousePress(spawnOrb(32, 'shield'));
    expect(events.filter((e) => e.type === 'orbCollect')).toHaveLength(1);
    expect(screen.queryByTestId('orb-collect-flash')).not.toBeInTheDocument();

    setReducedMotion(true);
    mousePress(spawnOrb(33, 'doublePoints'));
    expect(events.filter((e) => e.type === 'orbCollect')).toHaveLength(1); // no canvas FX
    const flash = screen.getByTestId('orb-collect-flash');
    expect(flash).toHaveClass('pointer-events-none');
    expect(flash.style.animation).toBe('');
    advance(250);
    expect(screen.queryByTestId('orb-collect-flash')).not.toBeInTheDocument();
    expect(useTimerStore.getState().running).toBe(true);
    unsubscribe();
  });
});

test('clicking empty background or outside buttons in Journey mode does not trigger a miss or lose a life', () => {
  const useRunStatsStore = require('../../stores/useRunStatsStore').default;
  beginJourney();
  advanceClockTo(1400);

  const hitBtn = screen.getByRole('button', { name: /hit!/i });
  const centerColumn = hitBtn.parentElement.parentElement;
  const playCard = centerColumn.parentElement;
  const clock = screen.getByTestId('journey-clock');

  // Verify the center column sits below orbs (z-10 vs z-30).
  expect(centerColumn.className).toMatch(/\bz-10\b/);

  mousePress(playCard);
  mousePress(centerColumn);
  mousePress(hitBtn.parentElement); // wrapper beside HIT!
  mousePress(clock);
  mousePress(document.body);

  expect(journey().lives).toBe(5);
  expect(journey().totalHits).toBe(0);
  expect(mockSounds.playLifeLost).not.toHaveBeenCalled();
  expect(useRunStatsStore.getState().offsets.journey).toEqual([]);
});

test('a press starting on an orb and released over HIT! off :00 does not trigger HIT!', () => {
  beginJourney();
  advanceClockTo(1400);
  const orb = spawnOrb(30, 'doublePoints');
  const hitBtn = screen.getByRole('button', { name: /hit!/i });

  trusted(orb, new window.PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 7 }));
  // Orb is collected immediately; user releases pointer over HIT! button.
  expect(journey().powerUpSlots[0]).toBe('doublePoints');
  trusted(hitBtn, new window.PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0, pointerId: 7 }));
  fireEvent.mouseUp(hitBtn);
  fireEvent.click(hitBtn, { detail: 1 });

  expect(journey().lives).toBe(5);
  expect(journey().totalHits).toBe(0);
  expect(mockSounds.playLifeLost).not.toHaveBeenCalled();
});

test('clicking the HIT! button off :00 is still a miss, and Space on :00 still hits normally', () => {
  beginJourney();
  const hitBtn = screen.getByRole('button', { name: /hit!/i });

  advanceClockTo(1400);
  mousePress(hitBtn);
  expect(journey().lives).toBe(4);
  expect(mockSounds.playLifeLost).toHaveBeenCalledTimes(1);

  advanceClockTo(2000);
  pressSpace(90);
  expect(journey().totalHits).toBe(1);
  expect(journey().lives).toBe(4);
});

test('reactive stage canvas stays pointer-events-none at z-0 and orb expiry rings keep pointer-events-none and pause when frozen', () => {
  beginJourney();
  const canvas = screen.getByTestId('journey-stage-canvas');
  expect(canvas).toHaveClass('pointer-events-none', 'z-0');
  expect(canvas).toHaveAttribute('aria-hidden', 'true');

  // Spawn an orb that mounted 1500 ms after spawnTime to verify negative animation-delay.
  const spawnedAt = Date.now() - 1500;
  act(() => useJourneyStore.setState({
    floatingTargets: [{
      id: 40,
      powerUp: powerUp('doublePoints'),
      side: 'right',
      y: 40,
      spawnTime: spawnedAt,
      expiresAt: spawnedAt + 6000,
    }],
  }));

  const orbBtn = screen.getByRole('button', { name: /2× points orb/i });
  const ringSvg = orbBtn.querySelector('[data-testid="orb-expiry-ring"]');
  expect(ringSvg).toBeInTheDocument();
  expect(ringSvg).toHaveAttribute('aria-hidden', 'true');
  expect(ringSvg).toHaveClass('pointer-events-none');

  const circles = Array.from(ringSvg.querySelectorAll('circle'));
  expect(circles.length).toBeGreaterThanOrEqual(1);
  for (const circle of circles) {
    expect(circle).toHaveClass('pointer-events-none');
  }

  const animatedCircle = circles.find((c) => c.style.animationName === 'orb-expiry-ring');
  expect(animatedCircle).toBeDefined();
  expect(animatedCircle.style.animationDuration).toBe('6000ms');
  expect(animatedCircle.style.animationDelay).toBe('-1500ms');
  expect(animatedCircle.style.animationPlayState).toBe('running');

  // Freezing the run pauses the expiry ring animation cleanly.
  fireEvent.keyDown(window, { key: 'p' });
  expect(journey().pausedAt).not.toBeNull();
  expect(animatedCircle.style.animationPlayState).toBe('paused');
});

// Edge / corner boss orbs sit over the power-up orb lanes (left / right 4%).
// In Chrome a single press takes the boss orb (it is on top), and the next
// presses land on the power-up orb underneath. With both slots full that
// orb can't be taken and stays, so its presses must not count as hits
// either: before, each one on :00 was a HIT that could never miss.
test.each([
  ['top-left', 10, 20, 'left'],
  ['top-right', 90, 20, 'right'],
  ['bottom-left', 10, 70, 'left'],
  ['bottom-right', 90, 70, 'right'],
])('a %s boss orb over a power-up orb with full slots: one press takes it, spamming the spot adds no hits', (_name, x, y, side) => {
  beginJourney();
  const bucky = MINI_BOSSES.find((b) => b.id === 'bucky');
  act(() => useJourneyStore.setState({
    currentBoss: { ...bucky, requirement: 5, objectiveDesc: '', timeLimitMs: 60000 },
    bossDeadline: Date.now() + 60000,
    bossProgress: 0,
    bossOrbs: [{ id: 9, x, y, spawnTime: Date.now(), expiresAt: Date.now() + 60000 }],
    lastBossOrbSpawnTime: Date.now() + 60000, // no more boss orbs
    powerUpSlots: ['shield', 'shield'],
  }));
  const powerUpOrb = spawnOrb(4, 'doublePoints', side);
  const bossOrb = screen.getByRole('button', { name: /boss orb/i });

  advanceClockTo(1400);
  mousePress(bossOrb);
  expect(journey().bossProgress).toBe(1);
  expect(bossOrb).not.toBeInTheDocument();

  for (const ms of [2000, 2010, 3000, 3400, 4000]) {
    advanceClockTo(ms);
    mousePress(powerUpOrb);
  }
  expect(powerUpOrb).toBeInTheDocument(); // still can't be taken
  expect(journey()).toMatchObject({ totalHits: 0, lives: 5, lastJudgedWindow: null, perfectStreak: 0 });
  expect(mockSounds.playLifeLost).not.toHaveBeenCalled();

  // HIT! on :00 is still judged as usual.
  advanceClockTo(5000);
  pressSpace(90);
  expect(journey().totalHits).toBe(1);
});

test('boss orbs left on screen during the defeat animation are not presses', () => {
  beginJourney();
  const bucky = MINI_BOSSES.find((b) => b.id === 'bucky');
  act(() => useJourneyStore.setState({
    currentBoss: { ...bucky, requirement: 5, objectiveDesc: '', timeLimitMs: 60000 },
    bossDefeatedAnimation: true,
    bossOrbs: [{ id: 9, x: 90, y: 70, spawnTime: Date.now(), expiresAt: Date.now() + 60000 }],
    lastBossOrbSpawnTime: Date.now() + 60000,
  }));
  const bossOrb = screen.getByRole('button', { name: /boss orb/i });
  for (const ms of [1000, 2000, 3000]) {
    advanceClockTo(ms);
    mousePress(bossOrb);
  }
  expect(journey()).toMatchObject({ totalHits: 0, lives: 5, lastJudgedWindow: null });
});

// Regression (Chris's playtest, ~50 s into a run): once both slots were
// full, pressing a power-up orb played the squash but the orb stayed, with
// no hint why. A refused press now shakes the slots and says so.
test('pressing a power-up orb with every slot full shows "Slots full" on the slots, then it clears', () => {
  beginJourney();
  advanceClockTo(1400);
  expect(screen.queryByTestId('slots-full-notice')).not.toBeInTheDocument();
  act(() => useJourneyStore.setState({ powerUpSlots: ['shield', 'doublePoints'] }));
  const orb = spawnOrb(40, 'shield');

  mousePress(orb);
  expect(orb).toBeInTheDocument(); // refused: the orb stays
  expect(journey().powerUpSlots).toEqual(['shield', 'doublePoints']);
  const notice = screen.getByTestId('slots-full-notice');
  expect(notice).toHaveTextContent(/slots full — press 1 or 2/i);
  expect(screen.getByTestId('powerup-slots')).toHaveClass('slots-full-shake');

  // Pressing again keeps the hint up (and restarts its timer).
  advance(1000);
  mousePress(orb);
  advance(1000);
  expect(screen.getByTestId('slots-full-notice')).toBeInTheDocument();
  advance(700);
  expect(screen.queryByTestId('slots-full-notice')).not.toBeInTheDocument();
  expect(screen.getByTestId('powerup-slots')).not.toHaveClass('slots-full-shake');

  // Use a slot (key 1), then the same orb collects and no hint appears.
  fireEvent.keyDown(window, { key: '1' });
  expect(journey().powerUpSlots[0]).toBeNull();
  mousePress(orb);
  expect(journey().powerUpSlots[0]).toBe('shield');
  expect(screen.queryByRole('button', { name: 'Shield orb' })).not.toBeInTheDocument();
  expect(screen.queryByTestId('slots-full-notice')).not.toBeInTheDocument();
});

test('a collected power-up orb never shows the slots-full hint', () => {
  beginJourney();
  advanceClockTo(1400);
  mousePress(spawnOrb(41, 'doublePoints'));
  expect(journey().powerUpSlots[0]).toBe('doublePoints');
  expect(screen.queryByTestId('slots-full-notice')).not.toBeInTheDocument();
});
