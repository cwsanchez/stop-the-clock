import {
  formatTime, isStopSuccess, isCentisecondsZero, csToSeconds, getStopToleranceCs, STOP_TOLERANCE_CS,
} from './formatTime';
import { TEMPO_TOLERANCE_CS } from '../game/judge';

// ms value whose centiseconds digit is `cs` (inside a later second, so
// we're not just testing 0).
const at = (cs, seconds = 3) => seconds * 1000 + cs * 10;

describe('formatTime', () => {
  test('zero', () => {
    expect(formatTime(0)).toEqual({
      minutes: '00',
      seconds: '00',
      centiseconds: '00',
      raw: { minutes: 0, seconds: 0, centiseconds: 0 },
    });
  });

  test('pads and splits minutes / seconds / centiseconds', () => {
    const t = formatTime(65_430); // 1:05.43
    expect([t.minutes, t.seconds, t.centiseconds]).toEqual(['01', '05', '43']);
  });

  test('floors partial centiseconds instead of rounding up', () => {
    expect(formatTime(1_999).centiseconds).toBe('99');
    expect(formatTime(1_999).seconds).toBe('01');
    expect(formatTime(2_000).centiseconds).toBe('00');
    expect(formatTime(9.99).centiseconds).toBe('00');
  });

  test('rolls seconds over into minutes', () => {
    const t = formatTime(59_999);
    expect([t.minutes, t.seconds, t.centiseconds]).toEqual(['00', '59', '99']);
    const u = formatTime(60_000);
    expect([u.minutes, u.seconds, u.centiseconds]).toEqual(['01', '00', '00']);
  });
});

describe('isStopSuccess — classic (exact :00)', () => {
  test.each([
    [99, false],
    [0, true],
    [1, false],
    [50, false],
  ])('cs %i → %s', (cs, expected) => {
    expect(isStopSuccess(at(cs), 'classic')).toBe(expected);
  });

  test('sub-centisecond times inside :00 still count', () => {
    expect(isStopSuccess(3_000, 'classic')).toBe(true);
    expect(isStopSuccess(3_009.9, 'classic')).toBe(true);
    expect(isStopSuccess(3_010, 'classic')).toBe(false);
    expect(isStopSuccess(2_999.9, 'classic')).toBe(false);
  });
});

describe('isStopSuccess — weenie (±5 cs)', () => {
  test.each([
    [94, false],
    [95, true],
    [96, true],
    [99, true],
    [0, true],
    [1, true],
    [5, true],
    [6, false],
    [50, false],
  ])('cs %i → %s', (cs, expected) => {
    expect(isStopSuccess(at(cs), 'weenie')).toBe(expected);
  });
});

describe('isStopSuccess — weenie extra easy (±10 cs)', () => {
  test('is double the normal Weenie window', () => {
    expect(STOP_TOLERANCE_CS.weenieExtraEasy).toBe(2 * STOP_TOLERANCE_CS.weenie);
  });

  test.each([
    [89, false],
    [90, true],
    [94, true],
    [0, true],
    [6, true],
    [10, true],
    [11, false],
    [50, false],
  ])('cs %i → %s', (cs, expected) => {
    expect(isStopSuccess(at(cs), 'weenie', { extraEasy: true })).toBe(expected);
  });

  test('only Weenie gets it: Classic stays exact', () => {
    expect(isStopSuccess(at(5), 'classic', { extraEasy: true })).toBe(false);
    expect(getStopToleranceCs('classic', { extraEasy: true })).toBe(0);
    expect(getStopToleranceCs('weenie', { extraEasy: true })).toBe(10);
    expect(getStopToleranceCs('weenie')).toBe(5);
  });
});

describe('isCentisecondsZero', () => {
  test.each([
    [0, true],
    [3_000, true],
    [3_009.9, true],
    [3_010, false],
    [2_990, false],
    [2_999.9, false],
  ])('%p ms → %s', (ms, expected) => {
    expect(isCentisecondsZero(ms)).toBe(expected);
  });
});

describe('csToSeconds', () => {
  test('whole centiseconds', () => {
    expect(csToSeconds(10)).toBe('0.1');
    expect(csToSeconds(5)).toBe('0.05');
    expect(csToSeconds(0)).toBe('0');
  });

  test('every tempo level renders with at most 3 decimals and the right value', () => {
    for (const [difficulty, row] of Object.entries(TEMPO_TOLERANCE_CS)) {
      row.forEach((cs, level) => {
        const text = csToSeconds(cs);
        expect([difficulty, level, text]).toEqual([difficulty, level, expect.stringMatching(/^\d+(\.\d{1,3})?$/)]);
        expect(Number(text)).toBeCloseTo(cs / 100, 10);
      });
    }
    expect(csToSeconds(4.4)).toBe('0.044');
  });
});
