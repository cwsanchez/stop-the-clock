import { render, screen } from '@testing-library/react';
import { HitTierLabel, formatHitOffsetMs } from './JourneyHud';
import { HIT_TIERS } from '../../game/judge';

describe('HitTierLabel ms rounding', () => {
  test('rounds floating-point late offset cleanly without float noise', () => {
    // 24.100000000149011 - 9 = 15.100000000149011 -> 15ms late
    expect(formatHitOffsetMs(24.100000000149011)).toBe('15ms late');
    render(
      <HitTierLabel
        feedback={{ n: 1, tier: HIT_TIERS.GREAT, offsetMs: 24.100000000149011, motion: false }}
      />,
    );
    expect(screen.getByTestId('hit-tier')).toHaveTextContent('GREAT · 15ms late');
  });

  test('rounds floating-point early offset cleanly to whole ms', () => {
    expect(formatHitOffsetMs(-15.600000000149012)).toBe('16ms early');
    render(
      <HitTierLabel
        feedback={{ n: 2, tier: HIT_TIERS.GOOD, offsetMs: -15.600000000149012, motion: false }}
      />,
    );
    expect(screen.getByTestId('hit-tier')).toHaveTextContent('GOOD · 16ms early');
  });

  test('never displays 0ms for a non-perfect hit', () => {
    expect(formatHitOffsetMs(-0.2)).toBe('1ms early');
    expect(formatHitOffsetMs(-0.0001)).toBe('1ms early');
    expect(formatHitOffsetMs(9.4)).toBe('1ms late');
    expect(formatHitOffsetMs(10.0000000001)).toBe('1ms late');

    render(
      <HitTierLabel
        feedback={{ n: 3, tier: HIT_TIERS.GREAT, offsetMs: -0.2, motion: false }}
      />,
    );
    expect(screen.getByTestId('hit-tier')).toHaveTextContent('GREAT · 1ms early');
  });

  test('PERFECT hits omit the ms offset and show streak when >= 2', () => {
    render(
      <HitTierLabel
        feedback={{ n: 4, tier: HIT_TIERS.PERFECT, offsetMs: 3.14159, perfectStreak: 3, motion: false }}
      />,
    );
    expect(screen.getByTestId('hit-tier')).toHaveTextContent('PERFECT ×3');
  });
});
