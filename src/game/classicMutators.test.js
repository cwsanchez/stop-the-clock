import {
  CLASSIC_MUTATORS,
  DEFAULT_CLASSIC_MUTATORS,
  MARKED_TARGET_POOL,
  BLIND_FINISH_LEAD_CS,
  BLIND_FINISH_GRACE_MS,
  normalizeMutators,
  hasActiveMutators,
  getMutatorComboKey,
  getActiveMutatorLabels,
  pickNextMarkedTarget,
  formatTargetCs,
  isBlindFinishHidden,
} from './classicMutators';
import {
  CLASSIC_MUTATORS_KEY,
  WEENIE_MUTATORS_KEY,
  CLASSIC_MUTATOR_BESTS_KEY,
  WEENIE_MUTATOR_BESTS_KEY,
  loadClassicMutators,
  saveClassicMutators,
  loadMutators,
  saveMutators,
  loadModeMutatorBests,
  getMutatorBest,
  recordMutatorBest,
  getModeMutatorBest,
  recordModeMutatorBest,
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

  test('isStopSuccess applies Weenie forgiving window (±5 cs normal, ±10 cs Extra easy) around targetCs with mod-100 wrap', () => {
    // Normal Weenie (±5 cs) around :50
    expect(isStopSuccess(2500, 'weenie', { targetCs: 50 })).toBe(true);
    expect(isStopSuccess(2540, 'weenie', { targetCs: 50 })).toBe(true); // :54 hits
    expect(isStopSuccess(2550, 'weenie', { targetCs: 50 })).toBe(true); // :55 hits
    expect(isStopSuccess(2450, 'weenie', { targetCs: 50 })).toBe(true); // :45 hits
    expect(isStopSuccess(2560, 'weenie', { targetCs: 50 })).toBe(false); // :56 misses
    expect(isStopSuccess(2440, 'weenie', { targetCs: 50 })).toBe(false); // :44 misses

    // Mod-100 wrap-around (target :98 -> :02/:03 hit, :04 misses; target :02 -> :97/:98 hit, :96 misses)
    expect(isStopSuccess(2020, 'weenie', { targetCs: 98 })).toBe(true);
    expect(isStopSuccess(2030, 'weenie', { targetCs: 98 })).toBe(true);
    expect(isStopSuccess(2040, 'weenie', { targetCs: 98 })).toBe(false);
    expect(isStopSuccess(1930, 'weenie', { targetCs: 98 })).toBe(true);
    expect(isStopSuccess(1920, 'weenie', { targetCs: 98 })).toBe(false);
    expect(isStopSuccess(1980, 'weenie', { targetCs: 2 })).toBe(true);
    expect(isStopSuccess(1970, 'weenie', { targetCs: 2 })).toBe(true);
    expect(isStopSuccess(1960, 'weenie', { targetCs: 2 })).toBe(false);

    // Extra easy Weenie (±10 cs) around :50 and wrap-around at :95
    expect(isStopSuccess(2600, 'weenie', { extraEasy: true, targetCs: 50 })).toBe(true);
    expect(isStopSuccess(2400, 'weenie', { extraEasy: true, targetCs: 50 })).toBe(true);
    expect(isStopSuccess(2610, 'weenie', { extraEasy: true, targetCs: 50 })).toBe(false);
    expect(isStopSuccess(2050, 'weenie', { extraEasy: true, targetCs: 95 })).toBe(true);
    expect(isStopSuccess(2060, 'weenie', { extraEasy: true, targetCs: 95 })).toBe(false);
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

describe('Blind Finish visibility (pure helper)', () => {
  test('always visible when Blind Finish is off or timer is not running', () => {
    expect(isBlindFinishHidden(1800, { blind: false, running: true })).toBe(false);
    expect(isBlindFinishHidden(1800, { blind: true, running: false })).toBe(false);
  });

  test('target :00 (Marked Target OFF) hides :65–:99 and shows :00–:64', () => {
    expect(BLIND_FINISH_LEAD_CS).toBe(35);
    expect(isBlindFinishHidden(1000, { blind: true, running: true, targetCs: 0 })).toBe(false); // :00
    expect(isBlindFinishHidden(1649, { blind: true, running: true, targetCs: 0 })).toBe(false); // :64
    expect(isBlindFinishHidden(1650, { blind: true, running: true, targetCs: 0 })).toBe(true); // :65
    expect(isBlindFinishHidden(1800, { blind: true, running: true, targetCs: 0 })).toBe(true); // :80
    expect(isBlindFinishHidden(1999, { blind: true, running: true, targetCs: 0 })).toBe(true); // :99
    expect(isBlindFinishHidden(2000, { blind: true, running: true, targetCs: 0 })).toBe(false); // :00
  });

  test('Marked Target ON hides the 35 cs immediately preceding target T mod 100 (including :25 wrap)', () => {
    // T = 25 -> hidden :90–:99 and :00–:24; visible :25–:89
    expect(isBlindFinishHidden(899, { blind: true, running: true, targetCs: 25 })).toBe(false); // :89
    expect(isBlindFinishHidden(900, { blind: true, running: true, targetCs: 25 })).toBe(true); // :90
    expect(isBlindFinishHidden(999, { blind: true, running: true, targetCs: 25 })).toBe(true); // :99
    expect(isBlindFinishHidden(1000, { blind: true, running: true, targetCs: 25 })).toBe(true); // :00
    expect(isBlindFinishHidden(1249, { blind: true, running: true, targetCs: 25 })).toBe(true); // :24
    expect(isBlindFinishHidden(1250, { blind: true, running: true, targetCs: 25 })).toBe(false); // :25

    // T = 33 -> hidden :98–:99 and :00–:32; visible :33–:97
    expect(isBlindFinishHidden(979, { blind: true, running: true, targetCs: 33 })).toBe(false); // :97
    expect(isBlindFinishHidden(980, { blind: true, running: true, targetCs: 33 })).toBe(true); // :98
    expect(isBlindFinishHidden(1000, { blind: true, running: true, targetCs: 33 })).toBe(true); // :00
    expect(isBlindFinishHidden(1329, { blind: true, running: true, targetCs: 33 })).toBe(true); // :32
    expect(isBlindFinishHidden(1330, { blind: true, running: true, targetCs: 33 })).toBe(false); // :33

    // T = 50 -> hidden :15–:49; visible :50–:14
    expect(isBlindFinishHidden(1149, { blind: true, running: true, targetCs: 50 })).toBe(false); // :14
    expect(isBlindFinishHidden(1150, { blind: true, running: true, targetCs: 50 })).toBe(true); // :15
    expect(isBlindFinishHidden(1499, { blind: true, running: true, targetCs: 50 })).toBe(true); // :49
    expect(isBlindFinishHidden(1500, { blind: true, running: true, targetCs: 50 })).toBe(false); // :50

    // T = 75 -> hidden :40–:74; visible :75–:39
    expect(isBlindFinishHidden(1399, { blind: true, running: true, targetCs: 75 })).toBe(false); // :39
    expect(isBlindFinishHidden(1400, { blind: true, running: true, targetCs: 75 })).toBe(true); // :40
    expect(isBlindFinishHidden(1749, { blind: true, running: true, targetCs: 75 })).toBe(true); // :74
    expect(isBlindFinishHidden(1750, { blind: true, running: true, targetCs: 75 })).toBe(false); // :75
  });

  test('elapsedMs < 200 grace keeps centiseconds visible at start even when T = 25', () => {
    expect(BLIND_FINISH_GRACE_MS).toBe(200);
    expect(isBlindFinishHidden(0, { blind: true, running: true, targetCs: 25 })).toBe(false);
    expect(isBlindFinishHidden(100, { blind: true, running: true, targetCs: 25 })).toBe(false);
    expect(isBlindFinishHidden(199, { blind: true, running: true, targetCs: 25 })).toBe(false);
    // At 200 ms (:20), grace has elapsed and :20 is 5 cs before :25 -> hidden
    expect(isBlindFinishHidden(200, { blind: true, running: true, targetCs: 25 })).toBe(true);
    expect(isBlindFinishHidden(249, { blind: true, running: true, targetCs: 25 })).toBe(true);
    expect(isBlindFinishHidden(250, { blind: true, running: true, targetCs: 25 })).toBe(false);
  });
});

describe('Mutator combo keys and localStorage persistence', () => {
  test('exactly two mutators exist and combo keys/labels stay deterministic', () => {
    expect(CLASSIC_MUTATORS.map((m) => m.key)).toEqual(['marked', 'blind']);
    expect(hasActiveMutators(DEFAULT_CLASSIC_MUTATORS)).toBe(false);
    expect(getMutatorComboKey(DEFAULT_CLASSIC_MUTATORS)).toBe('');
    expect(getMutatorComboKey({ blind: true, marked: true })).toBe('marked+blind');
    expect(getMutatorComboKey({ blind: true })).toBe('blind');
    expect(getActiveMutatorLabels({ marked: true, blind: true })).toEqual([
      'Marked Target',
      'Blind Finish',
    ]);
  });

  test('toggles default to all off, persist under stc:v1:classicMutators, and survive corrupt data', () => {
    const store = memoryStorage();
    expect(CLASSIC_MUTATORS_KEY).toBe('stc:v1:classicMutators');
    expect(loadClassicMutators(store)).toEqual(DEFAULT_CLASSIC_MUTATORS);

    saveClassicMutators({ marked: true, blind: false }, store);
    expect(loadClassicMutators(store)).toEqual({ marked: true, blind: false });

    const corrupt = memoryStorage({ [CLASSIC_MUTATORS_KEY]: '{not-json' });
    expect(loadClassicMutators(corrupt)).toEqual(DEFAULT_CLASSIC_MUTATORS);
    expect(normalizeMutators(null)).toEqual(DEFAULT_CLASSIC_MUTATORS);
  });

  test('stale legacy keys in toggle and bests storage are ignored gracefully while preserving marked', () => {
    const store = memoryStorage({
      [CLASSIC_MUTATORS_KEY]: JSON.stringify({ marked: true, overclock: true, echo: true }),
      [WEENIE_MUTATORS_KEY]: JSON.stringify({ marked: false, overclock: true, echo: true }),
      [CLASSIC_MUTATOR_BESTS_KEY]: JSON.stringify({
        version: 1,
        combos: {
          marked: 7,
          overclock: 9,
          echo: 3,
          'marked+overclock': 4,
          'marked+echo': 5,
          'overclock+echo': 2,
          'marked+overclock+echo': 1,
        },
      }),
      [WEENIE_MUTATOR_BESTS_KEY]: JSON.stringify({
        version: 1,
        combos: {
          marked: 11,
          overclock: 8,
          echo: 6,
        },
      }),
    });

    expect(loadMutators('classic', store)).toEqual({ marked: true, blind: false });
    expect(loadMutators('weenie', store)).toEqual({ marked: false, blind: false });

    expect(loadModeMutatorBests('classic', store)).toEqual({ version: 1, combos: { marked: 7 } });
    expect(loadModeMutatorBests('weenie', store)).toEqual({ version: 1, combos: { marked: 11 } });
    expect(getModeMutatorBest('classic', 'marked', store)).toBe(7);
    expect(getModeMutatorBest('weenie', 'marked', store)).toBe(11);
    expect(getModeMutatorBest('classic', 'overclock', store)).toBe(0);
    expect(getModeMutatorBest('classic', 'echo', store)).toBe(0);
    expect(getModeMutatorBest('classic', 'blind', store)).toBe(0);
  });

  test('per-combo bests persist separately and never overwrite higher records', () => {
    const store = memoryStorage();
    expect(CLASSIC_MUTATOR_BESTS_KEY).toBe('stc:v1:classicMutatorBests');
    expect(getMutatorBest('marked+blind', store)).toBe(0);

    expect(recordMutatorBest('marked+blind', 4, store)).toEqual({ best: 4, isNewBest: true });
    expect(recordMutatorBest('marked+blind', 2, store)).toEqual({ best: 4, isNewBest: false });
    expect(recordMutatorBest('marked+blind', 6, store)).toEqual({ best: 6, isNewBest: true });
    expect(recordMutatorBest('blind', 3, store)).toEqual({ best: 3, isNewBest: true });

    expect(getMutatorBest('marked+blind', store)).toBe(6);
    expect(getMutatorBest('blind', store)).toBe(3);
    expect(getMutatorBest('marked', store)).toBe(0);
    // Invalid / vanilla empty key ignored
    expect(recordMutatorBest('', 10, store)).toEqual({ best: 0, isNewBest: false });
    expect(recordMutatorBest('unknown', 10, store)).toEqual({ best: 0, isNewBest: false });
  });

  test('Classic and Weenie toggles and combo bests are isolated by mode and preserve existing classic bests', () => {
    const store = memoryStorage({
      [CLASSIC_MUTATOR_BESTS_KEY]: JSON.stringify({ version: 1, combos: { marked: 7 } }),
    });
    expect(WEENIE_MUTATORS_KEY).toBe('stc:v1:weenieMutators');
    expect(WEENIE_MUTATOR_BESTS_KEY).toBe('stc:v1:weenieMutatorBests');

    // Pre-existing Classic mutator best is still read
    expect(getModeMutatorBest('classic', 'marked', store)).toBe(7);
    expect(getModeMutatorBest('weenie', 'marked', store)).toBe(0);

    // Recording a Weenie combo best does not overwrite Classic's combo best
    expect(recordModeMutatorBest('weenie', 'marked', 12, store)).toEqual({ best: 12, isNewBest: true });
    expect(getModeMutatorBest('classic', 'marked', store)).toBe(7);
    expect(getModeMutatorBest('weenie', 'marked', store)).toBe(12);

    // Toggles persist separately per mode
    saveMutators('classic', { marked: true, blind: false }, store);
    saveMutators('weenie', { marked: false, blind: true }, store);
    expect(loadMutators('classic', store)).toEqual({ marked: true, blind: false });
    expect(loadMutators('weenie', store)).toEqual({ marked: false, blind: true });
  });
});
