import { useLayoutEffect, useState } from 'react';

// Keeps a Journey orb (and its label) on screen. Orbs are placed at y% of
// the Journey card, but on short windows the card runs past the bottom of
// the window, so a low orb could show only a sliver. The store's spawn
// position (and so the seeded Daily draws) is untouched; only where the orb
// is drawn moves.

export const ORB_EDGE_MARGIN_PX = 8;

// Pure: the orb's anchor (its top, or its centre for centred orbs) in px
// inside the card. `extentAbove` / `extentBelow` are how far the orb
// reaches above / below its anchor (float, label, half its size). It stays
// below `minTop` (the HUD) when it can, never past the bottom of what is
// visible (the window or the card, whichever ends first), and never above
// the top of what is visible.
export function clampOrbAnchor({
  yPct, cardTop, cardHeight, viewportHeight,
  extentAbove = 0, extentBelow = 0, minTop = 0, margin = ORB_EDGE_MARGIN_PX,
}) {
  const visibleTop = Math.max(0, -cardTop) + extentAbove + margin;
  const visibleBottom = Math.min(cardHeight, viewportHeight - cardTop) - extentBelow - margin;
  let anchor = (yPct / 100) * cardHeight;
  anchor = Math.max(anchor, minTop + extentAbove);
  anchor = Math.min(anchor, visibleBottom);
  return Math.max(anchor, visibleTop);
}

// Measures the orb, its card (the offset parent) and the window on mount,
// resize and scroll, and returns the clamped anchor in px (null until
// measured, e.g. in tests, where the caller falls back to y%).
// `centered`: the orb is positioned by its centre. `floatPx`: how far its
// float animation lifts it. `avoidHud`: stay below the HUD row.
export function useOrbTop(ref, yPct, { centered = false, floatPx = 0, avoidHud = false } = {}) {
  const [top, setTop] = useState(null);

  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current;
      const card = el && el.offsetParent;
      if (!card || typeof window === 'undefined') return;
      const size = el.offsetHeight;
      const label = el.querySelector('[data-orb-label]');
      const bottom = label ? Math.max(size, label.offsetTop + label.offsetHeight) : size;
      const hud = avoidHud ? card.querySelector('[data-testid="journey-hud"]') : null;
      const rect = card.getBoundingClientRect();
      if (!rect.height) return;
      setTop(clampOrbAnchor({
        yPct,
        cardTop: rect.top,
        cardHeight: rect.height,
        viewportHeight: window.innerHeight,
        extentAbove: (centered ? size / 2 : 0) + floatPx,
        extentBelow: centered ? bottom - size / 2 : bottom,
        minTop: hud ? hud.offsetTop + hud.offsetHeight : 0,
      }));
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { passive: true });
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure);
    };
  }, [ref, yPct, centered, floatPx, avoidHud]);

  return top;
}

// Replays a one-shot CSS animation class (the orb press squash).
export function replayClass(el, className) {
  if (!el) return;
  el.classList.remove(className);
  void el.offsetWidth; // restart the animation
  el.classList.add(className);
}
