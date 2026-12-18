import {
  PROGRESS_KEY,
  loadProgress,
  saveProgress,
  getModeProgress,
  recordStreak,
  recordScore,
} from './localProgress';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    data,
  };
}

const zero = { best: 0, streak: 0, bestStreak: 0 };

describe('local progress storage', () => {
  test('missing storage key loads zeros for every mode', () => {
    const p = loadProgress(memoryStorage());
    expect(p.version).toBe(1);
    expect(p.modes).toEqual({ classic: zero, weenie: zero, fever: zero, feverEasy: zero, journey: zero });
  });

  test('saves and loads round-trip under one versioned key', () => {
    const storage = memoryStorage();
    const p = loadProgress(storage);
    p.modes.classic = { best: 7, streak: 3, bestStreak: 7 };
    expect(saveProgress(p, storage)).toBe(true);
    expect(Object.keys(storage.data)).toEqual([PROGRESS_KEY]);
    expect(PROGRESS_KEY).toBe('stc:v1:progress');
    expect(getModeProgress('classic', storage)).toEqual({ best: 7, streak: 3, bestStreak: 7 });
    expect(getModeProgress('weenie', storage)).toEqual(zero);
  });

  test('recordStreak tracks current streak and keeps the best', () => {
    const storage = memoryStorage();
    recordStreak('weenie', 1, storage);
    recordStreak('weenie', 2, storage);
    expect(getModeProgress('weenie', storage)).toEqual({ best: 2, streak: 2, bestStreak: 2 });
    recordStreak('weenie', 0, storage); // a miss
    expect(getModeProgress('weenie', storage)).toEqual({ best: 2, streak: 0, bestStreak: 2 });
    recordStreak('weenie', 1, storage);
    expect(getModeProgress('weenie', storage)).toEqual({ best: 2, streak: 1, bestStreak: 2 });
    expect(getModeProgress('classic', storage)).toEqual(zero);
  });

  test('recordScore only raises the best', () => {
    const storage = memoryStorage();
    recordScore('fever', 40, storage);
    recordScore('fever', 12, storage);
    expect(getModeProgress('fever', storage).best).toBe(40);
  });

  test('feverEasy and fever bests are kept completely separate', () => {
    const storage = memoryStorage();
    recordScore('fever', 30, storage);
    recordScore('feverEasy', 85, storage);
    expect(getModeProgress('fever', storage).best).toBe(30);
    expect(getModeProgress('feverEasy', storage).best).toBe(85);
    recordScore('fever', 50, storage);
    expect(getModeProgress('fever', storage).best).toBe(50);
    expect(getModeProgress('feverEasy', storage).best).toBe(85);
  });

  test('old saved progress without feverEasy still loads fine', () => {
    const storage = memoryStorage({
      [PROGRESS_KEY]: JSON.stringify({
        version: 1,
        modes: {
          classic: { best: 5, streak: 2, bestStreak: 5 },
          weenie: { best: 8, streak: 0, bestStreak: 8 },
          fever: { best: 44, streak: 0, bestStreak: 0 },
          journey: { best: 120, streak: 0, bestStreak: 0 },
        },
      }),
    });
    const p = loadProgress(storage);
    expect(p.modes.fever).toEqual({ best: 44, streak: 0, bestStreak: 0 });
    expect(p.modes.feverEasy).toEqual(zero);
    expect(p.modes.classic).toEqual({ best: 5, streak: 2, bestStreak: 5 });
  });

  test('unknown modes are ignored', () => {
    const storage = memoryStorage();
    recordScore('nope', 5, storage);
    expect(storage.data[PROGRESS_KEY]).toBeUndefined();
  });

  test.each([
    ['not JSON', '{oops'],
    ['JSON null', 'null'],
    ['a number', '42'],
    ['an array', '[1,2]'],
    ['wrong version', JSON.stringify({ version: 99, modes: { classic: { best: 5 } } })],
    ['no version', JSON.stringify({ modes: { classic: { best: 5 } } })],
  ])('corrupt data (%s) loads as zeros', (_label, raw) => {
    const storage = memoryStorage({ [PROGRESS_KEY]: raw });
    expect(getModeProgress('classic', storage)).toEqual(zero);
    // ...and the next save overwrites it with a valid object
    recordStreak('classic', 2, storage);
    expect(JSON.parse(storage.data[PROGRESS_KEY]).modes.classic).toEqual({ best: 2, streak: 2, bestStreak: 2 });
  });

  test('bad field values are cleaned up', () => {
    const storage = memoryStorage({
      [PROGRESS_KEY]: JSON.stringify({
        version: 1,
        modes: {
          classic: { best: '9', streak: -4, bestStreak: 'abc' },
          weenie: 'garbage',
          fever: { best: 3.7, streak: Infinity },
        },
      }),
    });
    const p = loadProgress(storage);
    expect(p.modes.classic).toEqual({ best: 9, streak: 0, bestStreak: 0 });
    expect(p.modes.weenie).toEqual(zero);
    expect(p.modes.fever).toEqual({ best: 3, streak: 0, bestStreak: 0 });
    expect(p.modes.journey).toEqual(zero);
  });

  test('storage that throws never breaks the game', () => {
    const throwing = {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('quota'); },
    };
    expect(getModeProgress('classic', throwing)).toEqual(zero);
    expect(recordStreak('classic', 3, throwing)).toEqual({ best: 3, streak: 3, bestStreak: 3 });
  });

  test('uses window.localStorage by default', () => {
    window.localStorage.clear();
    recordScore('journey', 8);
    expect(JSON.parse(window.localStorage.getItem(PROGRESS_KEY)).modes.journey.best).toBe(8);
    window.localStorage.clear();
  });
});
