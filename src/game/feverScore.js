// Fever's final score: raw points weighted by efficiency (hits per second
// of the run). Shared by the end-of-run scorer and the mid-run "new best"
// check so both always compare the same kind of number.

// The shortest run length used, so a near-instant run can't divide by ~0.
export const FEVER_MIN_RUN_SECS = 0.1;

// `durationMs`: game-clock time from the run's start to now (or to its end).
export function computeFeverScore({ feverTotal = 0, totalHits = 0, durationMs = 0 }) {
  const totalSecs = Math.max(durationMs / 1000, FEVER_MIN_RUN_SECS);
  const efficiency = totalHits / totalSecs;
  const finalScore = Math.round(feverTotal * efficiency * 100) / 100;
  return { totalSecs, efficiency, finalScore };
}

// Mid-run: would the run, ended right now, beat `personalBest`? The best is a
// final (efficiency-weighted) score, so the running raw total is never
// compared with it directly.
export function feverRunBeatsBest({ feverTotal, totalHits, durationMs, personalBest = 0 }) {
  if (!(feverTotal > 0) || !(totalHits > 0)) return false;
  const { finalScore } = computeFeverScore({ feverTotal, totalHits, durationMs });
  return finalScore > (Number(personalBest) || 0);
}
