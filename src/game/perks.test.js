import {
  PERKS, PERK_DRAFT_SIZE, drawPerkDraft, applyPerkPick, perkToleranceCs, perkPowerUpDurationMs, perfectChainPoints,
  perkBossTimeBonusMs, STEADY_HAND_BONUS_CS, STEADY_HAND_HITS, STEADY_HAND_MAX_STACKS, LONG_SHIELD_BONUS_MS,
  LONG_DOUBLE_BONUS_MS, PERFECT_CHAIN_EVERY, PERFECT_CHAIN_POINTS, SLOW_CREEP_BOSSES, HEART_PRICE_TEMPO, EXTRA_TIME_MS,
} from './perks';
import { getMaxTempoLevel } from './judge';

// mulberry32, as in journeySim.test.js.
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

const base = {
  perks: {}, steadyHandHits: 0, tempoHolds: 0, powerUpSlots: [null, null], lives: 5, tempoLevel: 0, difficulty: 'normal',
};
const SHIELD = { id: 'shield', duration: 15000 };
const DOUBLE = { id: 'doublePoints', duration: 10000 };

describe('drawPerkDraft', () => {
  test('offers 3 distinct perks, the same ones for the same seed', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const draft = drawPerkDraft({}, prng(seed));
      expect(draft).toHaveLength(PERK_DRAFT_SIZE);
      expect(new Set(draft).size).toBe(PERK_DRAFT_SIZE);
      draft.forEach((id) => expect(PERKS.some((p) => p.id === id)).toBe(true));
      expect(drawPerkDraft({}, prng(seed))).toEqual(draft);
    }
  });

  test('every perk can come up', () => {
    const seen = new Set();
    for (let seed = 1; seed <= 200; seed++) drawPerkDraft({}, prng(seed)).forEach((id) => seen.add(id));
    expect(seen.size).toBe(PERKS.length);
  });

  test('never offers an owned perk that does not stack; a stacking one until its max', () => {
    const owned = Object.fromEntries(PERKS.filter((p) => p.id !== 'steadyHand').slice(0, 4).map((p) => [p.id, 1]));
    owned.steadyHand = STEADY_HAND_MAX_STACKS - 1;
    for (let seed = 1; seed <= 100; seed++) {
      drawPerkDraft(owned, prng(seed)).forEach((id) => {
        if (id !== 'steadyHand') expect(owned[id]).toBeUndefined();
      });
    }
    owned.steadyHand = STEADY_HAND_MAX_STACKS;
    for (let seed = 1; seed <= 100; seed++) expect(drawPerkDraft(owned, prng(seed))).not.toContain('steadyHand');
  });

  test('offers what is left when fewer than 3 remain, and nothing when none do', () => {
    const allButTwo = Object.fromEntries(PERKS.slice(2).map((p) => [p.id, p.maxStacks]));
    expect(drawPerkDraft(allButTwo, prng(1)).sort()).toEqual([PERKS[0].id, PERKS[1].id].sort());
    const all = Object.fromEntries(PERKS.map((p) => [p.id, p.maxStacks]));
    expect(drawPerkDraft(all, prng(1))).toEqual([]);
  });

  test('uses the rand it is given (stubbable)', () => {
    const first = () => 0; // always the first perk left in the pool
    expect(drawPerkDraft({}, first)).toEqual(PERKS.slice(0, 3).map((p) => p.id));
  });
});

describe('perk effects', () => {
  test('every perk has a name, emoji and a description built from its constants', () => {
    PERKS.forEach((p) => {
      expect(p.name).toBeTruthy();
      expect(p.emoji).toBeTruthy();
      expect(p.description).not.toMatch(/undefined|NaN/);
      expect(p.maxStacks).toBeGreaterThanOrEqual(1);
    });
    expect(PERKS.length).toBeGreaterThanOrEqual(8);
    expect(PERKS.length).toBeLessThanOrEqual(10);
  });

  test('picking any perk counts it as owned once more', () => {
    PERKS.forEach((p) => {
      expect(applyPerkPick(base, p.id).perks).toEqual({ [p.id]: 1 });
      expect(applyPerkPick({ ...base, perks: { [p.id]: 1 } }, p.id).perks).toEqual({ [p.id]: 2 });
    });
  });

  test('Steady Hand: a wider window while it has hits left; each pick adds hits', () => {
    const picked = applyPerkPick(base, 'steadyHand');
    expect(picked.steadyHandHits).toBe(STEADY_HAND_HITS);
    expect(applyPerkPick({ ...base, steadyHandHits: 3 }, 'steadyHand').steadyHandHits).toBe(3 + STEADY_HAND_HITS);
    expect(perkToleranceCs(4.2, { steadyHandHits: 1 })).toBe(4.2 + STEADY_HAND_BONUS_CS);
    expect(perkToleranceCs(4.2, { steadyHandHits: 0 })).toBe(4.2);
  });

  test('Extra Pocket: one more (empty) slot, keeping what is stored', () => {
    expect(applyPerkPick({ ...base, powerUpSlots: ['shield', null] }, 'extraPocket').powerUpSlots)
      .toEqual(['shield', null, null]);
  });

  test('Long Shield / Long Double: only their own power-up runs longer', () => {
    expect(perkPowerUpDurationMs(SHIELD, {})).toBe(15000);
    expect(perkPowerUpDurationMs(SHIELD, { longShield: 1 })).toBe(15000 + LONG_SHIELD_BONUS_MS);
    expect(perkPowerUpDurationMs(DOUBLE, { longShield: 1 })).toBe(10000);
    expect(perkPowerUpDurationMs(DOUBLE, { longDouble: 1 })).toBe(10000 + LONG_DOUBLE_BONUS_MS);
    expect(perkPowerUpDurationMs(SHIELD, { longDouble: 1 })).toBe(15000);
  });

  test('Perfect Chain: flat points on every Nth perfect in a row', () => {
    const owned = { perfectChain: 1 };
    expect(perfectChainPoints({}, PERFECT_CHAIN_EVERY)).toBe(0);
    expect(perfectChainPoints(owned, 0)).toBe(0);
    expect(perfectChainPoints(owned, PERFECT_CHAIN_EVERY - 1)).toBe(0);
    expect(perfectChainPoints(owned, PERFECT_CHAIN_EVERY)).toBe(PERFECT_CHAIN_POINTS);
    expect(perfectChainPoints(owned, PERFECT_CHAIN_EVERY * 2)).toBe(PERFECT_CHAIN_POINTS);
  });

  test('Slow Creep: holds the tempo for its boss count', () => {
    expect(applyPerkPick(base, 'slowCreep').tempoHolds).toBe(SLOW_CREEP_BOSSES);
  });

  test('Heart at a Price: +1 life, the tempo rises, never past the top level', () => {
    const p = applyPerkPick(base, 'heartAtPrice');
    expect(p.lives).toBe(6);
    expect(p.tempoLevel).toBe(HEART_PRICE_TEMPO);
    const max = getMaxTempoLevel('normal');
    expect(applyPerkPick({ ...base, tempoLevel: max }, 'heartAtPrice').tempoLevel).toBe(max);
  });

  test('Extra Time: more time per mini-boss', () => {
    expect(perkBossTimeBonusMs({})).toBe(0);
    expect(perkBossTimeBonusMs({ extraTime: 1 })).toBe(EXTRA_TIME_MS);
  });
});
