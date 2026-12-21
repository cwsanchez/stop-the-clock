// Milestone 6: Pendulum & Veiled Clock mini-bosses, and objective Wave 2+
// rollover with special boss offers that keep coming past 3 accepted.
import useJourneyStore, {
  MINI_BOSSES, OBJECTIVES, SPECIAL_BOSSES, PENDULUM_HITS, VEILED_CLOCK_HITS, PHANTOM_LORD_HITS,
  OBJECTIVE_BONUS_MAX, OBJECTIVE_WAVE_GROWTH, SPECIAL_BOSS_MIN_PLAYTIME_SECS, BOSS_TIME_SLACK_MS,
  getBossObjectiveDesc, getObjectiveBonus, getObjectiveTarget, getObjectiveWaveStart, getObjectiveWaveProgress,
  computeForceHalfSecond, isPendulumActive, isVeilActive, getBossTimeLimitMs,
} from './useJourneyStore';

let wallNow;

beforeEach(() => {
  jest.useFakeTimers();
  wallNow = 1_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => wallNow);
  useJourneyStore.getState().resetJourney();
  useJourneyStore.getState().setDifficulty('normal');
  useJourneyStore.getState().startJourney(0);
});

afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const store = () => useJourneyStore.getState();
const byId = (id) => MINI_BOSSES.find((b) => b.id === id);

// Spawns exactly `id` through the real spawnBoss (the pool at 60 s holds
// all six; Math.random picks the index).
function spawn(id) {
  const pool = MINI_BOSSES.filter((b) => b.minTime <= 60);
  const index = pool.findIndex((b) => b.id === id);
  jest.spyOn(Math, 'random').mockReturnValueOnce((index + 0.5) / pool.length);
  store().spawnBoss(60000);
  expect(store().currentBoss.id).toBe(id);
}

function acceptPhantom() {
  useJourneyStore.setState({ specialBossOffer: { ...SPECIAL_BOSSES.powerUps, objectiveId: 'powerUps' } });
  store().acceptSpecialBoss();
}

describe('M6 mini-boss roster', () => {
  test('six mini-bosses across four mechanics, each with a readable objective', () => {
    expect(MINI_BOSSES).toHaveLength(6);
    expect(new Set(MINI_BOSSES.map((b) => b.objective))).toEqual(
      new Set(['chainHit', 'orbCollect', 'halfSecondHit', 'blindHit']),
    );
    expect(byId('pendulum')).toMatchObject({ baseRequirement: PENDULUM_HITS, objective: 'halfSecondHit' });
    expect(byId('veiled')).toMatchObject({ baseRequirement: VEILED_CLOCK_HITS, objective: 'blindHit' });
    expect(PENDULUM_HITS).toBe(4);
    expect(VEILED_CLOCK_HITS).toBe(3);
    expect(getBossObjectiveDesc(byId('pendulum'), 4)).toBe('Land 4 hits on .50!');
    expect(getBossObjectiveDesc(byId('veiled'), 3)).toBe('Land 3 hits through the veil!');
    expect(byId('veiled').twist).toMatch(/veil hides the final centiseconds/i);
    expect(byId('pendulum').twist).toMatch(/\.50/);
    // Hit bosses get a second per hit plus the slack.
    expect(getBossTimeLimitMs(byId('pendulum'), 4)).toBe(4000 + BOSS_TIME_SLACK_MS);
  });

  test('spawnBoss gives each its requirement and description', () => {
    spawn('pendulum');
    expect(store().currentBoss).toMatchObject({ requirement: 4, objectiveDesc: 'Land 4 hits on .50!' });
    spawn('veiled');
    expect(store().currentBoss).toMatchObject({ requirement: 3, objectiveDesc: 'Land 3 hits through the veil!' });
  });
});

describe('Pendulum: hits on .50', () => {
  test('arrival moves the target to .50; .50 hits count; defeat brings :00 back', () => {
    expect(store().forceHalfSecond).toBe(false);
    spawn('pendulum');
    expect(isPendulumActive(store())).toBe(true);
    expect(store().forceHalfSecond).toBe(true);

    let r;
    for (let i = 1; i <= PENDULUM_HITS; i++) {
      r = store().journeyPress(i * 1000 + 500);
      expect(r.outcome).toBe('hit');
      if (i < PENDULUM_HITS) expect(store().bossProgress).toBe(i);
    }
    expect(r.bossDefeated).toMatchObject({ id: 'pendulum' });
    // The .50 ends with the defeat, not 2 s later with the animation.
    expect(store().forceHalfSecond).toBe(false);
    expect(store().journeyPress(6000).outcome).toBe('hit');
    jest.advanceTimersByTime(2000);
    expect(store().currentBoss).toBeNull();
    expect(store().forceHalfSecond).toBe(false);
  });

  test('a :00 press during Pendulum is not a Pendulum hit (and not a miss); the .50 window stays open', () => {
    spawn('pendulum');
    const r = store().journeyPress(2000);
    expect(r).toMatchObject({ outcome: 'ignored', offTarget: true, bossDefeated: null });
    expect(store()).toMatchObject({ bossProgress: 0, totalHits: 0, lives: 5 });
    // The same second's .50 can still be hit.
    expect(store().journeyPress(2500).outcome).toBe('hit');
    expect(store().bossProgress).toBe(1);
  });

  test('a press far from both :00 and .50 is still a miss', () => {
    spawn('pendulum');
    const r = store().journeyPress(2250);
    expect(r.outcome).toBe('miss');
    expect(store().lives).toBe(4);
  });

  test('checkBossProgress never credits a hit judged on :00', () => {
    spawn('pendulum');
    useJourneyStore.setState({ hitsWithoutMiss: 3 });
    expect(store().checkBossProgress({ targetCs: 0 })).toBeNull();
    expect(store().bossProgress).toBe(0);
  });

  test('an escape resets the target to :00', () => {
    spawn('pendulum');
    wallNow = store().bossDeadline;
    const { events } = store().tick(1000);
    expect(events.map((e) => e.type)).toContain('bossEscaped');
    expect(store().forceHalfSecond).toBe(false);
  });

  test('a new run starts back on :00', () => {
    spawn('pendulum');
    store().startJourney(0);
    expect(store().forceHalfSecond).toBe(false);
    store().resetJourney();
    expect(store().forceHalfSecond).toBe(false);
  });
});

describe('Pendulum with the Phantom Lord (both on .50)', () => {
  test('one .50 hit advances each boss once (no double counting)', () => {
    acceptPhantom();
    spawn('pendulum');
    expect(store().forceHalfSecond).toBe(true);
    store().journeyPress(1500);
    expect(store().bossProgress).toBe(1);
    expect(store().specialBossProgress).toBe(1);
    expect(store().totalHits).toBe(1);
    // A second press in the same .50 window is ignored for both.
    store().journeyPress(1520);
    expect(store().bossProgress).toBe(1);
    expect(store().specialBossProgress).toBe(1);
  });

  test('with the Phantom Lord up, its stricter rule applies: :00 is a miss', () => {
    acceptPhantom();
    spawn('pendulum');
    expect(store().journeyPress(2000).outcome).toBe('miss');
  });

  test('beating Pendulum first keeps .50 for the Phantom Lord; beating it then returns :00', () => {
    acceptPhantom();
    spawn('pendulum');
    for (let i = 1; i <= PENDULUM_HITS; i++) store().journeyPress(i * 1000 + 500);
    expect(store().bossesDefeated).toBe(1);
    expect(store().forceHalfSecond).toBe(true);
    jest.advanceTimersByTime(2000);
    expect(store().forceHalfSecond).toBe(true);
    let r;
    for (let i = PENDULUM_HITS + 1; i <= PHANTOM_LORD_HITS; i++) r = store().journeyPress(i * 1000 + 500);
    expect(r.specialBossDefeated).toMatchObject({ id: 'phantomLord' });
    expect(store().forceHalfSecond).toBe(false);
  });

  test('beating the Phantom Lord first keeps .50 for Pendulum', () => {
    acceptPhantom();
    useJourneyStore.setState({ specialBossProgress: PHANTOM_LORD_HITS - 1 });
    spawn('pendulum');
    const r = store().journeyPress(1500);
    expect(r.specialBossDefeated).toMatchObject({ id: 'phantomLord' });
    expect(store().currentSpecialBoss).toBeNull();
    expect(store().forceHalfSecond).toBe(true);
    expect(store().bossProgress).toBe(1);
    // Pendulum alone again: :00 is the forgiving "not counted" press.
    expect(store().journeyPress(3000).outcome).toBe('ignored');
  });

  test('a Phantom Lord escape during Pendulum keeps .50', () => {
    acceptPhantom();
    spawn('pendulum');
    useJourneyStore.setState({ bossDeadline: wallNow + 120000 });
    wallNow = store().specialBossMultiplierEndMs;
    store().tick(1000);
    expect(store().currentSpecialBoss).toBeNull();
    expect(store().forceHalfSecond).toBe(true);
  });

  test('computeForceHalfSecond: Phantom Lord or a Pendulum still fighting', () => {
    const pendulum = { ...byId('pendulum'), requirement: 4 };
    expect(computeForceHalfSecond({})).toBe(false);
    expect(computeForceHalfSecond({ currentSpecialBoss: { id: 'phantomLord' } })).toBe(true);
    expect(computeForceHalfSecond({ currentSpecialBoss: { id: 'lichKing' } })).toBe(false);
    expect(computeForceHalfSecond({ currentBoss: pendulum })).toBe(true);
    expect(computeForceHalfSecond({ currentBoss: pendulum, bossDefeatedAnimation: true })).toBe(false);
  });
});

describe('Veiled Clock: hits through the veil', () => {
  test('veil is up while it fights; hits (not necessarily in a row) beat it; judged on :00', () => {
    spawn('veiled');
    expect(isVeilActive(store())).toBe(true);
    expect(store().forceHalfSecond).toBe(false);
    expect(store().journeyPress(1000).outcome).toBe('hit');
    expect(store().bossProgress).toBe(1);
    // A miss costs a life but keeps the hits landed so far.
    expect(store().journeyPress(2300).outcome).toBe('miss');
    expect(store().bossProgress).toBe(1);
    store().journeyPress(3000);
    const r = store().journeyPress(4000);
    expect(r.bossDefeated).toMatchObject({ id: 'veiled' });
    expect(isVeilActive(store())).toBe(false);
  });
});

describe('objective waves', () => {
  test('targets grow +50% of Wave 1 per wave, cumulative starts', () => {
    expect(OBJECTIVE_WAVE_GROWTH).toBe(0.5);
    const [powerUps, hits, bosses] = OBJECTIVES;
    expect([1, 2, 3, 4].map((w) => getObjectiveTarget(powerUps, w))).toEqual([4, 6, 8, 10]);
    expect([1, 2, 3, 4].map((w) => getObjectiveTarget(hits, w))).toEqual([40, 60, 80, 100]);
    expect([1, 2, 3, 4].map((w) => getObjectiveTarget(bosses, w))).toEqual([3, 5, 6, 8]);
    expect([1, 2, 3].map((w) => getObjectiveWaveStart(hits, w))).toEqual([0, 40, 100]);
    expect(getObjectiveWaveProgress(hits, 55, 2)).toEqual({ current: 15, target: 60, complete: false });
    expect(getObjectiveWaveProgress(hits, 30, 2)).toEqual({ current: 0, target: 60, complete: false });
    expect(getObjectiveWaveProgress(hits, 500, 2)).toEqual({ current: 60, target: 60, complete: true });
    expect(getObjectiveTarget(hits, 0)).toBe(40); // bad wave numbers fall back to Wave 1
  });

  function complete({ powerUps, hits, bosses }) {
    useJourneyStore.setState({ powerUpsCollected: powerUps, totalHits: hits, bossesDefeated: bosses });
    OBJECTIVES.forEach((o) => store().checkObjectiveCompletion(o.id));
  }

  test('all three done rolls into Wave 2, queueing each special boss once per completion', () => {
    complete({ powerUps: 4, hits: 40, bosses: 2 });
    expect(store().objectiveWave).toBe(1);
    expect(store().completedObjectives).toEqual({ powerUps: true, hits: true });
    expect(store().pendingSpecialBosses).toEqual(['powerUps', 'hits']);

    complete({ powerUps: 4, hits: 40, bosses: 3 });
    expect(store().objectiveWave).toBe(2);
    expect(store().completedObjectives).toEqual({});
    expect(store().pendingSpecialBosses).toEqual(['powerUps', 'hits', 'bosses']);

    // Wave 2 counts from where Wave 1's targets ended: 6 more power-ups.
    complete({ powerUps: 9, hits: 99, bosses: 8 });
    expect(store().completedObjectives).toEqual({ bosses: true });
    useJourneyStore.setState({ pendingSpecialBosses: [] });
    complete({ powerUps: 10, hits: 100, bosses: 8 });
    expect(store().objectiveWave).toBe(3);
    expect(store().pendingSpecialBosses).toEqual(['powerUps', 'hits']);
  });

  test('work past a target carries over: a new wave can complete objectives at once', () => {
    complete({ powerUps: 10, hits: 100, bosses: 8 });
    // Waves 1 and 2 are both done by these totals.
    expect(store().objectiveWave).toBe(3);
  });

  test('an offer already waiting is not queued twice', () => {
    useJourneyStore.setState({ pendingSpecialBosses: ['hits'], totalHits: 40 });
    store().checkObjectiveCompletion('hits');
    expect(store().pendingSpecialBosses).toEqual(['hits']);
  });

  test('offers keep coming after 3 accepted special bosses (no cap)', () => {
    useJourneyStore.setState({ specialBossesAccepted: 5, pendingSpecialBosses: ['hits'] });
    store().tryOfferSpecialBoss(SPECIAL_BOSS_MIN_PLAYTIME_SECS + 60);
    expect(store().specialBossOffer).toMatchObject({ id: 'lichKing', objectiveId: 'hits' });
    store().acceptSpecialBoss();
    expect(store().specialBossesAccepted).toBe(6);
  });

  test('the other gates still apply: playtime, one at a time, draft first', () => {
    useJourneyStore.setState({ pendingSpecialBosses: ['hits'] });
    store().tryOfferSpecialBoss(SPECIAL_BOSS_MIN_PLAYTIME_SECS);
    expect(store().specialBossOffer).toBeNull();
    useJourneyStore.setState({ perkDraft: ['extraTime'] });
    store().tryOfferSpecialBoss(SPECIAL_BOSS_MIN_PLAYTIME_SECS + 60);
    expect(store().specialBossOffer).toBeNull();
  });

  test('a long played-through run reaches Wave 3 and earns more than 3 offers', () => {
    let offers = 0;
    for (let i = 1; i <= 120; i++) {
      useJourneyStore.setState({ totalHits: i, powerUpsCollected: Math.floor(i / 8), bossesDefeated: Math.floor(i / 12) });
      OBJECTIVES.forEach((o) => store().checkObjectiveCompletion(o.id));
      while (store().pendingSpecialBosses.length) {
        store().tryOfferSpecialBoss(SPECIAL_BOSS_MIN_PLAYTIME_SECS + i);
        if (!store().specialBossOffer) break;
        offers += 1;
        store().declineSpecialBoss();
      }
    }
    expect(store().objectiveWave).toBe(3);
    expect(offers).toBeGreaterThan(3);
  });

  test('the objective bonus stays capped however many waves were cleared', () => {
    expect(getObjectiveBonus({ powerUps: 400, hits: 4000, bosses: 300 })).toBe(OBJECTIVE_BONUS_MAX);
  });

  test('a new run and reset go back to Wave 1', () => {
    complete({ powerUps: 4, hits: 40, bosses: 3 });
    expect(store().objectiveWave).toBe(2);
    store().startJourney(0);
    expect(store()).toMatchObject({ objectiveWave: 1, completedObjectives: {}, pendingSpecialBosses: [] });
    complete({ powerUps: 4, hits: 40, bosses: 3 });
    store().resetJourney();
    expect(store().objectiveWave).toBe(1);
  });
});
