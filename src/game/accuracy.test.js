import {
  pressEntry, offsetEntry, appendEntry, binOffsets, histogramBins, summarizeOffsets, emojiGrid,
  MAX_LOGGED_PRESSES, EMOJI_GRID_MAX,
} from './accuracy';

describe('pressEntry: signed offset of a judged press', () => {
  test('a stop on :00 is perfect, 0 ms', () => {
    expect(pressEntry(3000, { hit: true })).toEqual({ ms: 0, cs: 0, hit: true, perfect: true });
    expect(pressEntry(3009, { hit: true })).toEqual({ ms: 0, cs: 0, hit: true, perfect: true });
  });

  test('early is negative and late positive, in the centiseconds the clock shows', () => {
    // 02:98 reads "Early by 0.02s"; 03:01 reads "Late by 0.01s".
    expect(pressEntry(2985, { hit: false })).toEqual({ ms: -15, cs: -2, hit: false, perfect: false });
    expect(pressEntry(2999, { hit: false })).toMatchObject({ ms: -1, cs: -1 });
    expect(pressEntry(3010, { hit: true })).toMatchObject({ ms: 1, cs: 1 });
    expect(pressEntry(3049, { hit: true })).toMatchObject({ ms: 40, cs: 4 });
  });

  test('a .50 target (Phantom Lord) measures from .50', () => {
    expect(pressEntry(3500, { hit: true, targetCs: 50 })).toMatchObject({ ms: 0, perfect: true });
    expect(pressEntry(3480, { hit: true, targetCs: 50 })).toMatchObject({ cs: -2 });
  });

  test('offsetEntry takes judgePress offsetMs, and ignores a missing one', () => {
    expect(offsetEntry(-25, true)).toEqual(pressEntry(2975, { hit: true }));
    expect(offsetEntry(undefined, true)).toBeNull();
  });
});

test('appendEntry never mutates and keeps the newest MAX_LOGGED_PRESSES', () => {
  const a = [];
  const b = appendEntry(a, offsetEntry(0, true));
  expect(a).toEqual([]);
  expect(b).toHaveLength(1);
  let list = [];
  for (let i = 0; i < MAX_LOGGED_PRESSES + 5; i += 1) list = appendEntry(list, offsetEntry(i % 400, true));
  expect(list).toHaveLength(MAX_LOGGED_PRESSES);
});

describe('histogram', () => {
  test('bins run early (left) → :00 → late (right), symmetric', () => {
    const bins = histogramBins();
    expect(bins).toHaveLength(13);
    expect(bins[0]).toMatchObject({ side: 'early', min: 11, max: Infinity });
    expect(bins[6]).toMatchObject({ side: 'perfect' });
    expect(bins[12]).toMatchObject({ side: 'late', min: 11, max: Infinity });
    expect(bins.map((b) => b.label)[5]).toBe('1–2 cs early');
    expect(bins.map((b) => b.label)[7]).toBe('1–2 cs late');
  });

  test('counts each press in exactly one bin', () => {
    const entries = [0, 0, -15, -5, 12, 45, 300, -300].map((ms) => offsetEntry(ms, true));
    // raw offsets: perfect ×2, -2cs, -1cs, +1cs, +4cs, +30cs, -30cs
    const bins = binOffsets(entries);
    const count = (key) => bins.find((b) => b.key === key).count;
    expect(count('perfect')).toBe(2);
    expect(count('early-1')).toBe(2);
    expect(count('late-1')).toBe(1);
    expect(count('late-3')).toBe(1);
    expect(count('late-far')).toBe(1);
    expect(count('early-far')).toBe(1);
    expect(bins.reduce((s, b) => s + b.count, 0)).toBe(entries.length);
  });

  test('no presses: every bin is empty', () => {
    expect(binOffsets([]).every((b) => b.count === 0)).toBe(true);
  });
});

describe('summarizeOffsets', () => {
  test('average offset and perfect count', () => {
    const entries = [offsetEntry(0, true), offsetEntry(27, true), offsetEntry(45, true), offsetEntry(0, true)];
    // ms: 0, 18, 36, 0 → avg 13.5 → 14 ms late
    expect(summarizeOffsets(entries)).toEqual({
      count: 4, hits: 4, perfect: 2, avgMs: 14, text: 'avg 14 ms late · 2 of 4 perfect',
    });
  });

  test('early and on-time wording', () => {
    expect(summarizeOffsets([offsetEntry(-20, false)]).text).toBe('avg 20 ms early · 0 of 1 perfect');
    expect(summarizeOffsets([offsetEntry(5, true)]).text).toBe('avg on time · 1 of 1 perfect');
  });

  test('empty', () => {
    expect(summarizeOffsets([])).toMatchObject({ count: 0, text: 'No presses' });
  });
});

describe('emojiGrid', () => {
  test('🟩 perfect, 🟨 hit off :00, 🟥 miss, in order', () => {
    expect(emojiGrid([offsetEntry(0, true), offsetEntry(30, true), offsetEntry(-200, false)])).toBe('🟩🟨🟥');
  });

  test('long runs keep the last presses after "…"', () => {
    const list = Array.from({ length: EMOJI_GRID_MAX + 3 }, () => offsetEntry(0, true));
    list.push(offsetEntry(100, false));
    const grid = emojiGrid(list);
    expect(grid.startsWith('…')).toBe(true);
    expect(Array.from(grid.slice(1).matchAll(/🟩|🟥/gu))).toHaveLength(EMOJI_GRID_MAX);
    expect(grid.endsWith('🟥')).toBe(true);
  });
});
