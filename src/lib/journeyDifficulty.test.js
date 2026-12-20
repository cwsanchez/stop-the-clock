import {
  JOURNEY_DIFFICULTY_KEY,
  normalizeJourneyDifficulty,
  readJourneyDifficulty,
  writeJourneyDifficulty,
} from './journeyDifficulty';

beforeEach(() => localStorage.clear());

describe('journeyDifficulty storage', () => {
  test('uses the stc:v1 key convention', () => {
    expect(JOURNEY_DIFFICULTY_KEY).toBe('stc:v1:journeyDifficulty');
  });

  test('round-trips every valid difficulty', () => {
    ['easy', 'normal', 'insanity'].forEach((key) => {
      writeJourneyDifficulty(key);
      expect(localStorage.getItem(JOURNEY_DIFFICULTY_KEY)).toBe(key);
      expect(readJourneyDifficulty()).toBe(key);
    });
  });

  test('missing, removed or junk values read as Normal', () => {
    expect(readJourneyDifficulty()).toBe('normal');
    ['weenieJr', 'EASY', '', '{"x":1}', 'null'].forEach((raw) => {
      localStorage.setItem(JOURNEY_DIFFICULTY_KEY, raw);
      expect(readJourneyDifficulty()).toBe('normal');
    });
    expect(normalizeJourneyDifficulty(undefined)).toBe('normal');
  });

  test('never writes an invalid value', () => {
    writeJourneyDifficulty('nope');
    expect(localStorage.getItem(JOURNEY_DIFFICULTY_KEY)).toBe('normal');
  });

  test('storage that throws falls back to Normal and never crashes', () => {
    const broken = {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('quota'); },
    };
    expect(readJourneyDifficulty(broken)).toBe('normal');
    expect(() => writeJourneyDifficulty('easy', broken)).not.toThrow();
  });
});

describe('useJourneyStore remembers the chosen difficulty', () => {
  // A fresh store module = a page reload.
  function loadStore() {
    let store;
    jest.isolateModules(() => {
      // eslint-disable-next-line global-require
      store = require('../stores/useJourneyStore').default;
    });
    return store;
  }

  test('a pick survives a reload', () => {
    loadStore().getState().setDifficulty('insanity');
    expect(localStorage.getItem(JOURNEY_DIFFICULTY_KEY)).toBe('insanity');
    expect(loadStore().getState().difficulty).toBe('insanity');
  });

  test('an invalid saved value loads as Normal', () => {
    localStorage.setItem(JOURNEY_DIFFICULTY_KEY, 'weenieJr');
    expect(loadStore().getState().difficulty).toBe('normal');
  });

  test('resetJourney (menu / mode switch) keeps the saved pick', () => {
    const store = loadStore();
    store.getState().setDifficulty('easy');
    store.getState().startJourney(0);
    store.getState().resetJourney();
    expect(store.getState().difficulty).toBe('easy');
  });

  test('a Daily Challenge run uses its own difficulty without overwriting the saved pick', () => {
    const store = loadStore();
    store.getState().setDifficulty('easy');
    store.getState().startJourney(0, { daily: { seed: 1, mutators: { difficulty: 'insanity' } } });
    expect(store.getState().difficulty).toBe('insanity');
    expect(localStorage.getItem(JOURNEY_DIFFICULTY_KEY)).toBe('easy');
    store.getState().resetJourney();
    expect(store.getState().difficulty).toBe('easy');
  });
});
