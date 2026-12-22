import { formatBestDelta } from './bestDelta';

describe('formatBestDelta', () => {
  test('returns null on the first run when no previous best exists', () => {
    expect(formatBestDelta({ score: 5, previousBest: 0 })).toBeNull();
    expect(formatBestDelta({ score: 12.5, previousBest: null, decimals: 1 })).toBeNull();
    expect(formatBestDelta({ score: 0, previousBest: -1 })).toBeNull();
    expect(formatBestDelta({ score: NaN, previousBest: 10 })).toBeNull();
  });

  test('formats streak (integer) deltas: beaten, short, and tied', () => {
    expect(formatBestDelta({ score: 15, previousBest: 12 })).toEqual({
      kind: 'newBest',
      text: 'NEW BEST! (+3 vs 12)',
    });
    expect(formatBestDelta({ score: 9, previousBest: 12 })).toEqual({
      kind: 'short',
      text: 'Best 12 · 3 short',
    });
    expect(formatBestDelta({ score: 12, previousBest: 12 })).toEqual({
      kind: 'tied',
      text: 'Tied best 12',
    });
  });

  test('formats decimal score deltas cleanly for Fever / Journey', () => {
    expect(formatBestDelta({ score: 52.34, previousBest: 45, decimals: 1 })).toEqual({
      kind: 'newBest',
      text: 'NEW BEST! (+7.3 vs 45)',
    });
    expect(formatBestDelta({ score: 41.6, previousBest: 45, decimals: 1 })).toEqual({
      kind: 'short',
      text: 'Best 45 · 3.4 short',
    });
    expect(formatBestDelta({ score: 70, previousBest: 80.5, decimals: 1 })).toEqual({
      kind: 'short',
      text: 'Best 80.5 · 10.5 short',
    });
    expect(formatBestDelta({ score: 80.5, previousBest: 80.5, decimals: 1 })).toEqual({
      kind: 'tied',
      text: 'Tied best 80.5',
    });
  });
});
