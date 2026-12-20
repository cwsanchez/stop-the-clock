// The Daily Challenge: one seeded run per local calendar day, the same for
// everyone on that date. Pure: a date key -> a seed -> a seeded run
// description { mode, seed, date, mutators }, plus a small seeded PRNG.
//
// Format: a Journey run on Normal (or Easy, same seed). Journey is where the randomness lives
// (boss choice, power-up timing / type / position, boss and reaper orb
// positions, perk drafts); during a daily run those draws come from the
// seeded PRNG instead of Math.random, so everyone faces the same boss
// order, power-ups and perk offers. Normal play keeps Math.random.

export const DAILY_DIFFICULTY = 'normal';

// The Daily Challenge can be played on Normal (default) or Easy (M6). Both
// use the same date seed, so the seeded draws (boss order, power-ups,
// orbs, perk offers) are identical; only the difficulty tuning (hit window,
// tempo steps, score multiplier) differs. Each keeps its own local best.
export const DAILY_DIFFICULTIES = ['normal', 'easy'];

export function normalizeDailyDifficulty(difficulty) {
  return DAILY_DIFFICULTIES.includes(difficulty) ? difficulty : DAILY_DIFFICULTY;
}

const pad = (n) => String(n).padStart(2, '0');

// "YYYY-MM-DD" for the player's local calendar day (not UTC).
export function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isDateKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

// A 32-bit seed from a string (FNV-1a, then an avalanche mix so
// neighbouring dates give unrelated seeds).
export function seedFromString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

// mulberry32: a tiny, fast seeded PRNG. Returns a Math.random-like
// function giving floats in [0, 1).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Independent streams per kind of draw, so how many orbs one player saw
// never shifts the boss order or perk offers another player gets.
export const DAILY_STREAMS = ['bosses', 'powerUps', 'orbs', 'perks'];

export function createDailyRngs(seed) {
  const rngs = {};
  DAILY_STREAMS.forEach((name) => {
    rngs[name] = mulberry32(seedFromString(`${seed}:${name}`));
  });
  return rngs;
}

// The seeded run description for a date key (default: today, local) and
// difficulty (default Normal). The seed depends on the date only.
export function getDailyRun(dateKey = localDateKey(), difficulty = DAILY_DIFFICULTY) {
  return {
    mode: 'journey',
    date: dateKey,
    seed: seedFromString(`stop-the-clock:daily:${dateKey}`),
    mutators: { difficulty: normalizeDailyDifficulty(difficulty) },
  };
}

// "Wed, Dec 16" for a date key, in the player's locale.
export function formatDateKey(dateKey) {
  if (!isDateKey(dateKey)) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  try {
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  } catch (e) {
    return dateKey;
  }
}
