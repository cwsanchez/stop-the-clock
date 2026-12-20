// Tests for the hardened leaderboard store: submit timeout + offline queue.

const mockSupabase = {
  from: jest.fn(),
  auth: {
    getSession: jest.fn(async () => ({ data: { session: null } })),
    onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: () => {} } } })),
  },
};

// By mocking `checkAndRecoverHealth` to resolve immediately and `forceReconnect`
// to be a noop, we let the retry loop in useLeaderboardStore proceed without
// waiting for real-world recovery.
jest.mock('../lib/supabaseClient', () => ({
  __esModule: true,
  supabase: mockSupabase,
  supabaseConfigured: true,
  forceReconnect: jest.fn(),
  checkAndRecoverHealth: jest.fn(async () => ({ healthy: false, recreated: true })),
}));

describe('useLeaderboardStore — submit resiliency', () => {
  let storeModule;

  beforeEach(() => {
    jest.resetModules();
    localStorage.clear();
    mockSupabase.from.mockReset();
    // eslint-disable-next-line global-require
    storeModule = require('./useLeaderboardStore');
  });

  test(
    'queues the score to localStorage when the read rejects',
    async () => {
      // Read rejects on every attempt to simulate a persistent backend
      // failure (e.g. the post-recreate client is still sad). This
      // exercises the `retry exhausted → queue to localStorage` path
      // without waiting for real 10s timeouts.
      mockSupabase.from.mockImplementation((table) => {
        if (table === 'scores') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: null, error: { message: 'network failure' } }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const store = storeModule.default.getState();
      const result = await store.submitScore('user-1', 'classic', 42, 42);

      expect(result.failed).toBe(true);
      expect(result.queued).toBe(true);

      const pending = JSON.parse(localStorage.getItem('stc-pending-submit-v1'));
      expect(pending).toMatchObject({ userId: 'user-1', mode: 'classic', score: 42, bestStreak: 42 });
      expect(storeModule.default.getState().hasPendingSubmit).toBe(true);
    },
    15_000,
  );

  test('clears pending queue after a successful submit', async () => {
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'leaderboard_daily') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
                order: () => ({
                  limit: async () => ({ data: [], error: null }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'scores') {
        return {
          upsert: async () => ({ data: null, error: null }),
          select: () => ({
            eq: () => ({
              // pre-submit read of the stored all-time row
              eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
              order: () => ({
                limit: async () => ({ data: [], error: null }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    localStorage.setItem(
      'stc-pending-submit-v1',
      JSON.stringify({ userId: 'user-1', mode: 'classic', score: 1, bestStreak: 1 }),
    );

    jest.resetModules();
    // eslint-disable-next-line global-require
    storeModule = require('./useLeaderboardStore');
    expect(storeModule.default.getState().hasPendingSubmit).toBe(true);

    const result = await storeModule.default.getState().submitScore('user-1', 'classic', 10, 10);

    expect(result.failed).toBe(false);
    expect(result.isNewHigh).toBe(true);
    expect(localStorage.getItem('stc-pending-submit-v1')).toBeNull();
    expect(storeModule.default.getState().hasPendingSubmit).toBe(false);
  });

  test('flushPendingSubmit resubmits a queued score', async () => {
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'leaderboard_daily') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
                order: () => ({
                  limit: async () => ({ data: [], error: null }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'scores') {
        return {
          upsert: async () => ({ data: null, error: null }),
          select: () => ({
            eq: () => ({
              // pre-submit read of the stored all-time row
              eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
              order: () => ({
                limit: async () => ({ data: [], error: null }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    localStorage.setItem(
      'stc-pending-submit-v1',
      JSON.stringify({ userId: 'user-1', mode: 'fever', score: 99, bestStreak: 99 }),
    );

    jest.resetModules();
    // eslint-disable-next-line global-require
    storeModule = require('./useLeaderboardStore');

    const res = await storeModule.default.getState().flushPendingSubmit();
    expect(res.flushed).toBe(true);
    expect(localStorage.getItem('stc-pending-submit-v1')).toBeNull();
  });
});

describe('mergeBestScore — never writes below the stored all-time best', () => {
  // eslint-disable-next-line global-require
  const { mergeBestScore } = require('./useLeaderboardStore');

  test('first submit (no stored row) writes the score and is a new high', () => {
    expect(mergeBestScore(null, 7, 7)).toEqual({ highScore: 7, bestStreak: 7, isNewHigh: true });
  });

  test('a lower score keeps the stored best and is not a new high', () => {
    expect(mergeBestScore({ high_score: 50, best_streak: 40 }, 10, 10))
      .toEqual({ highScore: 50, bestStreak: 40, isNewHigh: false });
  });

  test('a higher score replaces it; an equal one is not a new high', () => {
    expect(mergeBestScore({ high_score: 50, best_streak: 40 }, 60, 30))
      .toEqual({ highScore: 60, bestStreak: 40, isNewHigh: true });
    expect(mergeBestScore({ high_score: 50, best_streak: 40 }, 50, 50).isNewHigh).toBe(false);
  });

  test('NUMERIC values returned as strings are compared as numbers', () => {
    expect(mergeBestScore({ high_score: '123.45', best_streak: '9' }, 99.5, 3))
      .toEqual({ highScore: 123.45, bestStreak: 9, isNewHigh: false });
  });
});

describe('useLeaderboardStore — all-time reads come from `scores`, not leaderboard_daily', () => {
  let storeModule;
  let upserts;
  let readTables;

  // `stored`: the player's all-time row in `scores`. The daily view is
  // empty for them (as after UTC midnight) and must never be read here.
  function mockBackend(stored) {
    upserts = [];
    readTables = [];
    mockSupabase.from.mockImplementation((table) => {
      readTables.push(table);
      if (table === 'leaderboard_daily') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
              order: () => ({ limit: async () => ({ data: [], error: null }) }),
            }),
          }),
        };
      }
      if (table === 'scores') {
        return {
          upsert: async (row) => { upserts.push(row); return { data: null, error: null }; },
          select: () => ({
            eq: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: stored, error: null }) }),
              order: () => ({ limit: async () => ({ data: [], error: null }) }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });
  }

  beforeEach(() => {
    jest.resetModules();
    localStorage.clear();
    mockSupabase.from.mockReset();
    // eslint-disable-next-line global-require
    storeModule = require('./useLeaderboardStore');
  });

  test('after UTC midnight a lower run never overwrites the stored all-time best', async () => {
    mockBackend({ high_score: 50, best_streak: 50, last_submit: '2000-01-01T00:00:00.000Z' });
    const result = await storeModule.default.getState().submitScore('user-1', 'classic', 10, 10);

    expect(result).toMatchObject({ failed: false, isNewHigh: false });
    expect(upserts).toHaveLength(1);
    expect(upserts[0]).toMatchObject({ user_id: 'user-1', mode: 'classic', high_score: 50, best_streak: 50 });
    // The pre-submit read went to `scores` (the first table touched).
    expect(readTables[0]).toBe('scores');
  });

  test('a better run is written and reported as a new high', async () => {
    mockBackend({ high_score: 50, best_streak: 50, last_submit: '2000-01-01T00:00:00.000Z' });
    const result = await storeModule.default.getState().submitScore('user-1', 'fever', 75.5, 75.5);
    expect(result.isNewHigh).toBe(true);
    expect(upserts[0]).toMatchObject({ high_score: 75.5, best_streak: 75.5 });
  });

  test('fetchUserScores reads the all-time best from `scores`', async () => {
    mockBackend({ high_score: '42', best_streak: 42 });
    const res = await storeModule.default.getState().fetchUserScores('user-1', 'classic');
    expect(res).toEqual({ highScore: 42, bestStreak: 42 });
    expect(readTables).toEqual(['scores']);
  });
});
