import { render, screen, fireEvent, act } from '@testing-library/react';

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
let confetti;
let mockSounds;
let RULES_SEEN_KEY;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('../App/App').default;
  useGameStore = require('../../stores/useGameStore').default;
  ({ default: useTimerStore, timerClock, getElapsedNow } = require('../../stores/useTimerStore'));
  ({ default: useJourneyStore, MINI_BOSSES } = require('../../stores/useJourneyStore'));
  confetti = require('canvas-confetti');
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
  useJourneyStore.getState().setDifficulty('normal');
});

afterEach(() => {
  act(() => useJourneyStore.getState().resetJourney());
  jest.useRealTimers();
});

const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const journey = () => useJourneyStore.getState();
const boss = (id) => MINI_BOSSES.find((b) => b.id === id);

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

function setBoss(b, requirement, extra = {}) {
  act(() => useJourneyStore.setState({
    currentBoss: { ...b, requirement, objectiveDesc: '', timeLimitMs: 60000 },
    bossDeadline: Date.now() + 60000,
    bossProgress: 0,
    hitsWithoutMiss: 0,
    bossSpawnTime: 0,
    ...extra,
  }));
}

const hitButton = () => screen.getByRole('button', { name: /hit!/i });

test('a chain boss celebrates on the defeating HIT, every time', () => {
  beginJourney();
  for (let round = 0; round < 3; round++) {
    const start = 1000 + round * 5000;
    setBoss(boss('sentinel'), 2);
    advanceClockTo(start);
    fireEvent.click(hitButton());
    expect(mockSounds.playBossDefeat).toHaveBeenCalledTimes(round);

    advanceClockTo(start + 1000);
    const confettiBefore = confetti.mock.calls.length;
    fireEvent.click(hitButton()); // the defeating hit
    // Synchronously, on this input: no later press or timer needed.
    expect(mockSounds.playBossDefeat).toHaveBeenCalledTimes(round + 1);
    expect(confetti.mock.calls.length).toBeGreaterThan(confettiBefore);
    expect(journey().bossesDefeated).toBe(round + 1);
    // A regular mini-boss opens no perk draft: play carries straight on.
    expect(journey().perkDraft).toBeNull();
    expect(journey().pausedAt).toBeNull();

    advance(2500); // the defeat animation clears the boss
    expect(journey().currentBoss).toBeNull();
  }
});

test('an orb boss celebrates on the defeating :00 orb click', () => {
  beginJourney();
  advanceClockTo(2000);
  setBoss(boss('bucky'), 1, {
    bossOrbs: [{ id: 3, x: 50, y: 50, spawnTime: Date.now(), expiresAt: Date.now() + 3000 }],
    lastBossOrbSpawnTime: Date.now(),
  });
  fireEvent.click(screen.getByRole('button', { name: /boss orb/i }));
  expect(journey().bossesDefeated).toBe(1);
  expect(mockSounds.playBossDefeat).toHaveBeenCalledTimes(1);
  expect(confetti).toHaveBeenCalled();
});

test('an orb boss celebrates on an off-:00 defeating orb click, with no life lost, accuracy miss or perk draft', () => {
  const useRunStatsStore = require('../../stores/useRunStatsStore').default;
  beginJourney();
  advanceClockTo(2400);
  setBoss(boss('bucky'), 1, {
    bossOrbs: [{ id: 3, x: 50, y: 50, spawnTime: Date.now(), expiresAt: Date.now() + 3000 }],
    lastBossOrbSpawnTime: Date.now(),
  });
  fireEvent.click(screen.getByRole('button', { name: /boss orb/i }));
  expect(journey().bossesDefeated).toBe(1);
  expect(journey().lives).toBe(5);
  expect(journey().totalHits).toBe(0);
  expect(journey().perkDraft).toBeNull();
  expect(journey().pausedAt).toBeNull();
  expect(mockSounds.playBossDefeat).toHaveBeenCalledTimes(1);
  expect(confetti).toHaveBeenCalled();
  expect(mockSounds.playLifeLost).not.toHaveBeenCalled();
  expect(screen.queryByTestId('life-lost-flash')).not.toBeInTheDocument();
  expect(useRunStatsStore.getState().offsets.journey).toEqual([]);
});

test('a boss that runs out of time escapes with a flash and a sound', () => {
  beginJourney();
  advanceClockTo(1000);
  fireEvent.click(hitButton());
  setBoss(boss('sentinel'), 5);
  act(() => useJourneyStore.setState({ bossDeadline: Date.now() + 1000 }));
  advanceClockTo(2000);
  fireEvent.click(hitButton());
  advance(250);
  expect(journey().currentBoss).toBeNull();
  expect(journey().lives).toBe(4);
  expect(mockSounds.playLifeLost).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('life-lost-flash')).toBeInTheDocument();
  expect(screen.getByText(/the sentinel escaped/i)).toBeInTheDocument();
  expect(mockSounds.playBossEscape).toHaveBeenCalledTimes(1);
});

test('the HUD shows the tempo level and window from the constants', () => {
  const { TEMPO_TOLERANCE_CS, getMaxTempoLevel } = require('../../game/judge');
  const row = TEMPO_TOLERANCE_CS.normal;
  const max = getMaxTempoLevel('normal');
  beginJourney();
  expect(screen.getByTestId('journey-tempo').textContent).toBe(`Tempo 0/${max}·±0.05s`);
  expect(row[3]).toBe(4.4);
  act(() => useJourneyStore.setState({ tempoLevel: 3 }));
  expect(screen.getByTestId('journey-tempo').textContent).toBe(`Tempo 3/${max}·±0.044s`);
  act(() => useJourneyStore.setState({ tempoLevel: max }));
  expect(screen.getByTestId('journey-tempo').textContent).toBe(`Tempo ${max}/${max}·±0.005s`);
});

// Starts the Soul Reaper right after a hit at 1.00, with `orbs` reaper orbs
// that slip away 500 ms later, and `extra` state.
function reaperAboutToStrike(orbs, extra = {}) {
  beginJourney();
  advanceClockTo(1000);
  fireEvent.click(hitButton());
  const { SPECIAL_BOSSES } = require('../../stores/useJourneyStore');
  act(() => {
    useJourneyStore.setState({ specialBossOffer: { ...SPECIAL_BOSSES.bosses, objectiveId: 'bosses' } });
    journey().acceptSpecialBoss();
    const now = Date.now();
    useJourneyStore.setState({
      reaperOrbs: Array.from({ length: orbs }, (_, id) => ({
        id: 100 + id, x: 30, y: 30, spawnTime: now, expiresAt: now + 500,
      })),
      ...extra(now),
    });
  });
  jest.clearAllMocks();
}

// Steps time until `done()` holds (at most 1 s).
function advanceUntil(done) {
  for (let i = 0; i < 20 && !done(); i++) advance(50);
  expect(done()).toBe(true);
}

test('reaper orbs slipping away together flash and sound once, and cost one life', () => {
  reaperAboutToStrike(3, () => ({}));
  advanceUntil(() => journey().lives < 5);
  expect(journey().lives).toBe(4);
  expect(mockSounds.playLifeLost).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('life-lost-flash')).toBeInTheDocument();
});

test('the shield takes the reaper\'s life instead, with the shield flash and sound', () => {
  reaperAboutToStrike(2, (now) => ({ powerUpEndsAt: { doublePoints: 0, shield: now + 15000 } }));
  advanceUntil(() => journey().powerUpEndsAt.shield === 0);
  expect(journey().lives).toBe(5);
  expect(mockSounds.playShieldBreak).toHaveBeenCalledTimes(1);
  expect(mockSounds.playLifeLost).not.toHaveBeenCalled();
  expect(screen.getByTestId('shield-flash')).toBeInTheDocument();
});

test('the click that destroys the last reaper orb needed celebrates', () => {
  const { SOUL_REAPER_ORBS } = require('../../stores/useJourneyStore');
  reaperAboutToStrike(1, (now) => ({
    specialBossProgress: SOUL_REAPER_ORBS - 1,
    reaperOrbs: [{ id: 5, x: 30, y: 30, spawnTime: now, expiresAt: now + 8000 }],
  }));
  fireEvent.click(document.querySelector('.reaper-orb'));
  expect(journey().currentSpecialBoss).toBeNull();
  expect(mockSounds.playBossDefeat).toHaveBeenCalledTimes(1);
  expect(confetti).toHaveBeenCalled();
});

test('the end screen shows the breakdown the final score was computed from', () => {
  beginJourney();
  setBoss(boss('sentinel'), 2);
  advanceClockTo(1000);
  fireEvent.click(hitButton());
  advanceClockTo(2000);
  fireEvent.click(hitButton()); // defeats the boss (no perk draft for a mini-boss)
  expect(journey().perkDraft).toBeNull();
  advanceClockTo(3300);
  fireEvent.click(hitButton()); // a miss
  advanceClockTo(4000);
  act(() => {
    journey().endJourney(getElapsedNow());
  });

  const b = journey().scoreBreakdown;
  const table = screen.getByTestId('journey-score-breakdown');
  const values = Array.from(table.querySelectorAll('tr td:last-child')).map((td) => td.textContent);
  expect(values).toEqual([b.rawScore, b.bossBonus, b.objectiveBonus, b.subtotal, b.afterEfficiency, b.final]
    .map((n) => n.toFixed(2)));
  expect(table.textContent).toMatch(/Boss bonus \(1 × 50\)/);
  expect(table.textContent).toMatch(/Efficiency 50\.0%/);
  expect(table.textContent).toMatch(/Normal ×1\.5/);
  expect(b.final).toBe(journey().finalScore);
});

test('during a boss fight the countdown is visible, in its own row above the clock', () => {
  beginJourney();
  advanceClockTo(1000);
  setBoss(boss('sentinel'), 5);
  act(() => useJourneyStore.setState({ bossDeadline: Date.now() + 12000 }));
  advance(1000);

  const timer = screen.getByTestId('boss-timer');
  expect(timer).toBeVisible();
  expect(timer.textContent).toMatch(/⏱ 1[01]s/);
  advance(3000);
  expect(screen.getByTestId('boss-timer').textContent).toMatch(/⏱ [78]s/);

  // Laid out in flow, not floated over the digits: neither the card nor
  // its row is absolutely positioned, and the row comes before the clock.
  const card = screen.getByTestId('boss-card');
  const slot = screen.getByTestId('boss-slot');
  expect(slot).toContainElement(card);
  expect(card.className).not.toMatch(/\babsolute\b/);
  expect(slot.className).not.toMatch(/\babsolute\b/);
  const clockDigits = screen.getByTestId('journey-clock');
  expect(slot.compareDocumentPosition(clockDigits) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(slot).not.toContainElement(clockDigits);
});

describe('hit feedback (juice)', () => {
  const clockFx = () => screen.getByTestId('journey-clock-fx');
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

  test('each hit shows its tier and offset, pulses the clock and plays the tier\'s tone', () => {
    setReducedMotion(false);
    beginJourney();
    advanceClockTo(1000);
    fireEvent.click(hitButton());
    expect(screen.getByTestId('hit-tier')).toHaveTextContent(/^PERFECT$/);
    expect(clockFx().style.animation).toMatch(/journey-hit-pulse/);
    expect(mockSounds.playHitTier).toHaveBeenLastCalledWith('perfect', 1);

    advanceClockTo(2000);
    fireEvent.click(hitButton());
    expect(mockSounds.playHitTier).toHaveBeenLastCalledWith('perfect', 2); // pitch climbs

    advanceClockTo(2980);
    fireEvent.click(hitButton());
    expect(screen.getByTestId('hit-tier')).toHaveTextContent('GREAT · 20ms early');
    expect(mockSounds.playHitTier).toHaveBeenLastCalledWith('great', 0);

    advanceClockTo(4045);
    fireEvent.click(hitButton());
    expect(screen.getByTestId('hit-tier')).toHaveTextContent('GOOD · 36ms late');
  });

  test('the multiplier glows when it steps up', () => {
    setReducedMotion(false);
    beginJourney();
    advanceClockTo(1000);
    fireEvent.click(hitButton());
    expect(screen.getByTestId('journey-multiplier').style.animation).toMatch(/journey-glow-step/);
  });

  test('a lost life shakes the clock, flashes red and buzzes once', () => {
    setReducedMotion(false);
    navigator.vibrate = jest.fn();
    beginJourney();
    advanceClockTo(1400);
    fireEvent.click(hitButton());
    expect(clockFx().style.animation).toMatch(/journey-shake/);
    expect(screen.getByTestId('life-lost-flash')).toBeInTheDocument();
    expect(navigator.vibrate).toHaveBeenCalledWith(40);
    delete navigator.vibrate;
  });

  test('with reduced motion: labels and sounds, but no pulse, glow, shake, flash or confetti', () => {
    setReducedMotion(true);
    beginJourney();
    setBoss(boss('sentinel'), 1);
    advanceClockTo(1000);
    fireEvent.click(hitButton());
    expect(journey().bossesDefeated).toBe(1);
    expect(screen.getByTestId('hit-tier')).toHaveTextContent('PERFECT');
    expect(screen.getByTestId('hit-tier').style.animation).toBe('');
    expect(clockFx().style.animation).toBe('');
    expect(screen.getByTestId('journey-multiplier').style.animation).toBe('');
    expect(mockSounds.playHitTier).toHaveBeenCalledWith('perfect', 1);
    expect(mockSounds.playBossDefeat).toHaveBeenCalledTimes(1);
    expect(confetti).not.toHaveBeenCalled();
    expect(journey().perkDraft).toBeNull(); // a mini-boss opens no draft

    advanceClockTo(2400);
    fireEvent.click(hitButton());
    expect(journey().lives).toBe(4);
    expect(mockSounds.playLifeLost).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('life-lost-flash')).not.toBeInTheDocument();
    expect(clockFx().style.animation).toBe('');
  });
});

test('the offer states the risk, and an unbeaten special boss escapes with a banner, a thud and a life', () => {
  const { SPECIAL_BOSSES } = require('../../stores/useJourneyStore');
  beginJourney();
  advanceClockTo(1000);
  fireEvent.click(hitButton());
  act(() => useJourneyStore.setState({ specialBossOffer: { ...SPECIAL_BOSSES.hits, objectiveId: 'hits' } }));
  advance(10);
  expect(screen.getByTestId('special-boss-risk')).toHaveTextContent(/costs 1 life/i);
  fireEvent.click(screen.getByRole('button', { name: /accept/i }));
  setBoss(boss('sentinel'), 50); // a mini-boss card is up when it escapes
  act(() => useJourneyStore.setState({ specialBossMultiplierEndMs: Date.now() + 300 }));
  advanceClockTo(2000);
  fireEvent.click(hitButton());
  advance(300);
  expect(journey().lives).toBe(4);
  expect(screen.getByText(/lich king escaped/i)).toBeInTheDocument();
  expect(screen.getByTestId('boss-card')).toBeInTheDocument();
  expect(mockSounds.playBossEscape).toHaveBeenCalledTimes(1);
  expect(mockSounds.playLifeLost).toHaveBeenCalledTimes(1);
});

test('360px HUD: labels never wrap and the clock is capped by the viewport width', () => {
  beginJourney();
  const endRun = screen.getByRole('button', { name: /end run/i });
  expect(endRun.className).toMatch(/whitespace-nowrap/);
  expect(screen.getByRole('button', { name: /^pause$/i }).className).toMatch(/whitespace-nowrap/);
  expect(screen.getByTestId('journey-tempo').className).toMatch(/whitespace-nowrap/);
  const clock = screen.getByTestId('journey-clock');
  expect(clock.className).toMatch(/whitespace-nowrap/);
  expect(clock.className).toMatch(/min-w-0/);

  // jsdom drops CSS min(), so check the size rule itself: 15vw (14vw with
  // 3-digit minutes) is ~54px at 360px, which fits "00:00:00" in the card.
  const { journeyClockFontSize } = require('./JourneyHud');
  expect(journeyClockFontSize({ multiplier: 5, active: true })).toBe('min(clamp(4rem, 12vw, 10rem), 15vw)');
  expect(journeyClockFontSize({ multiplier: 1, active: true })).toBe('min(clamp(3.5rem, 10vw, 8rem), 15vw)');
  expect(journeyClockFontSize({ multiplier: 3, active: true, minutesDigits: 3 })).toMatch(/, 14vw\)$/);
});

describe('Visual Slice 5: boss arenas and the special-boss strip', () => {
  const arena = () => screen.getByTestId('journey-stage-canvas').getAttribute('data-boss-arena');

  test('the stage shows the active mini-boss arena and dissolves it on defeat', () => {
    beginJourney();
    expect(arena()).toBe('none');
    MINI_BOSSES.forEach((b) => {
      setBoss(b, 50);
      expect(arena()).toBe(b.id);
    });
    act(() => useJourneyStore.setState({ bossDefeatedAnimation: true }));
    expect(arena()).toBe('none');
    act(() => useJourneyStore.setState({ currentBoss: null, bossDefeatedAnimation: false }));
    expect(arena()).toBe('none');
  });

  test('a special boss takes the arena over a mini-boss, and leaves with its window', () => {
    const { SPECIAL_BOSSES } = require('../../stores/useJourneyStore');
    beginJourney();
    setBoss(boss('bucky'), 50);
    Object.values(SPECIAL_BOSSES).forEach((special) => {
      act(() => useJourneyStore.setState({ currentSpecialBoss: special }));
      expect(arena()).toBe(special.id);
    });
    act(() => useJourneyStore.setState({ currentSpecialBoss: null }));
    expect(arena()).toBe('bucky');
  });

  test('special-boss pills share one in-flow strip above the boss slot (no stacked absolute banners)', () => {
    const { SPECIAL_BOSSES } = require('../../stores/useJourneyStore');
    beginJourney();
    // Nothing to show: the row is still reserved (empty), so a special boss
    // arriving or leaving never moves the clock or HIT! below it.
    const emptyStrip = screen.getByTestId('special-boss-strip');
    expect(emptyStrip).toBeEmptyDOMElement();
    expect(emptyStrip).toHaveAttribute('data-empty', 'true');
    expect(emptyStrip.className).toMatch(/\bh-6\b/);
    expect(emptyStrip.previousElementSibling).toBe(screen.getByTestId('journey-hud'));
    expect(emptyStrip.nextElementSibling).toBe(screen.getByTestId('boss-slot'));

    act(() => useJourneyStore.setState({
      currentSpecialBoss: SPECIAL_BOSSES.powerUps,
      specialBonusBoss: SPECIAL_BOSSES.powerUps,
      specialBossMultiplierEndMs: Date.now() + 20000,
      specialBossProgress: 2,
      forceHalfSecond: true,
    }));
    advance(300);
    const strip = screen.getByTestId('special-boss-strip');
    expect(strip.className).not.toMatch(/\babsolute\b/);
    expect(strip.className).toMatch(/\bh-6\b/);
    expect(strip.className).toMatch(/overflow-hidden/);
    expect(strip.className).toMatch(/pointer-events-none/);
    // It sits right before the boss slot.
    expect(strip.nextElementSibling).toBe(screen.getByTestId('boss-slot'));
    const pills = [
      screen.getByTestId('special-multiplier'),
      screen.getByTestId('special-boss-goal'),
    ];
    pills.forEach((p) => {
      expect(strip).toContainElement(p);
      expect(p.className).not.toMatch(/\babsolute\b/);
      expect(p.className).toMatch(/whitespace-nowrap/);
    });
    expect(screen.getByTestId('special-multiplier')).toHaveTextContent(/×3.*\d+s/);
    expect(screen.getByTestId('phantom-target')).toHaveTextContent('TARGET .50');
    expect(screen.getByTestId('special-boss-goal')).toHaveTextContent(`2/${SPECIAL_BOSSES.powerUps.goal}`);
    // The old canvas-doubling overlay is now a faint static rim.
    const fx = screen.getByTestId('special-boss-effects');
    expect(fx).toHaveAttribute('data-effect', 'psychedelic');
    expect(fx).toBeEmptyDOMElement();
    expect(fx.className).toMatch(/pointer-events-none/);
  });

  test('HIT! keeps its layout: run-time HUD extras float out of flow and the clock box is fixed', () => {
    const { SPECIAL_BOSSES } = require('../../stores/useJourneyStore');
    beginJourney();
    const hud = screen.getByTestId('journey-hud');
    const status = screen.getByTestId('journey-hud-status');
    expect(hud).toContainElement(status);
    expect(status.className).toMatch(/\babsolute\b/);
    expect(status.className).toMatch(/pointer-events-none/);
    const strip = screen.getByTestId('special-boss-strip');

    // A running power-up and a perk show up inside the floating container,
    // and the special strip row is the same element before and after.
    act(() => useJourneyStore.setState({
      powerUpEndsAt: { doublePoints: Date.now() + 10000 },
      perks: { steadyHand: 1 },
      currentSpecialBoss: SPECIAL_BOSSES.powerUps,
      specialBonusBoss: SPECIAL_BOSSES.powerUps,
      specialBossMultiplierEndMs: Date.now() + 20000,
    }));
    advance(300);
    expect(status).toContainElement(screen.getByTestId('journey-perks'));
    expect(status).toContainElement(screen.getByTestId('powerup-active-doublePoints'));
    expect(screen.getByTestId('special-boss-strip')).toBe(strip);
    expect(strip).toHaveAttribute('data-empty', 'false');

    // The clock's box is held at the ×3 size by a hidden sizer, whatever
    // the multiplier: only the digits' own font size changes.
    const sizer = screen.getByTestId('journey-clock-sizer');
    expect(screen.getByTestId('journey-clock-box')).toContainElement(sizer);
    expect(sizer).toHaveAttribute('aria-hidden', 'true');
    expect(sizer.className).toMatch(/\binvisible\b/);
    act(() => useJourneyStore.setState({ currentMultiplier: 4 }));
    expect(screen.getByTestId('journey-clock-sizer')).toBe(sizer);

    // The status line under the clock is one fixed-height line.
    const line = screen.getByTestId('journey-status');
    expect(line.className).toMatch(/\bh-5\b/);
    expect(line.className).toMatch(/whitespace-nowrap/);
  });

  test('a beaten boss card says "Defeated" instead of spinning away', () => {
    beginJourney();
    setBoss(boss('golem'), 50);
    act(() => useJourneyStore.setState({ bossDefeatedAnimation: true }));
    const card = screen.getByTestId('boss-card');
    expect(card).toHaveAttribute('data-defeated', 'true');
    expect(card).toHaveTextContent(/stone golem/i);
    expect(card).toHaveTextContent(/defeated/i);
  });
});
