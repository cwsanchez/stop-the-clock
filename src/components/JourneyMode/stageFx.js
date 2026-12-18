// Lightweight imperative FX emitter for the reactive stage canvas.
// Avoids React state churn for transient hit shockwaves, sparks, and orb trails.

const listeners = new Set();

export function subscribeStageFx(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitStageFx(event) {
  if (!event || listeners.size === 0) return;
  listeners.forEach((listener) => {
    try {
      listener(event);
    } catch (err) {
      // Never let decorative FX errors disrupt gameplay input handling.
    }
  });
}

// Converts a hex color string ('#a855f7') to an [r, g, b] tuple for canvas rendering.
export function hexToRgb(hex, fallback = [168, 85, 247]) {
  if (typeof hex !== 'string') return fallback;
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? fallback : [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? fallback : [r, g, b];
  }
  return fallback;
}
