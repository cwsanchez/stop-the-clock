import { clampOrbAnchor, ORB_EDGE_MARGIN_PX } from './orbBounds';
import { hasSpecialBossStripContent } from './BossVisuals';

// Card geometry measured in a production build in headless Chrome (card top
// and height in the window, HUD bottom inside the card), with the orb sizes
// from index.css (88px power-up, 79px under 400px wide) and its name label.
const VIEWPORTS = [
  { name: '1280x800', viewportHeight: 800, cardTop: 236, cardHeight: 785, hudBottom: 144, orb: 88 },
  { name: '1366x768', viewportHeight: 768, cardTop: 236, cardHeight: 785, hudBottom: 144, orb: 88 },
  { name: '1280x720', viewportHeight: 720, cardTop: 236, cardHeight: 785, hudBottom: 144, orb: 88 },
  { name: '360x740', viewportHeight: 740, cardTop: 268, cardHeight: 677, hudBottom: 143, orb: 79 },
];
const LABEL_BELOW = 10; // the label hangs ~10px under the orb
const FLOAT_PX = 8;
const LOWEST_Y_PCT = 70; // spawnFloatingTarget: y = 20 + rand * 50

describe('clampOrbAnchor (power-up orbs stay on screen)', () => {
  test.each(VIEWPORTS)('$name: the lowest power-up orb and its label stay inside the window', (v) => {
    const extentBelow = v.orb + LABEL_BELOW;
    const top = clampOrbAnchor({
      yPct: LOWEST_Y_PCT,
      cardTop: v.cardTop,
      cardHeight: v.cardHeight,
      viewportHeight: v.viewportHeight,
      extentAbove: FLOAT_PX,
      extentBelow,
      minTop: v.hudBottom,
    });
    // Unclamped, it would have run past the bottom of the window.
    expect(v.cardTop + (LOWEST_Y_PCT / 100) * v.cardHeight + extentBelow).toBeGreaterThan(v.viewportHeight);
    // Clamped: the whole orb + label is visible, and still below the HUD.
    expect(v.cardTop + top + extentBelow).toBeLessThanOrEqual(v.viewportHeight - ORB_EDGE_MARGIN_PX);
    expect(top - FLOAT_PX).toBeGreaterThanOrEqual(v.hudBottom);
  });

  test('an orb that already fits is drawn where the store put it', () => {
    expect(clampOrbAnchor({
      yPct: 40, cardTop: 100, cardHeight: 600, viewportHeight: 1080, extentBelow: 98, minTop: 120,
    })).toBe(240);
  });

  test('a high orb drops below the HUD', () => {
    expect(clampOrbAnchor({
      yPct: 20, cardTop: 100, cardHeight: 600, viewportHeight: 1080, extentAbove: 8, extentBelow: 98, minTop: 150,
    })).toBe(158);
  });

  test('never past the bottom of the card, even in a tall window', () => {
    const top = clampOrbAnchor({
      yPct: 95, cardTop: 0, cardHeight: 500, viewportHeight: 2000, extentBelow: 98,
    });
    expect(top + 98).toBeLessThanOrEqual(500 - ORB_EDGE_MARGIN_PX);
  });

  test('centred orbs (boss / reaper) keep both halves visible', () => {
    const center = clampOrbAnchor({
      yPct: 70, cardTop: 236, cardHeight: 785, viewportHeight: 720, extentAbove: 42, extentBelow: 42,
    });
    expect(236 + center + 42).toBeLessThanOrEqual(720);
  });

  test('scrolled down: the orb is never above the top of the window', () => {
    const top = clampOrbAnchor({
      yPct: 20, cardTop: -300, cardHeight: 785, viewportHeight: 720, extentAbove: 8, extentBelow: 98,
    });
    expect(-300 + top - 8).toBeGreaterThanOrEqual(0);
  });

  test('with no room at all, visibility of the top wins over the HUD', () => {
    const top = clampOrbAnchor({
      yPct: 70, cardTop: 600, cardHeight: 785, viewportHeight: 700, extentBelow: 98, minTop: 144,
    });
    expect(top).toBe(ORB_EDGE_MARGIN_PX);
  });
});

describe('special-boss strip content', () => {
  test('empty unless a special boss, a running ×3 window or an escape notice has something to show', () => {
    expect(hasSpecialBossStripContent({})).toBe(false);
    expect(hasSpecialBossStripContent({ bonusBoss: { id: 'lichKing' }, endMs: 0 })).toBe(false);
    expect(hasSpecialBossStripContent({ bonusBoss: { id: 'lichKing' }, endMs: Date.now() + 1000 })).toBe(true);
    expect(hasSpecialBossStripContent({ boss: { id: 'phantomLord' } })).toBe(true);
    expect(hasSpecialBossStripContent({ escapedBoss: { id: 'bucky' } })).toBe(true);
  });
});
