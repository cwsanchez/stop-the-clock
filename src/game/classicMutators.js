// Pure rules and helpers for Classic & Weenie Hut Jr optional mutators:
//   - Marked Target: aim for a random non-:00 centisecond target that changes
//     after every hit (never repeating twice in a row).
//   - Blind Finish: hides only the centiseconds column for the 35 cs
//     immediately preceding the target while running (after a 200 ms start/chain
//     grace period), snapping back immediately when stopped.
//
// Both are OFF by default and may be freely combined.

export const CLASSIC_MUTATORS = Object.freeze([
  {
    key: 'marked',
    label: 'Marked Target',
    shortLabel: 'Marked Target',
    description: 'Aim for a rotating marked centisecond instead of :00',
  },
  {
    key: 'blind',
    label: 'Blind Finish',
    shortLabel: 'Blind Finish',
    description: 'Centiseconds disappear for the final 35 cs before the target',
  },
]);

export const MUTATOR_KEYS = Object.freeze(CLASSIC_MUTATORS.map((m) => m.key));

export const DEFAULT_CLASSIC_MUTATORS = Object.freeze({
  marked: false,
  blind: false,
});

// Readable, non-:00 centisecond targets for Marked Target.
export const MARKED_TARGET_POOL = Object.freeze([25, 33, 50, 66, 75]);

// Number of centiseconds immediately preceding the target during which
// Blind Finish hides the centiseconds column.
export const BLIND_FINISH_LEAD_CS = 35;

// Keep centiseconds visible for the first 200 ms of each run / Chain segment
// so the player always sees the clock start moving (even when target is :25).
export const BLIND_FINISH_GRACE_MS = 200;

export function normalizeMutators(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_CLASSIC_MUTATORS };
  }
  return {
    marked: raw.marked === true,
    blind: raw.blind === true,
  };
}

export function hasActiveMutators(mutators) {
  if (!mutators || typeof mutators !== 'object') return false;
  return Boolean(mutators.marked || mutators.blind);
}

// Canonical combo key in fixed order, e.g. 'marked+blind', or '' when all
// mutators are off (vanilla).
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

// Pure Blind Finish visibility check based on displayed elapsed time since the
// current run/chain segment started. Always visible when Blind Finish is off,
// when not running (snaps back on Stop), or during the initial 200 ms grace.
// Otherwise hidden for the 35 cs immediately preceding `targetCs` modulo 100
// (for target :00 -> :65–:99; for target :25 -> :90–:99 and :00–:24).
export function isBlindFinishHidden(
  displayedElapsedMs,
  { blind = false, running = false, targetCs = 0 } = {},
) {
  if (!blind || !running) return false;
  const elapsed = Math.max(0, Number(displayedElapsedMs) || 0);
  if (elapsed < BLIND_FINISH_GRACE_MS) return false;
  const cs = Math.floor(elapsed / 10) % 100;
  const target = ((Math.floor(Number(targetCs) || 0) % 100) + 100) % 100;
  const distToTarget = (target - cs + 100) % 100;
  return distToTarget >= 1 && distToTarget <= BLIND_FINISH_LEAD_CS;
}
