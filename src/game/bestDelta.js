// Pure personal-best delta formatting for run-end / miss screens across
// Casual, Classic, Fever, and Journey. Returns null when there is no previous
// best (first run), so brand-new players don't see a noisy delta.

function formatValue(n, decimals) {
  if (decimals <= 0) return String(Math.round(n));
  const rounded = Math.round(n * 10 ** decimals) / 10 ** decimals;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(decimals);
}

function formatDiff(n, decimals) {
  if (decimals <= 0) return String(Math.round(n));
  const rounded = Math.round(n * 10 ** decimals) / 10 ** decimals;
  return rounded.toFixed(decimals);
}

export function formatBestDelta({ score, previousBest, decimals = 0 } = {}) {
  const prev = Number(previousBest);
  const cur = Number(score);
  if (!Number.isFinite(prev) || prev <= 0 || !Number.isFinite(cur)) return null;

  const factor = 10 ** decimals;
  const roundedCur = Math.round(cur * factor) / factor;
  const roundedPrev = Math.round(prev * factor) / factor;
  const diff = Math.round((roundedCur - roundedPrev) * factor) / factor;

  if (diff > 0) {
    return {
      kind: 'newBest',
      text: `NEW BEST! (+${formatDiff(diff, decimals)} vs ${formatValue(roundedPrev, decimals)})`,
    };
  }
  if (diff === 0) {
    return {
      kind: 'tied',
      text: `Tied best ${formatValue(roundedPrev, decimals)}`,
    };
  }
  return {
    kind: 'short',
    text: `Best ${formatValue(roundedPrev, decimals)} · ${formatDiff(-diff, decimals)} short`,
  };
}
