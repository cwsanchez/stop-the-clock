// Draws a result (buildShareResult() in src/game/shareText.js) as a PNG card
// on an offscreen canvas, in the game's look: dark background, neon accent
// per mode, the title, mode, the big score, a small offset histogram, the
// accuracy line and the date. Resolves to a Blob, or null when the browser
// has no 2D canvas (jsdom, old browsers): callers then share text only.

export const CARD_SIZE = 1080;

const ACCENTS = {
  classic: '#00f0ff',
  weenie: '#fbbf24',
  fever: '#ff4400',
  journey: '#a855f7',
};
const DAILY_ACCENT = '#fbbf24';

export function cardAccent(result) {
  return result.dailyDate ? DAILY_ACCENT : (ACCENTS[result.mode] || ACCENTS.classic);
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

function drawCard(ctx, result) {
  const S = CARD_SIZE;
  const accent = cardAccent(result);
  const display = '"Orbitron", "Arial Black", sans-serif';
  const mono = '"JetBrains Mono", "Courier New", monospace';

  ctx.fillStyle = '#0a0a0f';
  ctx.fillRect(0, 0, S, S);
  glow(ctx, S * 0.2, S * 0.2, S * 0.6, `${accent}33`);
  glow(ctx, S * 0.85, S * 0.85, S * 0.55, 'rgba(255,0,229,0.12)');

  ctx.strokeStyle = `${accent}66`;
  ctx.lineWidth = 4;
  ctx.strokeRect(40, 40, S - 80, S - 80);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 64px ${display}`;
  ctx.fillText('STOP THE CLOCK!', S / 2, 170);

  ctx.fillStyle = accent;
  ctx.font = `600 44px ${mono}`;
  const modeLine = result.dailyDate ? `DAILY · ${result.modeLabel.toUpperCase()}` : result.modeLabel.toUpperCase();
  ctx.fillText(modeLine, S / 2, 260);

  ctx.fillStyle = '#9ca3af';
  ctx.font = `500 36px ${mono}`;
  ctx.fillText(result.scoreLabel.toUpperCase(), S / 2, 380);

  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = 40;
  ctx.fillStyle = accent;
  ctx.font = `800 200px ${display}`;
  ctx.fillText(result.scoreText, S / 2, 580);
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
    ctx.fillText('early', left, base + 40);
    ctx.textAlign = 'right';
    ctx.fillText('late', left + width, base + 40);
    ctx.textAlign = 'center';
    ctx.fillText(':00', S / 2, base + 40);
  }

  ctx.textAlign = 'center';
  if (result.summary) {
    ctx.fillStyle = '#e5e7eb';
    ctx.font = `500 34px ${mono}`;
    ctx.fillText(result.summary, S / 2, 920);
  }
  if (result.date) {
    ctx.fillStyle = '#6b7280';
    ctx.font = `400 28px ${mono}`;
    ctx.fillText(result.date, S / 2, 985);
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
