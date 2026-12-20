import { SETTINGS_KEY, DEFAULT_SETTINGS, readSettings, normalizeStartGapMs } from './useSettingsStore';

// A fresh store module, as on a page load, reading whatever is stored now.
function loadStore() {
  let store;
  jest.isolateModules(() => {
    store = require('./useSettingsStore').default;
  });
  return store;
}

const stored = () => JSON.parse(localStorage.getItem(SETTINGS_KEY));

beforeEach(() => {
  localStorage.clear();
});

test('defaults when nothing is stored', () => {
  expect(readSettings()).toEqual(DEFAULT_SETTINGS);
  const s = loadStore().getState();
  expect(s.muted).toBe(false);
  expect(s.weenieExtraEasy).toBe(false);
  expect(s.weenieStartGapMs).toBe(0);
  expect(s.feverDifficulty).toBe('normal');
});

test('each setting survives a reload', () => {
  const store = loadStore();
  store.getState().setWeenieExtraEasy(true);
  store.getState().setWeenieStartGapMs(2500);
  store.getState().setMuted(true);
  store.getState().setFeverDifficulty('easy');
  const again = loadStore().getState();
  expect(again.weenieExtraEasy).toBe(true);
  expect(again.weenieStartGapMs).toBe(2500);
  expect(again.muted).toBe(true);
  expect(again.feverDifficulty).toBe('easy');
});

test('saving one setting keeps the others', () => {
  const store = loadStore();
  store.getState().setWeenieExtraEasy(true);
  store.getState().setWeenieStartGapMs(1500);
  store.getState().toggleMuted();
  expect(stored()).toEqual({ weenieExtraEasy: true, weenieStartGapMs: 1500, muted: true });
  store.getState().toggleMuted();
  store.getState().setWeenieExtraEasy(false);
  expect(stored()).toEqual({ weenieExtraEasy: false, weenieStartGapMs: 1500, muted: false });
});

test('muting alone still stores just { muted }', () => {
  loadStore().getState().setMuted(true);
  expect(stored()).toEqual({ muted: true });
});

test('bad stored values fall back to defaults, one by one', () => {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({
    muted: true, weenieExtraEasy: 'yes', weenieStartGapMs: 99999, feverDifficulty: 'insanity',
  }));
  expect(readSettings()).toEqual({
    muted: true, musicMuted: false, weenieExtraEasy: false, weenieStartGapMs: 0, feverDifficulty: 'normal',
  });

  ['hard', true, 123, null, ''].forEach((v) => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ feverDifficulty: v }));
    expect(readSettings().feverDifficulty).toBe('normal');
  });
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ feverDifficulty: 'easy' }));
  expect(readSettings().feverDifficulty).toBe('easy');

  [-500, 1234, '2000', null, NaN, 5500].forEach((v) => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ weenieStartGapMs: v }));
    expect(readSettings().weenieStartGapMs).toBe(0);
  });
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ weenieStartGapMs: 5000 }));
  expect(readSettings().weenieStartGapMs).toBe(5000);
});

test('unparsable or non-object storage gives defaults', () => {
  ['{not json', '[1,2]', '"str"', '42', 'null'].forEach((raw) => {
    localStorage.setItem(SETTINGS_KEY, raw);
    expect(readSettings()).toEqual(DEFAULT_SETTINGS);
  });
  // …and saving afterwards still works.
  localStorage.setItem(SETTINGS_KEY, '{not json');
  loadStore().getState().setWeenieExtraEasy(true);
  expect(stored()).toEqual({ weenieExtraEasy: true });
});

test('the gap setter only accepts slider values', () => {
  const store = loadStore();
  store.getState().setWeenieStartGapMs(3000);
  expect(store.getState().weenieStartGapMs).toBe(3000);
  store.getState().setWeenieStartGapMs(750);
  expect(store.getState().weenieStartGapMs).toBe(0);
  expect(normalizeStartGapMs(500)).toBe(500);
  expect(normalizeStartGapMs(undefined)).toBe(0);
});

test('feverDifficulty setter normalizes invalid values to normal', () => {
  const store = loadStore();
  store.getState().setFeverDifficulty('easy');
  expect(store.getState().feverDifficulty).toBe('easy');
  expect(stored()).toEqual({ feverDifficulty: 'easy' });
  store.getState().setFeverDifficulty('bogus');
  expect(store.getState().feverDifficulty).toBe('normal');
  expect(stored()).toEqual({ feverDifficulty: 'normal' });
});

test('music defaults on, persists on its own and is independent of SFX mute', () => {
  const store = loadStore();
  expect(store.getState().musicMuted).toBe(false);
  store.getState().toggleMusicMuted();
  expect(store.getState().musicMuted).toBe(true);
  expect(store.getState().muted).toBe(false);
  expect(stored()).toEqual({ musicMuted: true });
  store.getState().setMuted(true);
  expect(stored()).toEqual({ musicMuted: true, muted: true });
  const again = loadStore().getState();
  expect(again.musicMuted).toBe(true);
  expect(again.muted).toBe(true);
  again.setMusicMuted(false);
  expect(stored()).toEqual({ musicMuted: false, muted: true });
});

test('older saves without musicMuted keep music on', () => {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ muted: true, weenieStartGapMs: 1000 }));
  expect(readSettings().musicMuted).toBe(false);
  ['yes', 1, null].forEach((v) => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ musicMuted: v }));
    expect(readSettings().musicMuted).toBe(false);
  });
});
