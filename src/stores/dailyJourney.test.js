// The Daily Challenge's seeded Journey: in a daily run every random draw
// comes from the seeded streams; in a normal run, Math.random as before.
import useJourneyStore, { POWERUP_SPAWN_MIN_MS } from './useJourneyStore';
import { getDailyRun } from '../game/daily';

let wallNow;

beforeEach(() => {
  jest.useFakeTimers();
  wallNow = 1_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => wallNow);
  useJourneyStore.getState().resetJourney();
  useJourneyStore.getState().setDifficulty('easy');
});

afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
  useJourneyStore.getState().resetJourney();
});

const store = () => useJourneyStore.getState();

// Every kind of random draw Journey makes, in a fixed order. Returns what
// was drawn.
function drawEverything() {
  const out = { nextPowerUpIn: store().nextPowerUpAt - wallNow };
  store().spawnBoss(120000); // 120 s in: Sentinel, Bucky, Golem available
  out.boss = store().currentBoss.id;
  store().spawnFloatingTarget();
  const t = store().floatingTargets[0];
  out.powerUp = [t.powerUp.id, t.side, t.y];
  useJourneyStore.setState({ currentBoss: { ...store().currentBoss, objective: 'orbCollect', orbLifespan: 3000 } });
  store().spawnBossOrb();
  out.orb = [store().bossOrbs[0].x, store().bossOrbs[0].y];
  useJourneyStore.setState({ currentSpecialBoss: { id: 'soulReaper', goal: 6 } });
  store().spawnReaperOrbs();
  out.reaper = store().reaperOrbs.map((o) => [o.x, o.y]);
  useJourneyStore.setState({ perkDraft: null });
  store().openPerkDraft();
  out.perks = store().perkDraft;
  return out;
}

test('a daily run never calls Math.random', () => {
  const random = jest.spyOn(Math, 'random');
  store().startJourney(0, { daily: getDailyRun('2026-12-16') });
  drawEverything();
  expect(random).not.toHaveBeenCalled();
});

test('a normal run still uses Math.random for every draw', () => {
  const random = jest.spyOn(Math, 'random').mockReturnValue(0);
  store().startJourney(0);
  const drawn = drawEverything();
  // power-up delay 1, boss 1, power-up 3, boss orb 2, reaper count 1 +
  // 2 × 2 positions, perk draft 3
  expect(random).toHaveBeenCalledTimes(1 + 1 + 3 + 2 + 1 + 4 + 3);
  expect(drawn.nextPowerUpIn).toBe(POWERUP_SPAWN_MIN_MS);
  expect(store().daily).toBeNull();
  expect(store().difficulty).toBe('easy'); // the player's own choice
});

test('the same date gives the same boss, power-ups, orbs and perk draft', () => {
  store().startJourney(0, { daily: getDailyRun('2026-12-16') });
  const first = drawEverything();
  store().resetJourney();
  store().startJourney(0, { daily: getDailyRun('2026-12-16') });
  expect(drawEverything()).toEqual(first);
});

test('a different date gives a different run', () => {
  const runs = ['2026-12-16', '2026-12-17', '2026-12-18'].map((d) => {
    store().resetJourney();
    store().startJourney(0, { daily: getDailyRun(d) });
    return drawEverything();
  });
  expect(new Set(runs.map((r) => JSON.stringify(r))).size).toBe(3);
});

test('the daily plays on Normal whatever difficulty was picked, and remembers its date', () => {
  store().startJourney(0, { daily: getDailyRun('2026-12-16') });
  expect(store().difficulty).toBe('normal');
  expect(store().daily).toMatchObject({ date: '2026-12-16', mode: 'journey' });
});

test('after a daily run, reset (and a normal start) go back to Math.random', () => {
  store().startJourney(0, { daily: getDailyRun('2026-12-16') });
  store().resetJourney();
  expect(store().daily).toBeNull();
  const random = jest.spyOn(Math, 'random');
  store().startJourney(0);
  store().spawnFloatingTarget();
  expect(random).toHaveBeenCalled();
});

test('a normal start straight after a daily (no reset) is not seeded', () => {
  store().startJourney(0, { daily: getDailyRun('2026-12-16') });
  const random = jest.spyOn(Math, 'random');
  store().startJourney(0);
  expect(random).toHaveBeenCalledTimes(1); // the first power-up delay
  expect(store().daily).toBeNull();
});

test('an Easy daily (M6) plays on Easy with exactly the same seeded draws as Normal', () => {
  store().setDifficulty('insanity');
  store().startJourney(0, { daily: getDailyRun('2026-12-16') });
  const normal = drawEverything();
  store().resetJourney();
  store().startJourney(0, { daily: getDailyRun('2026-12-16', 'easy') });
  expect(store().difficulty).toBe('easy');
  expect(store().daily.mutators.difficulty).toBe('easy');
  expect(drawEverything()).toEqual(normal);
  // The player's own saved pick is untouched by either daily.
  store().resetJourney();
  expect(store().difficulty).toBe('insanity');
});
