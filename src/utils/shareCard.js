// Draws a result (buildShareResult() in src/game/shareText.js) as a PNG card
// on an offscreen canvas, in the game's look: dark background, neon accent
// per mode, the title, a mode pill (plus a gold DAILY pill and the daily
// date), the big score, a small offset histogram, the accuracy line and the
// date. Resolves to a Blob, or null when the browser has no 2D canvas
// (jsdom, old browsers): callers then share text only.

import { getShareUrl } from '../game/shareText';

export const CARD_SIZE = 1080;

const ACCENTS = {
  classic: '#00f0ff',
  weenie: '#fbbf24',
  fever: '#ff4400',
  journey: '#a855f7',
};
// The second glow colour per mode (bottom-right wash, histogram frame).
const SECONDARY = {
  classic: '#ff00e5',
  weenie: '#fb923c',
  fever: '#fde047',
  journey: '#22d3ee',
};
const DAILY_ACCENT = '#fbbf24';
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export function cardAccent(result) {
  return result.dailyDate ? DAILY_ACCENT : (ACCENTS[result.mode] || ACCENTS.classic);
}

// "Journey (Normal)" -> "JOURNEY · NORMAL": the mode pill's text.
export function modeBadgeText(modeLabel) {
  const label = typeof modeLabel === 'string' && modeLabel.trim() ? modeLabel.trim() : 'Classic';
  return label.replace(/\s*\((.+)\)\s*$/, ' · $1').toUpperCase();
}

// "2026-12-19" -> "SAT · DEC 19 · 2026" (locale-free so every card reads
// the same). Anything else comes back as given.
export function formatCardDate(dateKey) {
  const m = typeof dateKey === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey) : null;
  if (!m) return dateKey || '';
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return dateKey;
  const day = new Date(y, mo - 1, d).getDay();
  return `${DAYS[day]} · ${MONTHS[mo - 1]} ${d} · ${y}`;
}

// Big-score font size that keeps long Journey / Fever scores inside the
// card (an estimate; drawCard refines it with measureText when it can).
export function fitScoreFontSize(scoreText, maxWidth = CARD_SIZE - 220) {
  const len = Math.max(1, String(scoreText || '').length);
  return Math.max(96, Math.min(200, Math.floor(maxWidth / (len * 0.8))));
}

// Everything the card shows, worked out up front (pure; unit tested).
export function describeShareCard(result) {
  const daily = Boolean(result.dailyDate);
  const url = result.url !== undefined ? result.url : getShareUrl();
  return {
    accent: cardAccent(result),
    modeAccent: ACCENTS[result.mode] || ACCENTS.classic,
    secondary: SECONDARY[result.mode] || SECONDARY.classic,
    dailyBadge: daily ? 'DAILY' : null,
    modeBadge: modeBadgeText(result.modeLabel),
    dateLine: daily ? formatCardDate(result.dailyDate) : '',
    scoreLabel: String(result.scoreLabel || '').toUpperCase(),
    scoreText: String(result.scoreText ?? ''),
    scoreFontSize: fitScoreFontSize(result.scoreText),
    summary: result.summary || '',
    footer: daily ? 'DAILY CHALLENGE · SAME CLOCK FOR EVERYONE' : formatCardDate(result.date),
    url,
  };
}

function get2dContext(canvas) {
  try {
    return canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  } catch (e) {
    return null;
  }
}

function glow(ctx, x, y, r, color) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CARD_SIZE, CARD_SIZE);
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  if (typeof ctx.arcTo !== 'function') {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function textWidth(ctx, text, fontPx) {
  if (typeof ctx.measureText === 'function') {
    const m = ctx.measureText(text);
    if (m && m.width > 0) return m.width;
  }
  return text.length * fontPx * 0.62;
}

// A row of centred pills: [{ text, color, filled }].
function drawPills(ctx, pills, cy, font, fontPx) {
  const padX = 30;
  const h = 66;
  const gap = 20;
  ctx.font = font;
  const widths = pills.map((p) => textWidth(ctx, p.text, fontPx) + padX * 2);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (pills.length - 1);
  let x = (CARD_SIZE - total) / 2;
  pills.forEach((p, i) => {
    const w = widths[i];
    roundRectPath(ctx, x, cy - h / 2, w, h, h / 2);
    ctx.fillStyle = p.filled ? p.color : `${p.color}1f`;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = `${p.color}aa`;
    ctx.stroke();
    ctx.fillStyle = p.filled ? '#0a0a0f' : p.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text, x + w / 2, cy + 2);
    x += w + gap;
  });
  ctx.textBaseline = 'alphabetic';
}

function drawCard(ctx, result) {
  const S = CARD_SIZE;
  const card = describeShareCard(result);
  const { accent } = card;
  const display = '"Orbitron", "Arial Black", sans-serif';
  const mono = '"JetBrains Mono", "Courier New", monospace';

  ctx.fillStyle = '#0a0a0f';
  ctx.fillRect(0, 0, S, S);
  glow(ctx, S * 0.2, S * 0.18, S * 0.62, `${accent}33`);
  glow(ctx, S * 0.85, S * 0.88, S * 0.55, `${card.secondary}1f`);
  glow(ctx, S / 2, S * 0.5, S * 0.34, `${card.modeAccent}14`);

  // Frame: rounded, with a brighter inner hairline.
  roundRectPath(ctx, 40, 40, S - 80, S - 80, 48);
  ctx.lineWidth = 4;
  ctx.strokeStyle = `${accent}66`;
  ctx.stroke();
  roundRectPath(ctx, 56, 56, S - 112, S - 112, 36);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 60px ${display}`;
  ctx.fillText('STOP THE CLOCK!', S / 2, 160);

  // Mode (and Daily) pills.
  const pills = [];
  if (card.dailyBadge) pills.push({ text: card.dailyBadge, color: accent, filled: true });
  pills.push({ text: card.modeBadge, color: card.modeAccent, filled: false });
  drawPills(ctx, pills, 245, `700 30px ${mono}`, 30);

  if (card.dateLine) {
    ctx.fillStyle = '#fde68a';
    ctx.font = `600 32px ${mono}`;
    ctx.fillText(card.dateLine, S / 2, 330);
  }

  ctx.fillStyle = '#9ca3af';
  ctx.font = `500 34px ${mono}`;
  ctx.fillText(card.scoreLabel, S / 2, card.dateLine ? 410 : 390);

  let size = card.scoreFontSize;
  ctx.font = `800 ${size}px ${display}`;
  while (size > 96 && textWidth(ctx, card.scoreText, size) > S - 220) {
    size -= 8;
    ctx.font = `800 ${size}px ${display}`;
  }
  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = 40;
  ctx.fillStyle = accent;
  ctx.fillText(card.scoreText, S / 2, 590);
  ctx.restore();

  // Histogram: early on the left, :00 in the middle, late on the right.
  const bins = result.bins || [];
  if (bins.length > 0) {
    const max = Math.max(1, ...bins.map((b) => b.count));
    const left = 160;
    const width = S - 320;
    const base = 800;
    const height = 140;
    const slot = width / bins.length;
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(left, base + 2, width, 2);
    bins.forEach((b, i) => {
      const h = b.count === 0 ? 3 : Math.max(8, (b.count / max) * height);
      ctx.fillStyle = b.side === 'perfect' ? '#39ff14' : b.side === 'early' ? '#00f0ff' : '#fbbf24';
      ctx.globalAlpha = b.count === 0 ? 0.25 : 0.9;
      ctx.fillRect(left + i * slot + slot * 0.15, base - h, slot * 0.7, h);
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#6b7280';
    ctx.font = `500 26px ${mono}`;
    ctx.textAlign = 'left';
    ctx.fillText('early', left, base + 42);
    ctx.textAlign = 'right';
    ctx.fillText('late', left + width, base + 42);
    ctx.textAlign = 'center';
    ctx.fillText(':00', S / 2, base + 42);
  }

  ctx.textAlign = 'center';
  if (card.summary) {
    ctx.fillStyle = '#e5e7eb';
    ctx.font = `500 34px ${mono}`;
    ctx.fillText(card.summary, S / 2, 905);
  }
  if (card.footer) {
    ctx.fillStyle = '#6b7280';
    ctx.font = `500 24px ${mono}`;
    ctx.fillText(card.footer, S / 2, card.url ? 958 : 985);
  }
  if (card.url) {
    let urlSize = 24;
    ctx.font = `500 ${urlSize}px ${mono}`;
    while (urlSize > 16 && textWidth(ctx, card.url, urlSize) > S - 160) {
      urlSize -= 2;
      ctx.font = `500 ${urlSize}px ${mono}`;
    }
    ctx.fillStyle = '#9ca3af';
    ctx.fillText(card.url, S / 2, 998);
  }
}

export function renderShareCard(result, doc = typeof document !== 'undefined' ? document : undefined) {
  if (!doc || typeof doc.createElement !== 'function') return Promise.resolve(null);
  const canvas = doc.createElement('canvas');
  canvas.width = CARD_SIZE;
  canvas.height = CARD_SIZE;
  const ctx = get2dContext(canvas);
  if (!ctx || typeof canvas.toBlob !== 'function') return Promise.resolve(null);
  try {
    drawCard(ctx, result);
  } catch (e) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob || null), 'image/png');
    } catch (e) {
      resolve(null);
    }
  });
}
