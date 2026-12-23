// What a shared result says. Pure: the end screens build a result with
// buildShareResult() and both the text and the image card are drawn from it.
import { binOffsets, emojiGrid, summarizeOffsets } from './accuracy';

export const SHARE_TITLE = 'Stop the Clock!';
export const DEFAULT_SHARE_URL = 'stop-the-clock-three.vercel.app';

const MODE_LABELS = { classic: 'Classic', weenie: 'Casual', fever: 'Fever', journey: 'Journey' };

// Display-friendly game URL without "https://" or trailing slash.
// Uses window.location.origin + pathname when available, with a clean fallback.
export function getShareUrl(loc = typeof window !== 'undefined' ? window.location : null) {
  if (!loc || !loc.origin || loc.origin === 'null') return DEFAULT_SHARE_URL;
  const raw = `${loc.origin}${loc.pathname || ''}`
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  return raw || DEFAULT_SHARE_URL;
}

export function modeLabel(mode, { extraEasy = false, difficulty = null, mutators = null } = {}) {
  const base = MODE_LABELS[mode] || 'Classic';
  if (mode === 'classic' && Array.isArray(mutators) && mutators.length > 0) {
    return `${base} (${mutators.join(' + ')})`;
  }
  if (mode === 'weenie') {
    const tags = [];
    if (extraEasy) tags.push('Extra easy');
    if (Array.isArray(mutators) && mutators.length > 0) tags.push(mutators.join(' + '));
    return tags.length > 0 ? `${base} (${tags.join(', ')})` : base;
  }
  if (mode === 'fever') {
    const tags = [];
    if (difficulty === 'easy') tags.push('Easy');
    if (Array.isArray(mutators) && mutators.length > 0) tags.push(mutators.join(' + '));
    return tags.length > 0 ? `${base} (${tags.join(', ')})` : base;
  }
  if (mode === 'journey' && difficulty) {
    return `${base} (${difficulty.charAt(0).toUpperCase()}${difficulty.slice(1)})`;
  }
  return base;
}

// `score` is a number; Classic / Weenie share their streak, Fever /
// Journey their final score (one decimal, as the end screens show it).
// `dailyDate` is the daily challenge's date key ("2026-12-16"), or null.
// `date` is the run's local date key, shown on the card.
export function buildShareResult({
  mode, score, entries = [], extraEasy = false, difficulty = null, dailyDate = null, mutators = null, date, url,
}) {
  const streakMode = mode === 'classic' || mode === 'weenie';
  const summary = summarizeOffsets(entries);
  return {
    mode,
    modeLabel: modeLabel(mode, { extraEasy, difficulty, mutators }),
    scoreLabel: streakMode ? 'Streak' : 'Score',
    scoreText: streakMode ? String(Math.max(0, Math.floor(score || 0))) : (Number(score) || 0).toFixed(1),
    summary: summary.count > 0 ? summary.text : '',
    grid: emojiGrid(entries),
    bins: summary.count > 0 ? binOffsets(entries) : [],
    dailyDate,
    date: dailyDate || date || '',
    url: url !== undefined ? url : getShareUrl(),
  };
}

// e.g.
//   ⏱️ Stop the Clock! Classic — Streak 12
//   🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟥
//   avg 18 ms late · 12 of 13 perfect
//   stop-the-clock-three.vercel.app
// A daily run leads with "Daily 2026-12-16".
export function buildShareText(result) {
  const head = result.dailyDate
    ? `⏱️ ${SHARE_TITLE} Daily ${result.dailyDate} — ${result.modeLabel}`
    : `⏱️ ${SHARE_TITLE} ${result.modeLabel}`;
  const shareUrl = result.url !== undefined ? result.url : getShareUrl();
  return [
    `${head} — ${result.scoreLabel} ${result.scoreText}`,
    result.grid,
    result.summary,
    shareUrl,
  ].filter(Boolean).join('\n');
}

export function shareFileName(result) {
  const parts = ['stop-the-clock', result.dailyDate ? 'daily' : result.mode, result.date].filter(Boolean);
  return `${parts.join('-')}.png`;
}
