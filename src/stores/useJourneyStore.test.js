import useJourneyStore, { MINI_BOSSES, SPECIAL_BOSSES } from './useJourneyStore';
import useGameStore from './useGameStore';
import { TEMPO_TOLERANCE_CS } from '../game/judge';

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
    // Objective bonus: hits 3/30, bosses 1/4, power-ups 0/20.
    const objectiveBonus = ((3 / 30) + (1 / 4)) / 3 * 150;
    expect(store().finalScore).toBeCloseTo((54.5 + objectiveBonus) * 1.5, 2);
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
    const bucky = MINI_BOSSES.find((b) => b.id === 'bucky');
    useJourneyStore.setState({
      currentBoss: { ...bucky, requirement: 1, objectiveDesc: '' },
      bossOrbs: [{ id: 7, x: 0, y: 0, spawnTime: wallNow, expiresAt: wallNow + 3000 }],
    });
    expect(store().clickBossOrb(7)).toMatchObject({ id: 'bucky' });
    expect(store().bossesDefeated).toBe(1);
  });
});

describe('tempo escalation', () => {
  test('each boss defeat raises the tempo one level, up to the table\'s end', () => {
    expect(store().tempoLevel).toBe(0);
    giveChainBoss(1);
    store().journeyPress(1000);
    expect(store().tempoLevel).toBe(1);

    const max = TEMPO_TOLERANCE_CS.normal.length - 1;
    useJourneyStore.setState({ tempoLevel: max, bossDefeatedAnimation: false });
    giveChainBoss(1);
    store().journeyPress(2000);
    expect(store().tempoLevel).toBe(max);
  });

  test('a higher tempo judges with the narrower window', () => {
    expect(store().journeyPress(1040).outcome).toBe('hit'); // .04 is inside ±5
    useJourneyStore.setState({ tempoLevel: 3 }); // ±3 on Normal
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

  test('the shield absorbs an expired reaper orb and is used up', () => {
    accept('bosses');
    useJourneyStore.setState({
      activePowerUp: 'shield',
      shieldActive: true,
      powerUpEndMs: wallNow + 15000,
      reaperOrbs: [
        { id: 1, x: 0, y: 0, spawnTime: wallNow, expiresAt: wallNow + 8000 },
        { id: 2, x: 0, y: 0, spawnTime: wallNow, expiresAt: wallNow + 8000 },
      ],
    });
    wallNow += 8000;
    expect(store().removeExpiredReaperOrbs()).toEqual({
      expired: 2, shielded: 1, livesLost: 1, livesRemaining: 4,
    });
    expect(store().shieldActive).toBe(false);
    expect(store().activePowerUp).toBeNull();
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
