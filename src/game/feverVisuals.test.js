import {
  FEVER_SHAKE_MAX_PX, FEVER_TIMER_MAX_SCALE, LOCK_IN_SCALE, FEVER_LOCK_IN_MAX_EFFECTIVE,
  TIMER_BASE_FONT_REM, TIMER_BASE_FONT_CQI,
  feverShakeKeyframes, getFeverCardGlowAnimation, getFeverShake, getFeverTimerScale,
  getLockInBrightness, getLockInScale, getTimerFallbackFontSize, getTimerFontSize,
} from './feverVisuals';

const MULTIPLIERS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

describe('Fever timer size', () => {
  test('grows a little with the multiplier and never past the cap (even in Overdrive)', () => {
    expect(getFeverTimerScale({ active: true, multiplier: 1 })).toBe(1);
    expect(getFeverTimerScale({ active: true, multiplier: 2.5 })).toBe(1);
    expect(getFeverTimerScale({ active: true, multiplier: 3 })).toBe(1.04);
    expect(getFeverTimerScale({ active: true, multiplier: 4 })).toBe(FEVER_TIMER_MAX_SCALE);
    expect(getFeverTimerScale({ active: true, multiplier: 5, overdriveActive: true })).toBe(FEVER_TIMER_MAX_SCALE);
    expect(getFeverTimerScale({ active: false, multiplier: 5 })).toBe(1);
    MULTIPLIERS.forEach((m) => {
      [false, true].forEach((od) => {
        const s = getFeverTimerScale({ active: true, multiplier: m, overdriveActive: od });
        expect(s).toBeGreaterThanOrEqual(1);
        expect(s).toBeLessThanOrEqual(FEVER_TIMER_MAX_SCALE);
      });
    });
    // Far gentler than the old 8rem -> 10rem (1.25x) jump.
    expect(FEVER_TIMER_MAX_SCALE).toBeLessThanOrEqual(1.1);
  });

  test('font size is min(rem cap, cqi) and clamps out-of-range scales', () => {
    expect(getTimerFontSize(1)).toBe(`min(${TIMER_BASE_FONT_REM}rem, ${TIMER_BASE_FONT_CQI}cqi)`);
    expect(getTimerFontSize(99)).toBe(getTimerFontSize(FEVER_TIMER_MAX_SCALE));
    expect(getTimerFontSize(0.2)).toBe(getTimerFontSize(1));
    expect(getTimerFontSize('junk')).toBe(getTimerFontSize(1));
    expect(getTimerFallbackFontSize(1)).toMatch(/^min\([\d.]+rem, [\d.]+vw\)$/);
  });

  test('the largest digits row still fits its container with room to spare', () => {
    // "00:00:00" plus gaps and em-sized separators is ~5.05 font-sizes wide.
    const ROW_EM = 5.05;
    const maxCqi = TIMER_BASE_FONT_CQI * FEVER_TIMER_MAX_SCALE;
    expect((ROW_EM * maxCqi) / 100).toBeLessThan(0.95);
    // At 360 px (card content ~280 px wide) the largest digits are < 50 px
    // and the row is narrower than the card.
    const px = (280 * maxCqi) / 100;
    expect(px * ROW_EM).toBeLessThan(280);
    // Desktop never goes past the old lg:text-9xl size by more than the cap.
    expect(TIMER_BASE_FONT_REM * FEVER_TIMER_MAX_SCALE).toBeLessThanOrEqual(8.7);
  });
});

describe('Fever shake', () => {
  test('none below 4x, gentle at 4x, capped at Overdrive / 5x', () => {
    expect(getFeverShake({ active: true, multiplier: 3.5 })).toBeNull();
    expect(getFeverShake({ active: true, multiplier: 4 })).toEqual({ amplitudePx: 0.6, periodS: 0.6 });
    expect(getFeverShake({ active: true, multiplier: 5 })).toEqual({ amplitudePx: FEVER_SHAKE_MAX_PX, periodS: 0.5 });
    expect(getFeverShake({ active: true, multiplier: 3, overdriveActive: true }).amplitudePx).toBe(FEVER_SHAKE_MAX_PX);
    expect(getFeverShake({ active: false, multiplier: 5 })).toBeNull();
  });

  test('never exceeds the cap or runs faster than 2 sways a second', () => {
    MULTIPLIERS.forEach((m) => {
      [false, true].forEach((od) => {
        const shake = getFeverShake({ active: true, multiplier: m, overdriveActive: od });
        if (!shake) return;
        expect(shake.amplitudePx).toBeLessThanOrEqual(FEVER_SHAKE_MAX_PX);
        expect(shake.periodS).toBeGreaterThanOrEqual(0.5);
        feverShakeKeyframes(shake).forEach((x) => expect(Math.abs(x)).toBeLessThanOrEqual(FEVER_SHAKE_MAX_PX));
      });
    });
    expect(FEVER_SHAKE_MAX_PX).toBeLessThanOrEqual(1);
  });

  test('reduced motion: no shake at all, no card glow pulse', () => {
    expect(getFeverShake({ active: true, multiplier: 5, overdriveActive: true, reducedMotion: true })).toBeNull();
    expect(feverShakeKeyframes(null)).toBeNull();
    expect(getFeverCardGlowAnimation({ active: true, multiplier: 5, overdriveActive: true, reducedMotion: true })).toBeNull();
  });

  test('keyframes start and end at rest, and a bogus amplitude is clamped', () => {
    const k = feverShakeKeyframes({ amplitudePx: 40, periodS: 0.5 });
    expect(k[0]).toBe(0);
    expect(k[k.length - 1]).toBe(0);
    expect(Math.max(...k.map(Math.abs))).toBe(FEVER_SHAKE_MAX_PX);
  });
});

describe('lock-in pop and card glow', () => {
  test('Classic / Weenie keep the original pop; Fever caps the popped size', () => {
    expect(getLockInScale({ fever: false })).toBe(LOCK_IN_SCALE);
    expect(getLockInScale({ fever: true, timerScale: 1 })).toBe(LOCK_IN_SCALE);
    const big = getLockInScale({ fever: true, timerScale: FEVER_TIMER_MAX_SCALE });
    expect(big).toBeLessThan(LOCK_IN_SCALE);
    expect(big * FEVER_TIMER_MAX_SCALE).toBeLessThanOrEqual(FEVER_LOCK_IN_MAX_EFFECTIVE + 0.001);
    expect(getLockInBrightness({ fever: true, multiplier: 4 })).toBeLessThan(getLockInBrightness({ fever: false }));
  });

  test('card glow is a slow box-shadow breath only at 3x+ / Overdrive', () => {
    expect(getFeverCardGlowAnimation({ active: true, multiplier: 2 })).toBeNull();
    expect(getFeverCardGlowAnimation({ active: true, multiplier: 3 })).toMatch(/^fire-glow 1\.8s/);
    expect(getFeverCardGlowAnimation({ active: true, multiplier: 5, overdriveActive: true })).toMatch(/^overdrive-glow 1\.6s/);
    expect(getFeverCardGlowAnimation({ active: false, multiplier: 5 })).toBeNull();
  });
});
