// How far a Classic / Weenie stop was from the nearest whole second, read in
// the same centiseconds the frozen clock shows (so "03:98" reads as early by
// 0.02s). Centiseconds 00 is a perfect stop; 01–49 is late, 50–99 is early.
export function getPressOffset(judgedMs) {
  const cs = Math.floor(Math.max(0, Number(judgedMs) || 0) / 10) % 100;
  if (cs === 0) return { kind: 'perfect', centiseconds: 0 };
  if (cs >= 50) return { kind: 'early', centiseconds: 100 - cs };
  return { kind: 'late', centiseconds: cs };
}

export function formatPressOffset(judgedMs) {
  const { kind, centiseconds } = getPressOffset(judgedMs);
  if (kind === 'perfect') return 'Perfect';
  const secs = (centiseconds / 100).toFixed(2);
  return `${kind === 'early' ? 'Early' : 'Late'} by ${secs}s`;
}
