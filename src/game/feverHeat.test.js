import {
  FEVER_HEAT_MAX,
  FEVER_OVERDRIVE_DURATION_MS,
  FEVER_OVERDRIVE_POINT_FACTOR,
  FEVER_SHIELD_DROP_MULTIPLIER,
  applyFeverHeat,
  canAbsorbFeverSlip,
  didTriggerOverdrive,
  getOverdriveRemainingMs,
  getShieldDropMultiplier,
  isOverdriveActiveAt,
  resolveFeverHitOverdrive,
} from './feverHeat';
import { getWindowId, judgePress, MAX_MULTIPLIER, MULTIPLIER_STEP } from './judge';
import { computeFeverScore, feverRunBeatsBest } from './feverScore';
import {
  FEVER_MUTATORS_KEY,
  FEVER_MUTATOR_BESTS_KEY,
  FEVER_EASY_MUTATOR_BESTS_KEY,
  feverMutatorBestsMode,
  loadMutators,
  saveMutators,
  getModeMutatorBest,
  recordModeMutatorBest,
} from '../lib/classicMutatorsStorage';
import { getMusicState } from '../utils/musicState';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    data,
  };
}

describe('Fever 2.0 Heat Charge (pure rules)', () => {
  test('4 consecutive near-hits build Heat 1→2→3→0 and step multiplier +0.5×', () => {
    expect(FEVER_HEAT_MAX).toBe(4);
    let heat = 0;
    let multiplier = 1;

    for (let i = 1; i <= 3; i += 1) {
      const step = applyFeverHeat({ heat, multiplierAfter: multiplier, isPerfect: false });
      expect(step).toEqual({ heat: i, multiplier: 1, heatCharged: false });
      heat = step.heat;
      multiplier = step.multiplier;
    }

    const fourth = applyFeverHeat({ heat, multiplierAfter: multiplier, isPerfect: false });
    expect(fourth).toEqual({ heat: 0, multiplier: 1 + MULTIPLIER_STEP, heatCharged: true });
  });

  test('perfect keeps near-hit Heat progress without adding a pip and stays instant +0.5×', () => {
    const step1 = applyFeverHeat({ heat: 2, multiplierAfter: 2.0, isPerfect: true });
    expect(step1).toEqual({ heat: 2, multiplier: 2.0, heatCharged: false });

    // Two more near-hits complete the charge from 2 → 3 → 0 (+0.5×)
    const step2 = applyFeverHeat({ heat: step1.heat, multiplierAfter: step1.multiplier, isPerfect: false });
    expect(step2).toEqual({ heat: 3, multiplier: 2.0, heatCharged: false });

    const step3 = applyFeverHeat({ heat: step2.heat, multiplierAfter: step2.multiplier, isPerfect: false });
    expect(step3).toEqual({ heat: 0, multiplier: 2.5, heatCharged: true });
  });

  test('decay (chainReset) clears prior Heat before applying the new hit', () => {
    const nearAfterDecay = applyFeverHeat({
      heat: 3, multiplierAfter: 1, isPerfect: false, chainReset: true,
    });
    expect(nearAfterDecay).toEqual({ heat: 1, multiplier: 1, heatCharged: false });

    const perfectAfterDecay = applyFeverHeat({
      heat: 3, multiplierAfter: 1.5, isPerfect: true, chainReset: true,
    });
    expect(perfectAfterDecay).toEqual({ heat: 0, multiplier: 1.5, heatCharged: false });
  });

  test('multiplier caps at 5× and Heat stays 0 at max multiplier', () => {
    const reachMaxByHeat = applyFeverHeat({ heat: 3, multiplierAfter: 4.5, isPerfect: false });
    expect(reachMaxByHeat).toEqual({ heat: 0, multiplier: MAX_MULTIPLIER, heatCharged: true });

    const alreadyMax = applyFeverHeat({ heat: 0, multiplierAfter: 5, isPerfect: false });
    expect(alreadyMax).toEqual({ heat: 0, multiplier: MAX_MULTIPLIER, heatCharged: false });
  });
});

describe('Fever 2.0 Overdrive Wave & Heat Shield (pure rules)', () => {
  test('reaching 5× from below triggers a 12 s Overdrive Wave with Heat Shield', () => {
    expect(FEVER_OVERDRIVE_DURATION_MS).toBe(12000);
    expect(FEVER_OVERDRIVE_POINT_FACTOR).toBe(2);
    expect(FEVER_SHIELD_DROP_MULTIPLIER).toBe(3);

    expect(didTriggerOverdrive(4.5, 5)).toBe(true);
    expect(didTriggerOverdrive(5, 5)).toBe(false);
    expect(didTriggerOverdrive(4, 4.5)).toBe(false);

    const start = resolveFeverHitOverdrive({
      pressMs: 8000,
      oldMultiplier: 4.5,
      newMultiplier: 5,
      overdriveActive: false,
      overdriveEndMs: 0,
      heatShield: false,
    });
    expect(start).toEqual({
      overdriveActive: true,
      overdriveEndMs: 20000,
      heatShield: true,
      overdriveStarted: true,
    });
  });

  test('Overdrive timing checks exact game-clock boundary and expires at overdriveEndMs', () => {
    expect(isOverdriveActiveAt(true, 20000, 19999)).toBe(true);
    expect(isOverdriveActiveAt(true, 20000, 20000)).toBe(false);
    expect(getOverdriveRemainingMs(true, 20000, 14500)).toBe(5500);
    expect(getOverdriveRemainingMs(true, 20000, 21000)).toBe(0);

    expect(canAbsorbFeverSlip({
      overdriveActive: true, overdriveEndMs: 20000, heatShield: true, pressMs: 19999,
    })).toBe(true);
    expect(canAbsorbFeverSlip({
      overdriveActive: true, overdriveEndMs: 20000, heatShield: true, pressMs: 20000,
    })).toBe(false);
    expect(canAbsorbFeverSlip({
      overdriveActive: true, overdriveEndMs: 20000, heatShield: false, pressMs: 15000,
    })).toBe(false);
  });

  test('getShieldDropMultiplier drops 5× to 3× without ever raising a decayed multiplier', () => {
    expect(getShieldDropMultiplier(5)).toBe(3);
    expect(getShieldDropMultiplier(3.5)).toBe(3);
    expect(getShieldDropMultiplier(1)).toBe(1);
  });

  test('feverRunBeatsBest and computeFeverScore stay consistent with doubled Overdrive points', () => {
    // 2 Overdrive hits at 5× (10 pts each = 20 pts) over 4 s: efficiency = 0.5, final = 10
    const score = computeFeverScore({ feverTotal: 20, totalHits: 2, durationMs: 4000 });
    expect(score.finalScore).toBe(10);
    expect(feverRunBeatsBest({ feverTotal: 20, totalHits: 2, durationMs: 4000, personalBest: 9.9 })).toBe(true);
    expect(feverRunBeatsBest({ feverTotal: 20, totalHits: 2, durationMs: 4000, personalBest: 10 })).toBe(false);
  });

  test('musicState keeps Fever peak groove tier during Overdrive', () => {
    expect(getMusicState({
      mode: 'fever', feverRunActive: true, currentMultiplier: 5, feverOverdriveActive: true,
    }).intensity).toBe(3);
    expect(getMusicState({
      mode: 'fever', feverRunActive: true, currentMultiplier: 1, feverOverdriveActive: true,
    }).intensity).toBe(3);
  });
});

describe('Fever Marked Target window ids & Fever mutators storage', () => {
  test('rotating Marked Target centiseconds produce strictly increasing non-colliding window ids', () => {
    // Hit :75 at 1750ms, then rotate to :25 and hit at 2250ms (500ms later)
    const first = judgePress({
      pressMs: 1750, lastHitMs: 0, lastWindowId: null, multiplier: 1, toleranceCs: 5, targetCs: 75,
    });
    expect(first.outcome).toBe('hit');
    expect(first.isPerfect).toBe(true);

    // Second press in the SAME :75 window (1780ms) is ignored
    const dup = judgePress({
      pressMs: 1780, lastHitMs: 1750, lastWindowId: first.windowId, multiplier: 1.5, toleranceCs: 5, targetCs: 75,
    });
    expect(dup.outcome).toBe('ignored');

    // Rotated target :25 at 2250ms is NOT ignored and scores as exact perfect
    const second = judgePress({
      pressMs: 2250, lastHitMs: 1750, lastWindowId: first.windowId, multiplier: 1.5, toleranceCs: 5, targetCs: 25,
    });
    expect(second.outcome).toBe('hit');
    expect(second.isPerfect).toBe(true);
    expect(second.windowId).toBeGreaterThan(first.windowId);

    // Window ids match exact integer convention for :00 and :50
    expect(getWindowId(1000, 0)).toBe(2);
    expect(getWindowId(5500, 50)).toBe(11);
  });

  test('Fever mutator toggles and per-difficulty combo bests persist separately and validate stored data', () => {
    const store = memoryStorage({
      [FEVER_MUTATORS_KEY]: JSON.stringify({ marked: true, blind: 'invalid', unknown: true }),
    });
    expect(FEVER_MUTATORS_KEY).toBe('stc:v1:feverMutators');
    expect(FEVER_MUTATOR_BESTS_KEY).toBe('stc:v1:feverMutatorBests');
    expect(FEVER_EASY_MUTATOR_BESTS_KEY).toBe('stc:v1:feverEasyMutatorBests');
    expect(feverMutatorBestsMode('normal')).toBe('fever');
    expect(feverMutatorBestsMode('easy')).toBe('feverEasy');

    expect(loadMutators('fever', store)).toEqual({ marked: true, blind: false });

    saveMutators('fever', { marked: true, blind: true }, store);
    expect(loadMutators('fever', store)).toEqual({ marked: true, blind: true });

    // Separate bests per Fever difficulty and combo
    expect(recordModeMutatorBest('fever', 'marked', 42, store)).toEqual({ best: 42, isNewBest: true });
    expect(recordModeMutatorBest('feverEasy', 'marked', 88, store)).toEqual({ best: 88, isNewBest: true });
    expect(recordModeMutatorBest('fever', 'marked+blind', 19, store)).toEqual({ best: 19, isNewBest: true });

    expect(getModeMutatorBest('fever', 'marked', store)).toBe(42);
    expect(getModeMutatorBest('feverEasy', 'marked', store)).toBe(88);
    expect(getModeMutatorBest('fever', 'marked+blind', store)).toBe(19);
    expect(getModeMutatorBest('fever', 'blind', store)).toBe(0);
    expect(getModeMutatorBest('classic', 'marked', store)).toBe(0);
  });
});
