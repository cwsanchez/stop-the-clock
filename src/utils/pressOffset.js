// How far a Classic / Weenie stop was from the target centisecond (:00 by
// default, or the Marked Target in Classic), read in the same centiseconds the
// frozen clock shows (so "03:98" against :00 reads as early by 0.02s).
// Diff 0 is a perfect stop; 1–49 is late, 50–99 is early.
export function getPressOffset(judgedMs, targetCs = 0) {
  const cs = Math.floor(Math.max(0, Number(judgedMs) || 0) / 10) % 100;
  const target = ((Math.floor(Number(targetCs) || 0) % 100) + 100) % 100;
  const diff = (cs - target + 100) % 100;
  if (diff === 0) return { kind: 'perfect', centiseconds: 0 };
  if (diff >= 50) return { kind: 'early', centiseconds: 100 - diff };
  return { kind: 'late', centiseconds: diff };
}

export function formatPressOffset(judgedMs, targetCs = 0) {
  const { kind, centiseconds } = getPressOffset(judgedMs, targetCs);
  if (kind === 'perfect') return 'Perfect';
  const secs = (centiseconds / 100).toFixed(2);
  return `${kind === 'early' ? 'Early' : 'Late'} by ${secs}s`;
}
