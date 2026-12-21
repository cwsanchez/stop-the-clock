// M6 Fever high-streak polish on the real Timer: no clipped glow box behind
// the minutes / seconds digits, capped digit growth, bounded shake.
import { render, screen, act } from '@testing-library/react';
import Timer from './Timer';
import useGameStore from '../../stores/useGameStore';
import useTimerStore from '../../stores/useTimerStore';
import { FEVER_SHAKE_MAX_PX, FEVER_TIMER_MAX_SCALE } from '../../game/feverVisuals';

function feverAt(multiplier, { overdrive = false } = {}) {
  act(() => {
    useGameStore.setState({
      mode: 'fever',
      feverRunActive: true,
      currentMultiplier: multiplier,
      totalHits: 20,
      feverOverdriveActive: overdrive,
      feverOverdriveEndMs: overdrive ? 30_000 : 0,
    });
    useTimerStore.setState({ elapsedMs: 22_480, phase: 'running', running: true });
  });
}

afterEach(() => {
  act(() => {
    useGameStore.setState({ mode: 'classic', feverRunActive: false, currentMultiplier: 1, feverOverdriveActive: false });
    useTimerStore.setState({ elapsedMs: 0, phase: 'idle', running: false });
  });
});

test('the minutes / seconds digit rolls are not clipped boxes (the glow is never cut into a rectangle)', () => {
  render(<Timer />);
  feverAt(5, { overdrive: true });
  ['min', 'sec'].forEach((label) => {
    const roll = screen.getByTestId(`timer-${label}-roll`);
    expect(roll.className).not.toMatch(/overflow-hidden/);
  });
  expect(screen.getByTestId('timer-sec')).toHaveAttribute('data-value', '22');
  // Gold Overdrive digits keep their (now tight) glow class.
  expect(screen.getByTestId('timer-digits').className).toMatch(/text-shadow-fever-overdrive/);
});

test('digit growth is capped and the Timer sizes itself to its container', () => {
  render(<Timer />);
  feverAt(2);
  const root = screen.getByTestId('timer-root');
  expect(root).toHaveAttribute('data-timer-scale', '1');
  expect(root.style.containerType).toBe('inline-size');
  feverAt(5, { overdrive: true });
  expect(Number(root.getAttribute('data-timer-scale'))).toBe(FEVER_TIMER_MAX_SCALE);
  // No breakpoint text-size classes that grow to 10rem any more.
  expect(screen.getByTestId('timer-digits').className).not.toMatch(/text-\[10rem\]|text-9xl|text-8xl/);
});

test('shake: none below 4x, at most FEVER_SHAKE_MAX_PX at 5x / Overdrive', () => {
  render(<Timer />);
  feverAt(3.5);
  const root = screen.getByTestId('timer-root');
  expect(root).toHaveAttribute('data-shake-px', '0');
  feverAt(5, { overdrive: true });
  expect(Number(root.getAttribute('data-shake-px'))).toBeLessThanOrEqual(FEVER_SHAKE_MAX_PX);
  expect(Number(root.getAttribute('data-shake-px'))).toBeGreaterThan(0);
});

test('reduced motion: no Fever shake even at 5x', () => {
  window.matchMedia = jest.fn(() => ({
    matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn(), addListener: jest.fn(), removeListener: jest.fn(),
  }));
  try {
    render(<Timer />);
    feverAt(5, { overdrive: true });
    expect(screen.getByTestId('timer-root')).toHaveAttribute('data-shake-px', '0');
  } finally {
    delete window.matchMedia;
  }
});
