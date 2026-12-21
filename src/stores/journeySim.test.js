import useJourneyStore from './useJourneyStore';
import { PERKS } from '../game/perks';

// Every pick a run can make (Steady Hand stacks): the most drafts possible.
const PERK_PICKS_MAX = PERKS.reduce((n, p) => n + (p.maxStacks || 1), 0);

// A seeded simulation of whole Journey runs, played through the real store:
// tick() every 250 ms (as the game loop does) and journeyPress() for every
// press. Date.now() and Math.random() are replaced for the run, so a seed
// always plays out the same way.
//
// The "steady average player":
// - presses HIT once every second, aiming at :00, with a timing error drawn
//   from a normal distribution (mean 0, SD `sigmaMs`), and taps any boss orb
//   or power-up orb on screen (orbs are clickable anytime);
// - uses a stored power-up as soon as it can (a Shield waits while one is up);
// - accepts every special-boss offer (beating one is the only way to earn
//   a perk draft) and plays it: aims at .50 while the Phantom Lord is up
//   and taps any reaper orb on screen; never pauses, never mashes;
// - takes a random card (its own seeded choice) whenever a perk draft opens.
// With SD 20 ms, a Normal player misses about 1 press in 130 at the start
// of a run: without tempo escalation that is a 10+ minute run decided by
// patience.
const STEADY_PLAYER_SIGMA_MS = 20;
const TICK_MS = 250;
const WALL_START = 1_700_000_000_000;
const MAX_RUN_MS = 30 * 60 * 1000;

// mulberry32: a small, fast, seedable PRNG.
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand) {
  const u = 1 - rand();
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function simulateRun({ seed, difficulty, sigmaMs = STEADY_PLAYER_SIGMA_MS }) {
  const gameRand = prng(seed);
  const playerRand = prng(seed * 7919 + 1);
  const perkRand = prng(seed * 104729 + 3);
  let t = 0;
  const randomSpy = jest.spyOn(Math, 'random').mockImplementation(gameRand);
  const nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => WALL_START + t);
  const store = () => useJourneyStore.getState();

  // Moves time forward to `to`, running the game loop's ticks on the way.
  // Returns true if the run ended.
  let nextTick = TICK_MS;
  const runTo = (to) => {
    while (nextTick <= to) {
      jest.advanceTimersByTime(nextTick - t); // the boss-defeat animation timer
      t = nextTick;
      nextTick += TICK_MS;
      const { ended } = store().tick(t);
      if (ended) return true;
      if (store().specialBossOffer) store().acceptSpecialBoss();
    }
    jest.advanceTimersByTime(to - t);
    t = to;
    return false;
  };

  try {
    store().resetJourney();
    store().setDifficulty(difficulty);
    store().startJourney(0);

    for (let second = 1; t < MAX_RUN_MS; second++) {
      // The Phantom Lord moves the target to .50.
      const target = store().forceHalfSecond ? 500 : 0;
      const pressAt = Math.max(t, Math.round(second * 1000 + target + gaussian(playerRand) * sigmaMs));
      if (runTo(pressAt)) break;
      const s = store();
      // Uses whatever is in the slots at once (a Shield waits while one is up).
      for (let slot = 0; slot < s.powerUpSlots.length; slot++) s.activatePowerUp(slot);
      const r = s.journeyPress(t);
      if (r.outcome === 'miss' && !r.shielded && r.livesRemaining <= 0) break;
      const after = store();
      if (after.bossOrbs[0]) after.journeyPress(t, { type: 'bossOrb', id: after.bossOrbs[0].id });
      if (after.floatingTargets[0]) after.journeyPress(t, { type: 'powerUp', id: after.floatingTargets[0].id });
      store().reaperOrbs.forEach((o) => store().clickReaperOrb(o.id));
      // Drafting takes no game time (the run is frozen while it is open).
      while (store().perkDraft) {
        const { perkDraft } = store();
        store().pickPerk(perkDraft[Math.floor(perkRand() * perkDraft.length)]);
      }
    }

    const perksPicked = Object.values(store().perks).reduce((a, b) => a + b, 0); // endJourney clears them
    store().endJourney(t);
    const s = store();
    return {
      seconds: t / 1000,
      bossesDefeated: s.bossesDefeated,
      tempoLevel: s.tempoLevel,
      finalScore: s.finalScore,
      perksPicked,
    };
  } finally {
    randomSpy.mockRestore();
    nowSpy.mockRestore();
    store().resetJourney();
  }
}

const median = (xs) => {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const SEEDS = Array.from({ length: 41 }, (_, i) => i + 1);

function simulateMany(difficulty, sigmaMs) {
  const runs = SEEDS.map((seed) => simulateRun({ seed, difficulty, sigmaMs }));
  const seconds = runs.map((r) => r.seconds);
  return {
    runs,
    medianSeconds: median(seconds),
    minSeconds: Math.min(...seconds),
    maxSeconds: Math.max(...seconds),
    medianBosses: median(runs.map((r) => r.bossesDefeated)),
    medianTempo: median(runs.map((r) => r.tempoLevel)),
    medianPerks: median(runs.map((r) => r.perksPicked)),
  };
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

// SIM_REPORT=1 prints the numbers quoted in the PR / docs.
const report = (label, r) => {
  if (!process.env.SIM_REPORT) return;
  // eslint-disable-next-line no-console
  console.log(`${label}: median ${r.medianSeconds.toFixed(0)} s (min ${r.minSeconds.toFixed(0)}, max ${r.maxSeconds.toFixed(0)}), `
    + `median bosses ${r.medianBosses}, median tempo ${r.medianTempo}, median perks ${r.medianPerks}`);
};

test('the same seed plays out the same run', () => {
  const a = simulateRun({ seed: 42, difficulty: 'normal' });
  const b = simulateRun({ seed: 42, difficulty: 'normal' });
  expect(a).toEqual(b);
});

test('a steady average player\'s median Normal run ends within 3–6 minutes', () => {
  const r = simulateMany('normal');
  report('normal', r);
  expect(r.medianSeconds).toBeGreaterThanOrEqual(180);
  expect(r.medianSeconds).toBeLessThanOrEqual(360);
  // Every run ends: the tempo, not patience, decides it.
  expect(r.maxSeconds).toBeLessThan(MAX_RUN_MS / 1000);
  // …with the perks it drafted along the way: one per special boss beaten
  // (perks after every boss, M1: median 217 s; drafts only after special
  // bosses: median 183 s). Until M6 a run accepted at most 3 special
  // bosses; objective waves (Wave 2+) now keep offering them, so a steady
  // player drafts more than 3 (M6: median 8 perks, 183 s; over 160 seeds
  // the median run is 188 s).
  expect(r.medianPerks).toBeGreaterThan(3);
  expect(r.medianPerks).toBeLessThanOrEqual(PERK_PICKS_MAX);
});

test('Easy runs end too, a little later than Normal', () => {
  const easy = simulateMany('easy');
  report('easy', easy);
  expect(easy.maxSeconds).toBeLessThan(MAX_RUN_MS / 1000);
  expect(easy.medianSeconds).toBeGreaterThan(simulateMany('normal').medianSeconds);
});

test('report: Insanity', () => {
  report('insanity', simulateMany('insanity'));
});

// An elite player (SD 5 ms) never missed once the 5a tempo table capped on
// Normal. The post-cap ramp (POST_CAP_STEP_CS down to MIN_TOLERANCE_CS)
// must end their runs too: the median within about ten minutes, and no
// run reaches the 30-minute cap.
const ELITE_SIGMA_MS = 5;

test('an elite player\'s Normal run ends too, within about 10 minutes', () => {
  const r = simulateMany('normal', ELITE_SIGMA_MS);
  report('normal, elite SD 5 ms', r);
  // Perks included (drafts only after special bosses: median 406 s, max 639 s).
  expect(r.medianPerks).toBeGreaterThanOrEqual(2);
  expect(r.maxSeconds).toBeLessThan(MAX_RUN_MS / 1000);
  expect(r.medianSeconds).toBeLessThanOrEqual(660);
});

test('an elite player\'s Easy run ends too', () => {
  const r = simulateMany('easy', ELITE_SIGMA_MS);
  report('easy, elite SD 5 ms', r);
  expect(r.maxSeconds).toBeLessThan(MAX_RUN_MS / 1000);
});
