import { formatPressOffset, getPressOffset } from './pressOffset';

// ms value whose centiseconds digit is `cs`, inside second 3.
const at = (cs, seconds = 3) => seconds * 1000 + cs * 10;

describe('press offset readout', () => {
  test('exactly on :00 is Perfect', () => {
    expect(formatPressOffset(at(0))).toBe('Perfect');
    expect(formatPressOffset(at(0) + 9.9)).toBe('Perfect'); // same centisecond
    expect(getPressOffset(at(0))).toEqual({ kind: 'perfect', centiseconds: 0 });
  });

  test('after :00 is late', () => {
    expect(formatPressOffset(at(1))).toBe('Late by 0.01s');
    expect(formatPressOffset(at(2) + 4)).toBe('Late by 0.02s');
    expect(formatPressOffset(at(49))).toBe('Late by 0.49s');
  });

  test('before :00 is early', () => {
    expect(formatPressOffset(at(99))).toBe('Early by 0.01s');
    expect(formatPressOffset(at(97))).toBe('Early by 0.03s');
    expect(formatPressOffset(at(50))).toBe('Early by 0.50s');
  });

  test('matches the frozen clock digits, including minute rollover', () => {
    expect(formatPressOffset(59 * 1000 + 980)).toBe('Early by 0.02s');
    expect(formatPressOffset(60 * 1000 + 30)).toBe('Late by 0.03s');
  });

  test('bad input reads as zero rather than NaN', () => {
    expect(formatPressOffset(undefined)).toBe('Perfect');
    expect(formatPressOffset(-50)).toBe('Perfect');
  });
});
