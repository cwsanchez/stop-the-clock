// Accuracy stats for a run: how early or late each judged press was. Pure:
// the game records entries as presses are judged (never changing how they
// are judged) and the end screens read them for the histogram and the
// share card.
import { getPressOffsetMs } from './judge';

// One judged press.
//   ms       signed ms outside the target centisecond: negative = early,
//            0 = on the target centisecond (a perfect stop), positive = late
//   cs       the same in whole centiseconds, as the clock shows it
//            (a stop on 03:98 is -2, on 04:01 is +1)
//   hit      whether the press scored (inside the mode's window)
//   perfect  on the target centisecond itself
export function pressEntry(pressMs, { hit, targetCs = 0 } = {}) {
  return offsetEntry(getPressOffsetMs(pressMs, targetCs), hit);
}

// The same from judgePress()'s `offsetMs` (getPressOffsetMs: [-500, 500),
// 0–9 on the target centisecond).
export function offsetEntry(raw, hit) {
  if (!Number.isFinite(raw)) return null;
  if (raw >= 0 && raw < 10) return { ms: 0, cs: 0, hit: Boolean(hit), perfect: true };
  if (raw < 0) return { ms: raw, cs: -Math.ceil(-raw / 10), hit: Boolean(hit), perfect: false };
  return { ms: raw - 9, cs: Math.floor(raw / 10), hit: Boolean(hit), perfect: false };
}

// Keeps a run's log from growing without bound in a very long run; the
// stats describe the most recent presses.
export const MAX_LOGGED_PRESSES = 2000;

export function appendEntry(list, entry) {
  const next = list.length >= MAX_LOGGED_PRESSES ? list.slice(1) : list.slice();
  next.push(entry);
  return next;
}

// Histogram bins, in centiseconds from :00. Each side has HISTOGRAM_SIDE_BINS
// bins HISTOGRAM_BIN_CS wide, plus one for everything further out; the
// centre bin is a perfect stop. Early bins come first (furthest early on the
// left), so the bars read left = early, right = late.
export const HISTOGRAM_BIN_CS = 2;
export const HISTOGRAM_SIDE_BINS = 5;

export function histogramBins() {
  const reach = HISTOGRAM_BIN_CS * HISTOGRAM_SIDE_BINS;
  const bins = [{ key: 'early-far', side: 'early', min: reach + 1, max: Infinity, label: `${reach + 1}+ cs early` }];
  for (let i = HISTOGRAM_SIDE_BINS - 1; i >= 0; i -= 1) {
    const min = i * HISTOGRAM_BIN_CS + 1;
    const max = (i + 1) * HISTOGRAM_BIN_CS;
    bins.push({ key: `early-${min}`, side: 'early', min, max, label: `${min}–${max} cs early` });
  }
  bins.push({ key: 'perfect', side: 'perfect', min: 0, max: 0, label: 'on :00' });
  for (let i = 0; i < HISTOGRAM_SIDE_BINS; i += 1) {
    const min = i * HISTOGRAM_BIN_CS + 1;
    const max = (i + 1) * HISTOGRAM_BIN_CS;
    bins.push({ key: `late-${min}`, side: 'late', min, max, label: `${min}–${max} cs late` });
  }
  bins.push({ key: 'late-far', side: 'late', min: reach + 1, max: Infinity, label: `${reach + 1}+ cs late` });
  return bins;
}

// Counts per bin: [{ ...bin, count }] in left-to-right order.
export function binOffsets(entries) {
  const bins = histogramBins().map((b) => ({ ...b, count: 0 }));
  (entries || []).forEach((e) => {
    const side = e.cs === 0 ? 'perfect' : e.cs < 0 ? 'early' : 'late';
    const dist = Math.abs(e.cs);
    const bin = bins.find((b) => b.side === side && dist >= b.min && dist <= b.max);
    if (bin) bin.count += 1;
  });
  return bins;
}

// { count, hits, perfect, avgMs, text }. `avgMs` is the mean signed offset
// (rounded); `text` reads e.g. "avg 18 ms late · 4 of 12 perfect".
export function summarizeOffsets(entries) {
  const list = entries || [];
  const count = list.length;
  if (count === 0) return { count: 0, hits: 0, perfect: 0, avgMs: 0, text: 'No presses' };
  const perfect = list.filter((e) => e.perfect).length;
  const hits = list.filter((e) => e.hit).length;
  const avgMs = Math.round(list.reduce((sum, e) => sum + e.ms, 0) / count);
  const avg = avgMs === 0 ? 'avg on time' : `avg ${Math.abs(avgMs)} ms ${avgMs < 0 ? 'early' : 'late'}`;
  return { count, hits, perfect, avgMs, text: `${avg} · ${perfect} of ${count} perfect` };
}

// The share text's emoji row: 🟩 perfect, 🟨 a hit off :00, 🟥 a miss.
// Long runs keep the last `max` presses after a leading "…".
export const EMOJI_GRID_MAX = 30;

export function emojiGrid(entries, max = EMOJI_GRID_MAX) {
  const list = entries || [];
  const shown = list.length > max ? list.slice(-max) : list;
  const row = shown.map((e) => (e.perfect && e.hit ? '🟩' : e.hit ? '🟨' : '🟥')).join('');
  return list.length > max ? `…${row}` : row;
}
