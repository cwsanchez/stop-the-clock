// Pure rules and helpers for Classic mode's optional mutators:
//   - Marked Target: aim for a random non-:00 centisecond target that changes
//     after every hit (never repeating twice in a row).
//   - Overclock: displayed and judged clock runs 1.25x faster.
//   - Echo: clock digits ghost/dim during a mid-second window while running,
//     reappearing before the target (and always visible when stopped).
//
// All three are OFF by default and may be freely combined.

export const CLASSIC_MUTATORS = Object.freeze([
  {
    key: 'marked',
    label: 'Marked Target',
    shortLabel: 'Marked Target',
    description: 'Aim for a rotating marked centisecond instead of :00',
  },
  {
    key: 'overclock',
    label: 'Overclock',
    shortLabel: 'Overclock 1.25×',
    description: 'Clock runs 1.25× faster',
  },
  {
    key: 'echo',
    label: 'Echo',
    shortLabel: 'Echo',
    description: 'Digits dim mid-second, then reappear before the target',
  },
]);

export const MUTATOR_KEYS = Object.freeze(CLASSIC_MUTATORS.map((m) => m.key));

export const DEFAULT_CLASSIC_MUTATORS = Object.freeze({
  marked: false,
  overclock: false,
  echo: false,
});

// Readable, non-:00 centisecond targets for Marked Target.
export const MARKED_TARGET_POOL = Object.freeze([25, 33, 50, 66, 75]);

// Clock multiplier for Overclock (clock time = real elapsed * 1.25).
export const OVERCLOCK_SPEED = 1.25;

// Ghost opacity when Echo dims the digits (layout stays identical).
export const ECHO_GHOST_OPACITY = 0.12;

// Displayed centisecond ranges (inclusive) where Echo dims the digits:
//   - Standard (target :00): :35 through :80 — reappears 19 cs before :00.
//   - With Marked Target (earliest target :25): :10 through :18 — reappears
//     at :19, well before :25.
export const ECHO_WINDOW_DEFAULT = Object.freeze({ startCs: 35, endCs: 80 });
export const ECHO_WINDOW_MARKED = Object.freeze({ startCs: 10, endCs: 18 });

export function normalizeMutators(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_CLASSIC_MUTATORS };
  }
  return {
    marked: raw.marked === true,
    overclock: raw.overclock === true,
    echo: raw.echo === true,
  };
}

export function hasActiveMutators(mutators) {
  if (!mutators || typeof mutators !== 'object') return false;
  return Boolean(mutators.marked || mutators.overclock || mutators.echo);
}

// Canonical combo key in fixed order, e.g. 'marked+overclock', or '' when all
// mutators are off (vanilla Classic).
export function getMutatorComboKey(mutators) {
  if (!mutators || typeof mutators !== 'object') return '';
  return MUTATOR_KEYS.filter((k) => mutators[k] === true).join('+');
}

export function getActiveMutatorLabels(mutators) {
  if (!mutators || typeof mutators !== 'object') return [];
  return CLASSIC_MUTATORS.filter((m) => mutators[m.key] === true).map((m) => m.label);
}

// Picks the next Marked Target centisecond from MARKED_TARGET_POOL without
// repeating `prevTarget` twice in a row.
export function pickNextMarkedTarget(prevTarget = null, rng = Math.random) {
  const candidates = prevTarget === null || prevTarget === undefined
    ? MARKED_TARGET_POOL
    : MARKED_TARGET_POOL.filter((cs) => cs !== prevTarget);
  const pool = candidates.length > 0 ? candidates : MARKED_TARGET_POOL;
  const r = typeof rng === 'function' ? rng() : Math.random();
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(r * pool.length)));
  return pool[idx];
}

export function formatTargetCs(cs) {
  const n = ((Math.floor(Number(cs) || 0) % 100) + 100) % 100;
  return `:${String(n).padStart(2, '0')}`;
}

export function getClockSpeedScale(mutators) {
  return mutators && mutators.overclock === true ? OVERCLOCK_SPEED : 1;
}

export function scaleClockMs(realElapsedMs, speedScale = 1) {
  return realElapsedMs * speedScale;
}

export function getEchoWindow({ marked = false } = {}) {
  return marked ? ECHO_WINDOW_MARKED : ECHO_WINDOW_DEFAULT;
}

// Pure Echo visibility phase based on the displayed clock time (so it stays
// aligned with Overclock). Always visible when not running or when Echo is off.
export function isEchoHidden(displayedElapsedMs, { echo = false, running = false, marked = false } = {}) {
  if (!echo || !running) return false;
  const cs = Math.floor(Math.max(0, Number(displayedElapsedMs) || 0) / 10) % 100;
  const { startCs, endCs } = getEchoWindow({ marked });
  return cs >= startCs && cs <= endCs;
}
