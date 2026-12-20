import useJourneyStore, {
  MINI_BOSSES, SPECIAL_BOSSES, POWERUPS, BOSS_DEFEAT_POINTS, POWERUP_SPAWN_MIN_MS, POWERUP_SPAWN_JITTER_MS,
  getObjectiveBonus, PHANTOM_LORD_HITS, SOUL_REAPER_ORBS, LICH_KING_STREAK, OBJECTIVES,
  FIRST_BOSS_DELAY_MS, BOSS_SPAWN_DELAY_MS, BOSS_RAMP_START_SECS, BOSS_RAMP_STEP_SECS,
  SPECIAL_BOSS_MIN_PLAYTIME_SECS, SPECIAL_BOSS_COOLDOWN_SECS,
  BOSS_TIME_SLACK_MS, getBossTimeLimitMs, isEffectOn, POWERUP_SLOTS, SPECIAL_BOSS_DURATION_MS,
} from './useJourneyStore';
import useGameStore from './useGameStore';
import { TEMPO_TOLERANCE_CS, getMaxTempoLevel } from '../game/judge';

// Wall-clock time used by power-ups, bosses and special bosses.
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
const sentinel = MINI_BOSSES.find((b) => b.id === 'sentinel');

// A Shield in use for the next `ms`.
function shieldUp(ms = 15000) {
  useJourneyStore.setState({ powerUpEndsAt: { doublePoints: 0, shield: wallNow + ms } });
}

function giveChainBoss(requirement) {
  useJourneyStore.setState({
    currentBoss: { ...sentinel, requirement, objectiveDesc: '' },
    bossProgress: 0,
    hitsWithoutMiss: 0,
  });
}

// One perfect press per second, at seconds from..to.
function hitEverySecond(from, to) {
  const results = [];
  for (let s = from; s <= to; s++) results.push(store().journeyPress(s * 1000));
  return results;
}

describe('journeyPress: one hit per clock second', () => {
  test('mashing inside one :00 window gives one hit and one step of boss progress', () => {
    giveChainBoss(3);
    const presses = [4960, 4980, 5000, 5020, 5040].map((ms) => store().journeyPress(ms));
    expect(presses.map((r) => r.outcome)).toEqual(['hit', 'ignored', 'ignored', 'ignored', 'ignored']);
    expect(store().totalHits).toBe(1);
    expect(store().bossProgress).toBe(1);
    expect(store().journeyScore).toBe(1);
  });

  test('an ignored press does not cost a life', () => {
    store().journeyPress(5000);
    const r = store().journeyPress(5300); // would be a miss, but same window
    expect(r.outcome).toBe('ignored');
    expect(store().lives).toBe(5);
  });

  test('a double-tapped miss costs one life, not two', () => {
    expect(store().journeyPress(4300).outcome).toBe('miss');
    expect(store().journeyPress(4400).outcome).toBe('ignored'); // same window
    expect(store().lives).toBe(4);
    expect(store().journeyPress(4600).outcome).toBe('miss'); // next window
    expect(store().lives).toBe(3);
  });
});

describe('multiplier decay is decided at hit time', () => {
  test('an early-then-late pair keeps the multiplier, whatever the poll does', () => {
    store().journeyPress(1000); // perfect → 1.5
    store().journeyPress(1970); // near (.97)
    const r = store().journeyPress(3040); // near (.04), 1070 ms later
    expect(r.decayed).toBe(false);
    expect(store().currentMultiplier).toBe(1.5);
  });

  test('skipping a second resets it on the next hit', () => {
    store().journeyPress(1000);
    store().journeyPress(2000); // 2.0
    const r = store().journeyPress(4000);
    expect(r).toMatchObject({ decayed: true, points: 1 });
    expect(store().currentMultiplier).toBe(1.5);
  });
});

describe('mini-boss defeat', () => {
  test('boss points are counted once in the final score', () => {
    giveChainBoss(3);
    hitEverySecond(1, 3);
    expect(store().bossesDefeated).toBe(1);
    // 3 hits at 1 + 1.5 + 2 = 4.5 points, plus +50 for the boss.
    expect(store().journeyScore).toBe(54.5);

    store().endJourney(3000);
    const { efficiency } = store();
    expect(efficiency).toBe(1);
    // Objective bonus: hits 3/40, bosses 1/3, power-ups 0/4.
    const objectiveBonus = ((3 / 40) + (1 / 3)) / 3 * 150;
    expect(store().finalScore).toBeCloseTo((54.5 + objectiveBonus) * 1.5, 2);
  });

  test('the end-of-run breakdown is the score: its steps add up to finalScore', () => {
    giveChainBoss(3);
    hitEverySecond(1, 3);
    useJourneyStore.setState({ powerUpsCollected: 2 });
    store().journeyPress(5300); // a miss, so efficiency is not 1
    hitEverySecond(6, 9);
    store().endJourney(9500);

    const b = store().scoreBreakdown;
    expect(b.bossBonus).toBe(BOSS_DEFEAT_POINTS);
    expect(b.rawScore + b.bossBonus).toBeCloseTo(store().journeyScore, 10);
    expect(b.objectiveBonus).toBeCloseTo(getObjectiveBonus({ powerUps: 2, hits: 7, bosses: 1 }), 10);
    expect(b.subtotal).toBeCloseTo(b.rawScore + b.bossBonus + b.objectiveBonus, 10);
    expect(b.efficiency).toBeCloseTo(7 / 9.5, 10);
    expect(b.afterEfficiency).toBeCloseTo(b.subtotal * b.efficiency, 10);
    expect(b.difficultyMultiplier).toBe(1.5);
    expect(b.final).toBeCloseTo(b.afterEfficiency * b.difficultyMultiplier, 2);
    expect(store().finalScore).toBe(b.final);
  });

  test('the defeating hit reports the defeat synchronously', () => {
    giveChainBoss(2);
    const [first, second] = hitEverySecond(1, 2);
    expect(first.bossDefeated).toBeNull();
    expect(second.bossDefeated).toMatchObject({ id: 'sentinel' });
    expect(store().bossDefeatedAnimation).toBe(true);
  });

  test('hits during the defeat animation cannot defeat the same boss again', () => {
    giveChainBoss(2);
    hitEverySecond(1, 2);
    const later = hitEverySecond(3, 4); // still inside the 2 s animation
    expect(later.every((r) => r.bossDefeated === null)).toBe(true);
    expect(store().bossesDefeated).toBe(1);

    jest.advanceTimersByTime(2000);
    expect(store().currentBoss).toBeNull();
  });

  test('the orb click that completes an orb boss reports the defeat', () => {
    giveOrbBoss(1, [7]);
    const r = store().journeyPress(1000, { type: 'bossOrb', id: 7 });
    expect(r).toMatchObject({ outcome: 'hit', took: true, bossDefeated: { id: 'bucky' } });
    expect(store().bossesDefeated).toBe(1);
  });
});

const bucky = MINI_BOSSES.find((b) => b.id === 'bucky');
const dragon = MINI_BOSSES.find((b) => b.id === 'dragon');
function giveOrbBoss(requirement, orbIds, bossDef = bucky) {
  useJourneyStore.setState({
    currentBoss: { ...bossDef, requirement, objectiveDesc: '' },
    bossProgress: 0,
    bossOrbs: orbIds.map((id) => ({ id, x: 0, y: 0, spawnTime: wallNow, expiresAt: wallNow + 3000 })),
  });
}

describe('orb bosses are clickable anytime (and on :00 also count as a hit)', () => {
  test('an orb clicked off the window advances Bucky with no life lost and leaves HIT bookkeeping intact', () => {
    store().journeyPress(1000); // perfect hit: multiplier 1.5, score 1, streak 1
    giveOrbBoss(4, [1]);
    const r = store().journeyPress(1600, { type: 'bossOrb', id: 1 });
    expect(r).toMatchObject({ outcome: 'ignored', took: true, bossDefeated: null });
    expect(store()).toMatchObject({
      lives: 5,
      bossProgress: 1,
      totalHits: 1,
      journeyScore: 1,
      currentMultiplier: 1.5,
      perfectStreak: 1,
      hitsWithoutMiss: 1,
      lastJudgedWindow: 2,
      lastJudgedHit: true,
    });
    expect(store().bossOrbs).toHaveLength(0);
    // Next real HIT on :00 (same window 4 as 1600) is still judged normally.
    expect(store().journeyPress(2000).outcome).toBe('hit');
    expect(store().totalHits).toBe(2);
    // Plain HIT off :00 is still a miss.
    expect(store().journeyPress(3400).outcome).toBe('miss');
    expect(store().lives).toBe(4);
  });

  test('an off-window orb click can defeat Bucky and Chrono Dragon (no perk draft for a mini-boss)', () => {
    giveOrbBoss(1, [7], dragon);
    const r = store().journeyPress(1400, { type: 'bossOrb', id: 7 });
    expect(r).toMatchObject({ outcome: 'ignored', took: true, bossDefeated: { id: 'dragon' } });
    expect(store().bossesDefeated).toBe(1);
    expect(store().lives).toBe(5);
    expect(store().totalHits).toBe(0);
    expect(store().perkDraft).toBeNull();
  });

  test('an off-window click on a missing boss orb does nothing', () => {
    giveOrbBoss(4, [1]);
    const r = store().journeyPress(1400, { type: 'bossOrb', id: 999 });
    expect(r).toMatchObject({ outcome: 'ignored', took: false, bossDefeated: null });
    expect(store()).toMatchObject({ lives: 5, bossProgress: 0, lastJudgedWindow: null });
    expect(store().bossOrbs).toHaveLength(1);
  });

  test('an orb clicked on :00 is that second\'s hit and counts for the boss', () => {
    giveOrbBoss(4, [1]);
    const r = store().journeyPress(2020, { type: 'bossOrb', id: 1 });
    expect(r).toMatchObject({ outcome: 'hit', took: true });
    expect(store().totalHits).toBe(1);
    expect(store().bossProgress).toBe(1);
  });

  test('after HIT, an orb clicked in the same window counts without a second hit', () => {
    giveOrbBoss(4, [1, 2]);
    store().journeyPress(3000);
    const r = store().journeyPress(3030, { type: 'bossOrb', id: 1 });
    expect(r).toMatchObject({ outcome: 'ignored', took: true });
    expect(store().totalHits).toBe(1);
    expect(store().bossProgress).toBe(1);
    // Later in that window and outside the hit window: still takes the orb, no miss, no second hit.
    expect(store().journeyPress(3300, { type: 'bossOrb', id: 2 })).toMatchObject({ outcome: 'ignored', took: true });
    expect(store().totalHits).toBe(1);
    expect(store().bossProgress).toBe(2);
    expect(store().lives).toBe(5);
  });

  test('after a HIT miss, an orb in the same window can still be taken with no extra life lost', () => {
    giveOrbBoss(4, [1]);
    store().journeyPress(3300);
    expect(store().lives).toBe(4);
    expect(store().journeyPress(3400, { type: 'bossOrb', id: 1 })).toMatchObject({ outcome: 'ignored', took: true });
    expect(store().bossProgress).toBe(1);
    expect(store().lives).toBe(4);
  });

  test('Second Chance perk is not spent by an off-window orb click', () => {
    useJourneyStore.setState({ perks: { secondChance: 1 } });
    giveOrbBoss(4, [1]);
    expect(store().journeyPress(1400, { type: 'bossOrb', id: 1 })).toMatchObject({ outcome: 'ignored', took: true });
    expect(store().secondChanceUsed).toBe(false);
    // A real HIT miss still gets Second Chance.
    expect(store().journeyPress(2400)).toMatchObject({ outcome: 'miss', shielded: true });
    expect(store().secondChanceUsed).toBe(true);
  });
});

describe('boss time limits', () => {
  function spawnSentinel() {
    jest.spyOn(Math, 'random').mockReturnValue(0); // first available boss
    store().spawnBoss(20000);
    Math.random.mockRestore();
    expect(store().currentBoss.id).toBe('sentinel');
    // Just hit, so the inactivity rule stays out of these tests.
    useJourneyStore.setState({ lastHitElapsedMs: 20000, lastInactivityPenaltyMs: 20000 });
  }

  test('every boss gets a limit from its work plus the slack', () => {
    for (const boss of MINI_BOSSES) {
      const per = boss.objective === 'orbCollect' ? boss.orbSpawnInterval : 1000;
      expect(getBossTimeLimitMs(boss, 5)).toBe(5 * per + BOSS_TIME_SLACK_MS);
    }
    spawnSentinel();
    expect(store().bossDeadline - wallNow).toBe(store().currentBoss.timeLimitMs);
  });

  test('a boss that runs out of time escapes and costs a life', () => {
    spawnSentinel();
    wallNow = store().bossDeadline - 1;
    expect(store().tick(20000).events).toEqual([]);
    wallNow += 1;
    const { events, ended } = store().tick(20250);
    expect(events.map((e) => e.type)).toEqual(['bossEscaped', 'lifeLost']);
    expect(ended).toBe(false);
    expect(store().lives).toBe(4);
    expect(store().currentBoss).toBeNull();
    expect(store().tempoLevel).toBe(0); // only a defeat raises the tempo
    expect(store().bossSpawnTime - wallNow).toBe(BOSS_SPAWN_DELAY_MS);
  });

  test('the shield blocks the escape penalty', () => {
    spawnSentinel();
    shieldUp(60000);
    wallNow = store().bossDeadline;
    expect(store().tick(20000).events.map((e) => e.type)).toEqual(['bossEscaped', 'shieldBroken']);
    expect(store().lives).toBe(5);
    expect(isEffectOn(store(), 'shield')).toBe(false);
  });

  test('an escape on the last life ends the run', () => {
    spawnSentinel();
    useJourneyStore.setState({ lives: 1 });
    wallNow = store().bossDeadline;
    expect(store().tick(20000).ended).toBe(true);
  });

  test('a defeated boss cannot escape', () => {
    spawnSentinel();
    useJourneyStore.setState({ hitsWithoutMiss: 0 });
    hitEverySecond(21, 21 + store().currentBoss.requirement - 1);
    expect(store().bossesDefeated).toBe(1);
    wallNow += 60000;
    expect(store().tick(30000).events.map((e) => e.type)).not.toContain('bossEscaped');
  });

  test('pausing moves the deadline on by the time paused', () => {
    spawnSentinel();
    const left = store().bossDeadline - wallNow;
    store().holdWallClock();
    wallNow += 30000;
    store().releaseWallClock();
    expect(store().bossDeadline - wallNow).toBe(left);
  });
});

describe('power-ups are collected anytime (and on :00 also count as a hit)', () => {
  const shieldOrb = (id) => ({
    id, powerUp: POWERUPS.find((p) => p.id === 'shield'), side: 'left', y: 30,
    spawnTime: wallNow, expiresAt: wallNow + 6000,
  });

  test('a tap on :00 collects the orb and is the hit for that second', () => {
    useJourneyStore.setState({ floatingTargets: [shieldOrb(1)] });
    const r = store().journeyPress(1000, { type: 'powerUp', id: 1 });
    expect(r).toMatchObject({ outcome: 'hit', took: true, powerUp: { id: 'shield' } });
    expect(store().totalHits).toBe(1);
    expect(store().powerUpsCollected).toBe(1);
    expect(store().powerUpSlots).toEqual(['shield', null]);
    expect(isEffectOn(store(), 'shield')).toBe(false); // stored, not used
    expect(store().floatingTargets).toHaveLength(0);
  });

  test('a tap off :00 collects the orb with no life lost and leaves HIT bookkeeping intact', () => {
    store().journeyPress(1000); // perfect hit: multiplier 1.5, score 1, streak 1
    useJourneyStore.setState({ floatingTargets: [shieldOrb(1)] });
    const r = store().journeyPress(1600, { type: 'powerUp', id: 1 });
    expect(r).toMatchObject({ outcome: 'ignored', took: true, powerUp: { id: 'shield' } });
    expect(store()).toMatchObject({
      lives: 5,
      totalHits: 1,
      journeyScore: 1,
      currentMultiplier: 1.5,
      perfectStreak: 1,
      hitsWithoutMiss: 1,
      powerUpsCollected: 1,
      powerUpSlots: ['shield', null],
      lastJudgedWindow: 2,
      lastJudgedHit: true,
    });
    expect(store().floatingTargets).toHaveLength(0);
    // Next real HIT on :00 (same window 4 as 1600) is still judged normally.
    expect(store().journeyPress(2000).outcome).toBe('hit');
    expect(store().totalHits).toBe(2);
    // And a plain HIT off :00 after an off-window orb click is still a miss.
    useJourneyStore.setState({ floatingTargets: [shieldOrb(2)] });
    expect(store().journeyPress(2600, { type: 'powerUp', id: 2 })).toMatchObject({ outcome: 'ignored', took: true });
    expect(store().journeyPress(2700).outcome).toBe('miss');
    expect(store().lives).toBe(4);
  });

  test('a tap off :00 on a nonexistent power-up orb does nothing', () => {
    useJourneyStore.setState({ floatingTargets: [] });
    const r = store().journeyPress(1400, { type: 'powerUp', id: 99 });
    expect(r).toMatchObject({ outcome: 'ignored', took: false, powerUp: null });
    expect(store()).toMatchObject({ lives: 5, totalHits: 0, powerUpsCollected: 0, lastJudgedWindow: null });
  });

  test('HIT then the orb in the same window: one hit, orb collected', () => {
    useJourneyStore.setState({ floatingTargets: [shieldOrb(1)] });
    store().journeyPress(2000);
    expect(store().journeyPress(2040, { type: 'powerUp', id: 1 }).took).toBe(true);
    expect(store().totalHits).toBe(1);
    expect(store().powerUpsCollected).toBe(1);
  });

  test('collecting the target number of power-ups (even off :00) unlocks Phantom Lord', () => {
    const target = OBJECTIVES.find((o) => o.id === 'powerUps').target;
    for (let i = 1; i <= target; i++) {
      useJourneyStore.setState({ floatingTargets: [shieldOrb(i)], powerUpSlots: [null, null] });
      store().journeyPress(i * 1000 + 400, { type: 'powerUp', id: i });
    }
    expect(store().lives).toBe(5);
    expect(store().completedObjectives.powerUps).toBe(true);
    expect(store().pendingSpecialBosses).toContain('powerUps');
  });
});

describe('power-up inventory', () => {
  const orb = (id, type = 'shield') => ({
    id, powerUp: POWERUPS.find((p) => p.id === type), side: 'left', y: 30,
    spawnTime: wallNow, expiresAt: wallNow + 6000,
  });

  test(`with all ${POWERUP_SLOTS} slots full an orb is not collected, and a press on :00 is not judged`, () => {
    useJourneyStore.setState({ powerUpSlots: ['shield', 'doublePoints'], floatingTargets: [orb(1)] });
    const r = store().journeyPress(1000, { type: 'powerUp', id: 1 });
    expect(r).toMatchObject({ outcome: 'ignored', took: false, powerUp: null });
    expect(store()).toMatchObject({ totalHits: 0, lives: 5, lastJudgedWindow: null });
    expect(store().powerUpsCollected).toBe(0);
    expect(store().floatingTargets).toHaveLength(1);
  });

  test(`with all ${POWERUP_SLOTS} slots full, an off-:00 tap leaves the orb and costs no life`, () => {
    useJourneyStore.setState({ powerUpSlots: ['shield', 'doublePoints'], floatingTargets: [orb(1)] });
    const r = store().journeyPress(1400, { type: 'powerUp', id: 1 });
    expect(r).toMatchObject({ outcome: 'ignored', took: false, powerUp: null });
    expect(store()).toMatchObject({ lives: 5, totalHits: 0, powerUpsCollected: 0, lastJudgedWindow: null });
    expect(store().floatingTargets).toHaveLength(1);
  });

  test('using a slot is not a press: no hit, no miss, the next press is judged as usual', () => {
    useJourneyStore.setState({ powerUpSlots: ['doublePoints', null] });
    expect(store().activatePowerUp(0)).toMatchObject({ id: 'doublePoints' });
    expect(store()).toMatchObject({ powerUpSlots: [null, null], totalHits: 0, lives: 5, lastJudgedWindow: null });
    expect(store().journeyPress(1000)).toMatchObject({ outcome: 'hit', points: 2 });
  });

  test('a 2× used while one runs restarts its time instead of stacking', () => {
    useJourneyStore.setState({ powerUpSlots: ['doublePoints', 'doublePoints'] });
    store().activatePowerUp(0);
    wallNow += 6000;
    store().activatePowerUp(1);
    expect(store().powerUpEndsAt.doublePoints - wallNow).toBe(POWERUPS[0].duration);
    expect(store().journeyPress(1000).points).toBe(2);
  });

  test('a Shield cannot be used while one is up; the slot stays filled', () => {
    useJourneyStore.setState({ powerUpSlots: ['shield', 'shield'] });
    expect(store().activatePowerUp(0)).not.toBeNull();
    expect(store().activatePowerUp(1)).toBeNull();
    expect(store().powerUpSlots).toEqual([null, 'shield']);
  });

  test('2× and Shield run side by side: using 2× keeps the shield up', () => {
    useJourneyStore.setState({ powerUpSlots: ['shield', 'doublePoints'] });
    store().activatePowerUp(0);
    store().activatePowerUp(1);
    expect(isEffectOn(store(), 'shield')).toBe(true);
    expect(store().journeyPress(1000).points).toBe(2);
    expect(store().journeyPress(2400)).toMatchObject({ outcome: 'miss', shielded: true });
    expect(store().lives).toBe(5);
    expect(isEffectOn(store(), 'doublePoints')).toBe(true);
  });

  test('slots cannot be used while the run is frozen', () => {
    useJourneyStore.setState({ powerUpSlots: ['doublePoints', null] });
    store().holdWallClock();
    expect(store().activatePowerUp(0)).toBeNull();
    store().releaseWallClock();
    expect(store().activatePowerUp(0)).not.toBeNull();
  });

  test('ending or resetting the run empties the slots and stops effects', () => {
    useJourneyStore.setState({ powerUpSlots: ['shield', 'doublePoints'] });
    store().activatePowerUp(0);
    store().endJourney(5000);
    expect(store().powerUpSlots).toEqual([null, null]);
    expect(isEffectOn(store(), 'shield')).toBe(false);
    store().startJourney(0);
    useJourneyStore.setState({ powerUpSlots: ['shield', null] });
    store().resetJourney();
    expect(store().powerUpSlots).toEqual([null, null]);
  });
});

describe('difficulty', () => {
  test('an unknown or removed key (weenieJr) falls back to Normal, and a run still plays', () => {
    store().resetJourney();
    store().setDifficulty('easy');
    expect(store().difficulty).toBe('easy');
    ['weenieJr', 'nope', undefined].forEach((key) => {
      store().setDifficulty(key);
      expect(store().difficulty).toBe('normal');
    });
    store().setDifficulty('weenieJr');
    store().startJourney(0);
    expect(store().difficulty).toBe('normal');
    expect(store().journeyPress(1040).outcome).toBe('hit'); // ±5 cs, Normal's window
    expect(store().journeyPress(2090).outcome).toBe('miss');
  });
});

describe('tempo escalation', () => {
  test('each boss defeat raises the tempo one level, up to the post-cap floor', () => {
    expect(store().tempoLevel).toBe(0);
    giveChainBoss(1);
    store().journeyPress(1000);
    expect(store().tempoLevel).toBe(1);

    const max = getMaxTempoLevel('normal');
    expect(max).toBeGreaterThan(TEMPO_TOLERANCE_CS.normal.length - 1);
    useJourneyStore.setState({ tempoLevel: max, bossDefeatedAnimation: false });
    giveChainBoss(1);
    store().journeyPress(2000);
    expect(store().tempoLevel).toBe(max);
  });

  test('a higher tempo judges with the narrower window', () => {
    expect(store().journeyPress(1040).outcome).toBe('hit'); // .04 is inside ±5
    const level = TEMPO_TOLERANCE_CS.normal.indexOf(3); // ±3 on Normal
    useJourneyStore.setState({ tempoLevel: level });
    expect(store().journeyPress(2040).outcome).toBe('miss');
    expect(store().journeyPress(3030).outcome).toBe('hit');
  });
});

describe('special bosses', () => {
  function accept(objectiveId) {
    useJourneyStore.setState({ specialBossOffer: { ...SPECIAL_BOSSES[objectiveId], objectiveId } });
    store().acceptSpecialBoss();
  }

  test('beating the Lich King early keeps the ×3 bonus until it would have run out', () => {
    accept('hits');
    const results = hitEverySecond(1, 10);
    expect(results[9].specialBossDefeated).toMatchObject({ id: 'lichKing' });
    expect(store().currentSpecialBoss).toBeNull();

    // 20 s after accepting: the challenge is over but the ×3 still applies.
    wallNow += 20_000;
    const before = store().journeyScore;
    const r = store().journeyPress(11000);
    expect(r.oldMultiplier).toBe(5);
    expect(r.points).toBe(15);
    expect(store().journeyScore - before).toBe(15);

    // After the original 60 s, it ends.
    wallNow += 41_000;
    const later = store().journeyPress(12000);
    expect(later.points).toBe(later.oldMultiplier);
  });

  describe('accepting has a price: an unbeaten special boss escapes', () => {
    const types = (r) => r.events.map((e) => e.type);

    test('when its time runs out it costs a life, with the escape event', () => {
      accept('hits');
      hitEverySecond(1, 3);
      wallNow += SPECIAL_BOSS_DURATION_MS;
      const r = store().tick(3500);
      expect(types(r)).toEqual(['bossEscaped', 'lifeLost']);
      expect(r.events[0].boss).toMatchObject({ id: 'lichKing' });
      expect(store().lives).toBe(4);
      expect(store().currentSpecialBoss).toBeNull();
      expect(types(store().tick(3750))).toEqual([]); // once only
    });

    test('a shield blocks it', () => {
      accept('hits');
      hitEverySecond(1, 3);
      shieldUp(SPECIAL_BOSS_DURATION_MS + 5000);
      wallNow += SPECIAL_BOSS_DURATION_MS;
      expect(types(store().tick(3500))).toEqual(['bossEscaped', 'shieldBroken']);
      expect(store().lives).toBe(5);
    });

    test('on the last life it ends the run', () => {
      accept('hits');
      hitEverySecond(1, 3);
      useJourneyStore.setState({ lives: 1 });
      wallNow += SPECIAL_BOSS_DURATION_MS;
      expect(store().tick(3500).ended).toBe(true);
    });

    test('a win costs nothing, even when its ×3 runs out later', () => {
      accept('hits');
      hitEverySecond(1, LICH_KING_STREAK);
      expect(store().currentSpecialBoss).toBeNull();
      wallNow += SPECIAL_BOSS_DURATION_MS;
      expect(types(store().tick(LICH_KING_STREAK * 1000 + 500))).toEqual([]);
      expect(store().lives).toBe(5);
    });
  });

  test('winning early never scores less than missing on purpose', () => {
    // Win: 10 perfect hits in a row, then keep hitting for 50 s.
    accept('hits');
    for (let s = 1; s <= 60; s++) {
      wallNow += 1000;
      store().journeyPress(s * 1000);
    }
    const winScore = store().journeyScore;

    // Same 60 s, but a deliberate miss every 9th second (4 lives' worth)
    // keeps the boss alive longer.
    const missAt = new Set([9, 18, 27, 36]);
    store().resetJourney();
    store().startJourney(0);
    wallNow = 1_000_000;
    accept('hits');
    for (let s = 1; s <= 60; s++) {
      wallNow += 1000;
      store().journeyPress(missAt.has(s) ? s * 1000 + 300 : s * 1000);
    }
    expect(store().lives).toBe(1);
    expect(winScore).toBeGreaterThan(store().journeyScore);
  });

  test('a Soul Reaper orb that expires costs a life', () => {
    accept('bosses');
    expect(store().reaperOrbs.length).toBeGreaterThan(0);
    useJourneyStore.setState({
      reaperOrbs: [{ id: 1, x: 0, y: 0, spawnTime: wallNow, expiresAt: wallNow + 8000 }],
    });
    wallNow += 8000;
    expect(store().removeExpiredReaperOrbs()).toEqual({
      expired: 1, shielded: 0, livesLost: 1, livesRemaining: 4,
    });
    expect(store().lives).toBe(4);
  });

  test('the shield blocks the reaper\'s penalty and is used up', () => {
    accept('bosses');
    useJourneyStore.setState({
      powerUpEndsAt: { doublePoints: 0, shield: wallNow + 15000 },
      reaperOrbs: [
        { id: 1, x: 0, y: 0, spawnTime: wallNow, expiresAt: wallNow + 8000 },
        { id: 2, x: 0, y: 0, spawnTime: wallNow, expiresAt: wallNow + 8000 },
      ],
    });
    wallNow += 8000;
    expect(store().removeExpiredReaperOrbs()).toEqual({
      expired: 2, shielded: 1, livesLost: 0, livesRemaining: 5,
    });
    expect(isEffectOn(store(), 'shield')).toBe(false);
  });

  test('several reaper orbs expiring in one tick cost one life', () => {
    accept('bosses');
    useJourneyStore.setState({
      lastHitElapsedMs: 1000,
      lastInactivityPenaltyMs: 1000,
      reaperOrbs: [1, 2, 3].map((id) => ({ id, x: 0, y: 0, spawnTime: wallNow, expiresAt: wallNow + 8000 })),
    });
    wallNow += 8000;
    const { events } = store().tick(1250);
    expect(events.map((e) => e.type)).toEqual(['lifeLost']);
    expect(store().lives).toBe(4);
    // A fresh wave appears.
    expect(store().reaperOrbs.length).toBeGreaterThan(0);
  });

  test(`destroying ${SOUL_REAPER_ORBS} reaper orbs beats the Soul Reaper and keeps the ×3`, () => {
    accept('bosses');
    let defeated = null;
    for (let i = 0; i < SOUL_REAPER_ORBS; i++) {
      if (store().reaperOrbs.length === 0) store().spawnReaperOrbs();
      defeated = store().clickReaperOrb(store().reaperOrbs[0].id);
      if (i < SOUL_REAPER_ORBS - 1) expect(defeated).toBeNull();
    }
    expect(defeated).toMatchObject({ id: 'soulReaper' });
    expect(store().currentSpecialBoss).toBeNull();
    expect(store().reaperOrbs).toEqual([]);
    expect(store().specialBonusBoss).toMatchObject({ id: 'soulReaper' });
    expect(store().specialBossMultiplierEndMs).toBeGreaterThan(wallNow);
  });

  test(`${PHANTOM_LORD_HITS} hits on .50 beat the Phantom Lord; the target goes back to :00`, () => {
    accept('powerUps');
    expect(store().forceHalfSecond).toBe(true);
    expect(store().journeyPress(1000).outcome).toBe('miss'); // :00 is wrong now
    let r;
    for (let i = 1; i <= PHANTOM_LORD_HITS; i++) {
      r = store().journeyPress(i * 1000 + 1500);
      expect(r.outcome).toBe('hit');
    }
    expect(r.specialBossDefeated).toMatchObject({ id: 'phantomLord' });
    expect(store().forceHalfSecond).toBe(false);
    expect(store().journeyPress(20000).outcome).toBe('hit');
  });

  test('during Phantom Lord, an orb click on .50 counts as a hit; off .50 still takes the orb with no miss', () => {
    accept('powerUps');
    useJourneyStore.setState({
      floatingTargets: [
        { id: 1, powerUp: POWERUPS[0], side: 'left', y: 30, spawnTime: wallNow, expiresAt: wallNow + 6000 },
        { id: 2, powerUp: POWERUPS[1], side: 'right', y: 40, spawnTime: wallNow, expiresAt: wallNow + 6000 },
      ],
    });
    // Off .50 (:00): takes the orb without a miss or advancing Phantom Lord.
    expect(store().journeyPress(1000, { type: 'powerUp', id: 1 })).toMatchObject({ outcome: 'ignored', took: true });
    expect(store()).toMatchObject({ lives: 5, specialBossProgress: 0, totalHits: 0 });
    // On .50: takes the orb AND counts as that second's hit for Phantom Lord.
    expect(store().journeyPress(1500, { type: 'powerUp', id: 2 })).toMatchObject({ outcome: 'hit', took: true });
    expect(store()).toMatchObject({ lives: 5, specialBossProgress: 1, totalHits: 1 });
  });

  test('every special boss shows a goal from the constants', () => {
    expect(SPECIAL_BOSSES.powerUps.goal).toBe(PHANTOM_LORD_HITS);
    expect(SPECIAL_BOSSES.hits.goal).toBe(LICH_KING_STREAK);
    expect(SPECIAL_BOSSES.bosses.goal).toBe(SOUL_REAPER_ORBS);
  });
});

describe('Fever store uses the same judge', () => {
  beforeEach(() => {
    useGameStore.getState().setMode('fever');
    useGameStore.getState().startFeverRun(0);
  });

  test('mashing a window counts once, so it cannot inflate points or efficiency', () => {
    const presses = [4970, 4990, 5000, 5010].map((ms) => useGameStore.getState().feverPress(ms));
    expect(presses.map((r) => r.outcome)).toEqual(['hit', 'ignored', 'ignored', 'ignored']);
    expect(useGameStore.getState().totalHits).toBe(1);
    expect(useGameStore.getState().feverTotal).toBe(1);
  });

  test('decay is decided at hit time', () => {
    const fever = () => useGameStore.getState();
    fever().feverPress(1000);
    fever().feverPress(2000); // 2.0×
    expect(fever().feverPress(3040)).toMatchObject({ decayed: false, points: 2 });
    expect(fever().feverPress(5000)).toMatchObject({ decayed: true, points: 1 });
  });
});

describe('power-up spawning', () => {
  test('a power-up orb appears every 5–8 s, and a pause moves the next one on', () => {
    const due = store().nextPowerUpAt - wallNow;
    expect(due).toBeGreaterThanOrEqual(POWERUP_SPAWN_MIN_MS);
    expect(due).toBeLessThan(POWERUP_SPAWN_MIN_MS + POWERUP_SPAWN_JITTER_MS);

    store().holdWallClock();
    wallNow += 60000;
    store().releaseWallClock();
    expect(store().nextPowerUpAt - wallNow).toBe(due);

    useJourneyStore.setState({ lastHitElapsedMs: 1e9, lastInactivityPenaltyMs: 1e9 });
    wallNow += due - 1;
    store().tick(1e9);
    expect(store().floatingTargets).toHaveLength(0);
    wallNow += 1;
    store().tick(1e9);
    expect(store().floatingTargets).toHaveLength(1);
    expect(store().nextPowerUpAt).toBeGreaterThan(wallNow);
  });
});

describe('perk draft', () => {
  const perks = require('../game/perks');

  test('a beaten regular mini-boss does not open a perk draft', () => {
    giveChainBoss(2);
    const [, defeating] = hitEverySecond(1, 2);
    expect(defeating.bossDefeated).toMatchObject({ id: 'sentinel' });
    expect(store().bossesDefeated).toBe(1);
    expect(store().perkDraft).toBeNull();
    // Nor does an orb boss, nor several mini-bosses in a row.
    jest.advanceTimersByTime(2000);
    giveOrbBoss(1, [3]);
    store().journeyPress(4000, { type: 'bossOrb', id: 3 });
    expect(store().bossesDefeated).toBe(2);
    expect(store().perkDraft).toBeNull();
  });

  test('accepting and beating a special boss opens a draft of 3 distinct perks', () => {
    useJourneyStore.setState({ specialBossOffer: { ...SPECIAL_BOSSES.hits, objectiveId: 'hits' } });
    store().acceptSpecialBoss();
    expect(store().perkDraft).toBeNull();
    const results = hitEverySecond(1, LICH_KING_STREAK);
    expect(results[LICH_KING_STREAK - 1].specialBossDefeated).toMatchObject({ id: 'lichKing' });
    expect(store().currentSpecialBoss).toBeNull();
    const draft = store().perkDraft;
    expect(draft).toHaveLength(perks.PERK_DRAFT_SIZE);
    expect(new Set(draft).size).toBe(perks.PERK_DRAFT_SIZE);
  });

  test('every special / mega boss, accepted and beaten, opens a draft', () => {
    Object.keys(SPECIAL_BOSSES).forEach((objectiveId) => {
      useJourneyStore.setState({ perkDraft: null, specialBossOffer: { ...SPECIAL_BOSSES[objectiveId], objectiveId } });
      store().acceptSpecialBoss();
      expect(store().currentSpecialBoss).not.toBeNull();
      store().defeatSpecialBoss();
      expect(store().perkDraft).toHaveLength(perks.PERK_DRAFT_SIZE);
    });
  });

  test('a declined offer or an escaped special boss opens no draft', () => {
    useJourneyStore.setState({ specialBossOffer: { ...SPECIAL_BOSSES.hits, objectiveId: 'hits' } });
    store().declineSpecialBoss();
    expect(store().specialBossOffer).toBeNull();
    expect(store().perkDraft).toBeNull();

    useJourneyStore.setState({ specialBossOffer: { ...SPECIAL_BOSSES.powerUps, objectiveId: 'powerUps' } });
    store().acceptSpecialBoss();
    wallNow += SPECIAL_BOSS_DURATION_MS;
    store().tick(LICH_KING_STREAK * 1000 + 100);
    expect(store().currentSpecialBoss).toBeNull();
    expect(store().perkDraft).toBeNull();
  });

  test('picking adds the perk and closes the draft; only offered perks can be picked', () => {
    useJourneyStore.setState({ perkDraft: ['longShield', 'extraTime', 'steadyHand'] });
    expect(store().pickPerk('slowCreep')).toBe(false);
    expect(store().pickPerk('longShield')).toBe(true);
    expect(store().perks).toEqual({ longShield: 1 });
    expect(store().perkDraft).toBeNull();
    expect(store().pickPerk('extraTime')).toBe(false);
  });

  test('the draft is drawn from Math.random (seedable) and skips owned perks', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    useJourneyStore.setState({ perks: { steadyHand: perks.STEADY_HAND_MAX_STACKS, extraPocket: 1 } });
    store().openPerkDraft();
    expect(store().perkDraft).toEqual(['longShield', 'longDouble', 'perfectChain']);
  });

  test('with every perk owned there is no draft', () => {
    useJourneyStore.setState({ perks: Object.fromEntries(perks.PERKS.map((p) => [p.id, p.maxStacks])) });
    useJourneyStore.setState({ specialBossOffer: { ...SPECIAL_BOSSES.hits, objectiveId: 'hits' } });
    store().acceptSpecialBoss();
    store().defeatSpecialBoss();
    expect(store().perkDraft).toBeNull();
  });

  test('one press beating a mini-boss and a special boss gives exactly one draft', () => {
    useJourneyStore.setState({ specialBossOffer: { ...SPECIAL_BOSSES.hits, objectiveId: 'hits' } });
    store().acceptSpecialBoss();
    useJourneyStore.setState({ specialBossProgress: LICH_KING_STREAK - 1 });
    giveChainBoss(1);
    const r = store().journeyPress(1000);
    expect(r.bossDefeated).not.toBeNull();
    expect(r.specialBossDefeated).not.toBeNull();
    store().pickPerk(store().perkDraft[0]);
    expect(store().perkDraft).toBeNull();
  });

  test('no special-boss offer while a draft is open', () => {
    useJourneyStore.setState({ pendingSpecialBosses: ['hits'], perkDraft: ['extraTime'] });
    store().tryOfferSpecialBoss(120);
    expect(store().specialBossOffer).toBeNull();
    useJourneyStore.setState({ perkDraft: null });
    store().tryOfferSpecialBoss(120);
    expect(store().specialBossOffer).not.toBeNull();
  });

  test('perks and the draft are cleared when the run ends, resets or starts again', () => {
    const owned = () => ({
      perks: { longShield: 1, steadyHand: 1 }, perkDraft: ['extraTime'], steadyHandHits: 5, tempoHolds: 1,
    });
    const cleared = { perks: {}, perkDraft: null, steadyHandHits: 0, tempoHolds: 0 };
    useJourneyStore.setState(owned());
    store().endJourney(5000);
    expect(store()).toMatchObject(cleared);
    useJourneyStore.setState(owned());
    store().resetJourney();
    expect(store()).toMatchObject(cleared);
    useJourneyStore.setState(owned());
    store().startJourney(0);
    expect(store()).toMatchObject(cleared);
  });
});

describe('perk effects in play', () => {
  const perks = require('../game/perks');

  test('Steady Hand widens the window for its hits, then stops', () => {
    // Normal tempo 0 is ±5 cs: 0.94 (60 ms early) is a miss without it.
    useJourneyStore.setState({ perks: { steadyHand: 1 }, steadyHandHits: 2 });
    expect(store().journeyPress(940).outcome).toBe('hit');
    expect(store().journeyPress(1940).outcome).toBe('hit');
    expect(store().steadyHandHits).toBe(0);
    expect(store().journeyPress(2940).outcome).toBe('miss');
    expect(perks.STEADY_HAND_BONUS_CS).toBe(1);
  });

  test('Extra Pocket: a third slot that fills and can be used', () => {
    useJourneyStore.setState({ perkDraft: ['extraPocket'] });
    store().pickPerk('extraPocket');
    expect(store().powerUpSlots).toEqual([null, null, null]);
    expect(POWERUP_SLOTS).toBe(2); // the base count is unchanged
    useJourneyStore.setState({ powerUpSlots: [null, null, 'shield'] });
    expect(store().activatePowerUp(2)).toMatchObject({ id: 'shield' });
  });

  test('Long Shield and Long Double lengthen the effect when the slot is used', () => {
    useJourneyStore.setState({ perks: { longShield: 1, longDouble: 1 }, powerUpSlots: ['shield', 'doublePoints'] });
    store().activatePowerUp(0);
    store().activatePowerUp(1);
    expect(store().powerUpEndsAt.shield - wallNow).toBe(15000 + perks.LONG_SHIELD_BONUS_MS);
    expect(store().powerUpEndsAt.doublePoints - wallNow).toBe(10000 + perks.LONG_DOUBLE_BONUS_MS);
  });

  test('Perfect Chain adds flat points on the 5th perfect in a row', () => {
    useJourneyStore.setState({ perks: { perfectChain: 1 } });
    hitEverySecond(1, perks.PERFECT_CHAIN_EVERY);
    // 1 + 1.5 + 2 + 2.5 + 3 = 10 from the hits, plus the chain bonus.
    expect(store().journeyScore).toBe(10 + perks.PERFECT_CHAIN_POINTS);
  });

  test('Second Chance: the first missed press of each boss fight is free', () => {
    useJourneyStore.setState({ perks: { secondChance: 1 } });
    store().journeyPress(1400); // no boss: costs a life
    expect(store().lives).toBe(4);
    giveChainBoss(5);
    expect(store().journeyPress(2400)).toMatchObject({ outcome: 'miss', shielded: true, livesRemaining: 4 });
    expect(store().lives).toBe(4);
    expect(store().journeyPress(3400)).toMatchObject({ outcome: 'miss', shielded: false });
    expect(store().lives).toBe(3);
    store().spawnBoss(60000); // a new boss: a new free miss
    expect(store().secondChanceUsed).toBe(false);
    store().journeyPress(4400);
    expect(store().lives).toBe(3);
  });

  test('Slow Creep: the next boss defeat leaves the tempo where it is', () => {
    useJourneyStore.setState({ perkDraft: ['slowCreep'] });
    store().pickPerk('slowCreep');
    giveChainBoss(1);
    store().journeyPress(1000);
    expect(store().bossesDefeated).toBe(1);
    expect(store().tempoLevel).toBe(0);
    jest.advanceTimersByTime(2000);
    useJourneyStore.setState({ perkDraft: null });
    giveChainBoss(1);
    store().journeyPress(2000);
    expect(store().tempoLevel).toBe(1);
    expect(perks.SLOW_CREEP_BOSSES).toBe(1);
  });

  test('Heart at a Price: +1 life (past the starting 5) and one tempo level', () => {
    useJourneyStore.setState({ perkDraft: ['heartAtPrice'] });
    store().pickPerk('heartAtPrice');
    expect(store().lives).toBe(6);
    expect(store().tempoLevel).toBe(perks.HEART_PRICE_TEMPO);
  });

  test('Extra Time: mini-bosses spawn with more time', () => {
    useJourneyStore.setState({ perks: { extraTime: 1 } });
    store().spawnBoss(20000); // Sentinel / Bucky pool before 35 s
    const b = store().currentBoss;
    expect(b.timeLimitMs).toBe(getBossTimeLimitMs(b, b.requirement) + perks.EXTRA_TIME_MS);
    expect(store().bossDeadline - wallNow).toBe(b.timeLimitMs);
  });
});

describe('boss pacing and special-boss gating', () => {
  test('first boss is scheduled at FIRST_BOSS_DELAY_MS (3.5 s) and gap after defeat/escape is BOSS_SPAWN_DELAY_MS (4.5 s)', () => {
    expect(FIRST_BOSS_DELAY_MS).toBe(3500);
    expect(BOSS_SPAWN_DELAY_MS).toBe(4500);
    expect(store().bossSpawnTime - wallNow).toBe(FIRST_BOSS_DELAY_MS);

    giveChainBoss(1);
    wallNow += 6000;
    store().journeyPress(6000);
    expect(store().bossesDefeated).toBe(1);
    expect(store().bossSpawnTime - wallNow).toBe(BOSS_SPAWN_DELAY_MS);
  });

  test('Sentinel and Bucky are available from 0 s; Pendulum at 20 s; Golem and Dragon at 35 s; Veiled Clock at 45 s', () => {
    const byId = Object.fromEntries(MINI_BOSSES.map((b) => [b.id, b]));
    expect(byId.sentinel.minTime).toBe(0);
    expect(byId.bucky.minTime).toBe(0);
    expect(byId.golem.minTime).toBe(35);
    expect(byId.dragon.minTime).toBe(35);
    expect(byId.pendulum.minTime).toBe(20);
    expect(byId.veiled.minTime).toBe(45);

    // At 0 s and 19.9 s, only Sentinel (index 0) and Bucky (index 1) are in the pool.
    jest.spyOn(Math, 'random').mockReturnValue(0.99);
    store().spawnBoss(0);
    expect(store().currentBoss.id).toBe('bucky');

    store().spawnBoss(19900);
    expect(store().currentBoss.id).toBe('bucky');

    // At 20 s Pendulum joins (the pool is in MINI_BOSSES order).
    store().spawnBoss(20000);
    expect(store().currentBoss.id).toBe('pendulum');

    // At 35 s, Golem and Chrono Dragon enter the pool: [sentinel, bucky, golem, dragon, pendulum].
    Math.random.mockReturnValue(0.6); // floor(0.6 * 5) = 3 -> dragon
    store().spawnBoss(35000);
    expect(store().currentBoss.id).toBe('dragon');
    Math.random.mockReturnValue(0.5); // floor(0.5 * 5) = 2 -> golem
    store().spawnBoss(35000);
    expect(store().currentBoss.id).toBe('golem');

    // At 45 s Veiled Clock completes the pool of six.
    Math.random.mockReturnValue(0.99);
    store().spawnBoss(44900);
    expect(store().currentBoss.id).toBe('pendulum');
    store().spawnBoss(45000);
    expect(store().currentBoss.id).toBe('veiled');
    Math.random.mockRestore();
  });

  test('boss requirements ramp +1 starting at 75 s, then +1 every 50 s', () => {
    expect(BOSS_RAMP_START_SECS).toBe(75);
    expect(BOSS_RAMP_STEP_SECS).toBe(50);
    jest.spyOn(Math, 'random').mockReturnValue(0); // Sentinel (baseRequirement: 3)

    store().spawnBoss(74900);
    expect(store().currentBoss.requirement).toBe(3);

    store().spawnBoss(75000);
    expect(store().currentBoss.requirement).toBe(4);

    store().spawnBoss(124900);
    expect(store().currentBoss.requirement).toBe(4);

    store().spawnBoss(125000);
    expect(store().currentBoss.requirement).toBe(5);

    store().spawnBoss(175000);
    expect(store().currentBoss.requirement).toBe(6);
    Math.random.mockRestore();
  });

  test('special boss offers gate on > 25 s playtime and > 12 s cooldown after previous special boss', () => {
    expect(SPECIAL_BOSS_MIN_PLAYTIME_SECS).toBe(25);
    expect(SPECIAL_BOSS_COOLDOWN_SECS).toBe(12);
    useJourneyStore.setState({ pendingSpecialBosses: ['hits', 'bosses'] });

    // Blocked at <= 25 s playtime.
    store().tryOfferSpecialBoss(25);
    expect(store().specialBossOffer).toBeNull();

    // Offered at > 25 s.
    store().tryOfferSpecialBoss(25.1);
    expect(store().specialBossOffer).toMatchObject({ id: 'lichKing' });

    // Accept and defeat; cooldown starts now.
    store().acceptSpecialBoss();
    store().defeatSpecialBoss();
    useJourneyStore.setState({ perkDraft: null });

    // Blocked at <= 12 s since defeat.
    wallNow += 12000;
    store().tryOfferSpecialBoss(100);
    expect(store().specialBossOffer).toBeNull();

    // Offered once > 12 s have passed.
    wallNow += 1;
    store().tryOfferSpecialBoss(100);
    expect(store().specialBossOffer).toMatchObject({ id: 'soulReaper' });
  });
  test('faster pacing: power-ups every 5-8 s and objectives 4 / 40 / 3', () => {
    expect(POWERUP_SPAWN_MIN_MS).toBe(5000);
    expect(POWERUP_SPAWN_MIN_MS + POWERUP_SPAWN_JITTER_MS).toBe(8000);
    expect(Object.fromEntries(OBJECTIVES.map((o) => [o.id, o.target])))
      .toEqual({ powerUps: 4, hits: 40, bosses: 3 });
    // Orb lifespans are unchanged.
    const byId = Object.fromEntries(MINI_BOSSES.map((b) => [b.id, b]));
    expect(byId.bucky.orbLifespan).toBe(3000);
    expect(byId.dragon.orbLifespan).toBe(2100);
  });
});
