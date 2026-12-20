import {
  DEFAULT_CLASSIC_MUTATORS,
  MARKED_TARGET_POOL,
  OVERCLOCK_SPEED,
  ECHO_WINDOW_DEFAULT,
  ECHO_WINDOW_MARKED,
  normalizeMutators,
  hasActiveMutators,
  getMutatorComboKey,
  getActiveMutatorLabels,
  pickNextMarkedTarget,
  formatTargetCs,
  getClockSpeedScale,
  scaleClockMs,
  isEchoHidden,
} from './classicMutators';
import {
  CLASSIC_MUTATORS_KEY,
  CLASSIC_MUTATOR_BESTS_KEY,
  loadClassicMutators,
  saveClassicMutators,
  getMutatorBest,
  recordMutatorBest,
} from '../lib/classicMutatorsStorage';
import { isStopSuccess } from '../utils/formatTime';
import { formatPressOffset, getPressOffset } from '../utils/pressOffset';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    data,
  };
}

describe('Marked Target pure helpers', () => {
  test('pool contains readable non-:00 centisecond targets', () => {
    expect(MARKED_TARGET_POOL.length).toBeGreaterThanOrEqual(4);
    MARKED_TARGET_POOL.forEach((cs) => {
      expect(cs).toBeGreaterThanOrEqual(10);
      expect(cs).toBeLessThanOrEqual(90);
      expect(cs).not.toBe(0);
    });
  });

  test('pickNextMarkedTarget never repeats the previous target', () => {
    let prev = null;
    for (let i = 0; i < 40; i += 1) {
      const next = pickNextMarkedTarget(prev, () => (i % 7) / 7);
      expect(MARKED_TARGET_POOL).toContain(next);
      expect(next).not.toBe(prev);
      prev = next;
    }
  });

  test('isStopSuccess scores exact target centisecond and misses :00 / adjacent', () => {
    expect(isStopSuccess(2250, 'classic', { targetCs: 25 })).toBe(true);
    expect(isStopSuccess(2259, 'classic', { targetCs: 25 })).toBe(true);
    expect(isStopSuccess(2249, 'classic', { targetCs: 25 })).toBe(false);
    expect(isStopSuccess(2260, 'classic', { targetCs: 25 })).toBe(false);
    expect(isStopSuccess(2000, 'classic', { targetCs: 25 })).toBe(false);
    // Vanilla Classic unchanged
    expect(isStopSuccess(2000, 'classic')).toBe(true);
    expect(isStopSuccess(2250, 'classic')).toBe(false);
  });

  test('pressOffset measures early / late / perfect relative to targetCs', () => {
    expect(formatPressOffset(2250, 25)).toBe('Perfect');
    expect(getPressOffset(2250, 25)).toEqual({ kind: 'perfect', centiseconds: 0 });
    expect(formatPressOffset(2280, 25)).toBe('Late by 0.03s');
    expect(formatPressOffset(2220, 25)).toBe('Early by 0.03s');
    // Wrap-around across :00 boundary
    expect(formatPressOffset(1990, 25)).toBe('Early by 0.26s');
    expect(formatPressOffset(2740, 25)).toBe('Late by 0.49s');
    expect(formatPressOffset(2750, 25)).toBe('Early by 0.50s');
  });

  test('formatTargetCs pads single-digit centiseconds', () => {
    expect(formatTargetCs(0)).toBe(':00');
    expect(formatTargetCs(5)).toBe(':05');
    expect(formatTargetCs(25)).toBe(':25');
  });
});

describe('Overclock pure helpers', () => {
  test('scales real elapsed time by 1.25x when enabled and 1x when disabled', () => {
    expect(getClockSpeedScale(DEFAULT_CLASSIC_MUTATORS)).toBe(1);
    expect(getClockSpeedScale({ overclock: true })).toBe(OVERCLOCK_SPEED);
    expect(OVERCLOCK_SPEED).toBe(1.25);

    // 800ms real -> 1000ms clock (:00) scores
    const scaledHit = scaleClockMs(800, OVERCLOCK_SPEED);
    expect(scaledHit).toBe(1000);
    expect(isStopSuccess(scaledHit, 'classic')).toBe(true);

    // 1000ms real (would score at 1x) -> 1250ms clock (:25) misses vanilla :00
    const scaledMiss = scaleClockMs(1000, OVERCLOCK_SPEED);
    expect(scaledMiss).toBe(1250);
    expect(isStopSuccess(scaledMiss, 'classic')).toBe(false);
  });
});

describe('Echo visibility phase (pure helper)', () => {
  test('always visible when Echo is off or timer is not running', () => {
    expect(isEchoHidden(1500, { echo: false, running: true })).toBe(false);
    expect(isEchoHidden(1500, { echo: true, running: false })).toBe(false);
  });

  test('standard Echo dims across :35–:80 and reappears before :00', () => {
    const { startCs, endCs } = ECHO_WINDOW_DEFAULT;
    expect(startCs).toBe(35);
    expect(endCs).toBe(80);

    expect(isEchoHidden(1000, { echo: true, running: true })).toBe(false); // :00
    expect(isEchoHidden(1340, { echo: true, running: true })).toBe(false); // :34
    expect(isEchoHidden(1350, { echo: true, running: true })).toBe(true); // :35
    expect(isEchoHidden(1550, { echo: true, running: true })).toBe(true); // :55
    expect(isEchoHidden(1809, { echo: true, running: true })).toBe(true); // :80
    expect(isEchoHidden(1810, { echo: true, running: true })).toBe(false); // :81
    expect(isEchoHidden(1990, { echo: true, running: true })).toBe(false); // :99
  });

  test('Echo with Marked Target shifts/shrinks window so digits reappear well before earliest target', () => {
    const earliestTarget = Math.min(...MARKED_TARGET_POOL);
    expect(ECHO_WINDOW_MARKED.endCs).toBeLessThan(earliestTarget);

    expect(isEchoHidden(1050, { echo: true, running: true, marked: true })).toBe(false); // :05
    expect(isEchoHidden(1100, { echo: true, running: true, marked: true })).toBe(true); // :10
    expect(isEchoHidden(1180, { echo: true, running: true, marked: true })).toBe(true); // :18
    expect(isEchoHidden(1190, { echo: true, running: true, marked: true })).toBe(false); // :19
    expect(isEchoHidden(1000 + earliestTarget * 10, { echo: true, running: true, marked: true })).toBe(false);
  });

  test('uses displayed clock time so it aligns with Overclock scaling', () => {
    // Real 400ms * 1.25 = 500ms displayed (:50 -> hidden in standard Echo)
    expect(isEchoHidden(scaleClockMs(400, OVERCLOCK_SPEED), { echo: true, running: true })).toBe(true);
    // Real 700ms * 1.25 = 875ms displayed (:87 -> visible before :00)
    expect(isEchoHidden(scaleClockMs(700, OVERCLOCK_SPEED), { echo: true, running: true })).toBe(false);
  });
});

describe('Mutator combo keys and localStorage persistence', () => {
  test('canonical combo keys and labels stay deterministic regardless of field order', () => {
    expect(hasActiveMutators(DEFAULT_CLASSIC_MUTATORS)).toBe(false);
    expect(getMutatorComboKey(DEFAULT_CLASSIC_MUTATORS)).toBe('');
    expect(getMutatorComboKey({ echo: true, marked: true })).toBe('marked+echo');
    expect(getMutatorComboKey({ overclock: true, marked: true })).toBe('marked+overclock');
    expect(getMutatorComboKey({ marked: true, overclock: true, echo: true })).toBe('marked+overclock+echo');
    expect(getActiveMutatorLabels({ marked: true, overclock: true, echo: false })).toEqual([
      'Marked Target',
      'Overclock',
    ]);
  });

  test('toggles default to all off, persist under stc:v1:classicMutators, and survive corrupt data', () => {
    const store = memoryStorage();
    expect(CLASSIC_MUTATORS_KEY).toBe('stc:v1:classicMutators');
    expect(loadClassicMutators(store)).toEqual(DEFAULT_CLASSIC_MUTATORS);

    saveClassicMutators({ marked: true, overclock: true, echo: false }, store);
    expect(loadClassicMutators(store)).toEqual({ marked: true, overclock: true, echo: false });

    const corrupt = memoryStorage({ [CLASSIC_MUTATORS_KEY]: '{not-json' });
    expect(loadClassicMutators(corrupt)).toEqual(DEFAULT_CLASSIC_MUTATORS);
    expect(normalizeMutators(null)).toEqual(DEFAULT_CLASSIC_MUTATORS);
  });

  test('per-combo bests persist separately and never overwrite higher records', () => {
    const store = memoryStorage();
    expect(CLASSIC_MUTATOR_BESTS_KEY).toBe('stc:v1:classicMutatorBests');
    expect(getMutatorBest('marked+overclock', store)).toBe(0);

    expect(recordMutatorBest('marked+overclock', 4, store)).toEqual({ best: 4, isNewBest: true });
    expect(recordMutatorBest('marked+overclock', 2, store)).toEqual({ best: 4, isNewBest: false });
    expect(recordMutatorBest('marked+overclock', 6, store)).toEqual({ best: 6, isNewBest: true });
    expect(recordMutatorBest('echo', 3, store)).toEqual({ best: 3, isNewBest: true });

    expect(getMutatorBest('marked+overclock', store)).toBe(6);
    expect(getMutatorBest('echo', store)).toBe(3);
    expect(getMutatorBest('marked', store)).toBe(0);
    // Invalid / vanilla empty key ignored
    expect(recordMutatorBest('', 10, store)).toEqual({ best: 0, isNewBest: false });
    expect(recordMutatorBest('unknown', 10, store)).toEqual({ best: 0, isNewBest: false });
  });
});
