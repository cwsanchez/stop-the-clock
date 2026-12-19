import { render, screen, act } from '@testing-library/react';
import JourneyStageCanvas, {
  JOURNEY_PALETTES,
  FEVER_PALETTES,
  CLASSIC_PALETTES,
  WEENIE_PALETTES,
  getPaletteForTier,
  getStageTuning,
  streakToStageMultiplier,
  computeStageEnergy,
  getEnergyTier,
} from './JourneyStageCanvas';
import { emitStageFx } from './stageFx';
import useSettingsStore from '../../stores/useSettingsStore';
import { getThemePreset } from '../../lib/themePresets';

function createMockCtx() {
  const grad = { addColorStop: jest.fn() };
  return {
    setTransform: jest.fn(),
    clearRect: jest.fn(),
    fillRect: jest.fn(),
    beginPath: jest.fn(),
    arc: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    stroke: jest.fn(),
    fill: jest.fn(),
    save: jest.fn(),
    restore: jest.fn(),
    drawImage: jest.fn(),
    createRadialGradient: jest.fn(() => grad),
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
  };
}

function mockMatchMedia(reduced) {
  window.matchMedia = jest.fn(() => ({
    matches: reduced,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
}

beforeEach(() => {
  act(() => { useSettingsStore.setState({ themePreset: 'purple' }); });
});

afterEach(() => {
  delete window.matchMedia;
  jest.restoreAllMocks();
});

describe('stage themes and background presets (pure)', () => {
  test('Classic and Weenie have their own palettes; Journey and Fever are unchanged', () => {
    expect(getPaletteForTier(1, 'classic')).toBe(CLASSIC_PALETTES[0]);
    expect(getPaletteForTier(2, 'weenie')).toBe(WEENIE_PALETTES[1]);
    expect(getPaletteForTier(1, 'journey')).toBe(JOURNEY_PALETTES[0]);
    expect(getPaletteForTier(4, 'fever')).toBe(FEVER_PALETTES[3]);
    expect(getStageTuning('journey')).toMatchObject({ maxEnergy: 1, fx: 1, glow: 1, centerY: 0.48, bounce: 0 });
    expect(getStageTuning('fever')).toMatchObject({ maxEnergy: 1, fx: 1, glow: 1, centerY: 0.36, bounce: 0 });
    expect(getStageTuning('unknown')).toBe(getStageTuning('journey'));
  });

  test('Classic stays calmer than Weenie, which stays calmer than Fever', () => {
    const classic = getStageTuning('classic');
    const weenie = getStageTuning('weenie');
    expect(classic.maxEnergy).toBeLessThan(weenie.maxEnergy);
    expect(weenie.maxEnergy).toBeLessThan(getStageTuning('fever').maxEnergy);
    expect(classic.fx).toBeLessThan(weenie.fx);
    expect(weenie.bounce).toBeGreaterThan(classic.bounce);

    // Streak energy builds over ten hits, then holds; caps keep tiers low.
    expect(streakToStageMultiplier(0)).toBe(1);
    expect(streakToStageMultiplier(10)).toBe(3);
    expect(streakToStageMultiplier(40)).toBe(3);
    const capped = (theme) => Math.min(computeStageEnergy({ multiplier: streakToStageMultiplier(40) }), getStageTuning(theme).maxEnergy);
    expect(getEnergyTier(capped('classic'))).toBeLessThanOrEqual(2);
    expect(getEnergyTier(capped('weenie'))).toBeLessThanOrEqual(2);
  });

  test('Purple leaves palettes untouched; other presets tint, Weenie / Fever less than Journey / Classic', () => {
    expect(getPaletteForTier(1, 'journey', getThemePreset('purple').tint)).toBe(JOURNEY_PALETTES[0]);

    const blue = getThemePreset('blue').tint;
    const tinted = getPaletteForTier(1, 'journey', blue);
    expect(tinted.primary).not.toEqual(JOURNEY_PALETTES[0].primary);
    // Cached: the draw loop gets the same object every frame.
    expect(getPaletteForTier(1, 'journey', blue)).toBe(tinted);

    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const shift = (theme, palettes) => dist(getPaletteForTier(1, theme, blue).primary, palettes[0].primary)
      / dist(palettes[0].primary, blue);
    expect(shift('fever', FEVER_PALETTES)).toBeLessThan(shift('journey', JOURNEY_PALETTES));
    expect(shift('weenie', WEENIE_PALETTES)).toBeLessThan(shift('classic', CLASSIC_PALETTES));
    // Fever still reads fiery under Emerald: red stays its strongest channel.
    const emberFever = getPaletteForTier(4, 'fever', getThemePreset('emerald').tint).primary;
    expect(emberFever[0]).toBeGreaterThan(emberFever[1]);
  });
});

describe('Classic / Weenie stage canvas', () => {
  test('handles getContext returning null without scheduling RAF', () => {
    mockMatchMedia(false);
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const rafSpy = jest.spyOn(window, 'requestAnimationFrame');
    render(<JourneyStageCanvas theme="classic" channel="classic" active />);
    const canvas = screen.getByTestId('classic-stage-canvas');
    expect(canvas).toHaveClass('pointer-events-none', 'z-0');
    expect(rafSpy).not.toHaveBeenCalled();
    expect(() => emitStageFx({ type: 'hit', channel: 'classic', tier: 'perfect' })).not.toThrow();
  });

  test('reduced motion: static backdrop, no loop; the static colours follow the preset', () => {
    mockMatchMedia(true);
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(createMockCtx());
    const rafSpy = jest.spyOn(window, 'requestAnimationFrame');
    render(<JourneyStageCanvas theme="weenie" channel="weenie" active />);
    const canvas = screen.getByTestId('weenie-stage-canvas');
    expect(canvas).toHaveAttribute('data-backdrop', 'static');
    expect(rafSpy).not.toHaveBeenCalled();
    const purpleBg = canvas.style.backgroundColor;

    act(() => { useSettingsStore.setState({ themePreset: 'emerald' }); });
    expect(canvas).toHaveAttribute('data-theme-preset', 'emerald');
    expect(canvas.style.backgroundColor).not.toBe(purpleBg);
    expect(rafSpy).not.toHaveBeenCalled();
  });

  test.each(['classic', 'weenie'])('%s draws hit / miss / celebration FX only for its own channel, and stops cleanly', (theme) => {
    mockMatchMedia(false);
    const ctx = createMockCtx();
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    let pendingCb = null;
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      pendingCb = cb;
      return 7;
    });
    const cancelSpy = jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const { rerender, unmount } = render(
      <JourneyStageCanvas theme={theme} channel={theme} active beat="off" />,
    );
    let ts = 16;
    const frameArcs = () => {
      ctx.arc.mockClear();
      pendingCb(ts);
      ts += 16;
      return ctx.arc.mock.calls.length;
    };
    const baseline = frameArcs();
    expect(frameArcs()).toBe(baseline);

    // Other modes' events are ignored.
    emitStageFx({ type: 'hit', channel: 'journey', tier: 'perfect' });
    emitStageFx({ type: 'celebrate', channel: 'fever', kind: 'newBest' });
    expect(frameArcs()).toBe(baseline);

    // Its own hit adds shockwave rings (plus sparks drawn as stamps).
    ctx.drawImage.mockClear();
    emitStageFx({ type: 'hit', channel: theme, tier: 'perfect' });
    expect(frameArcs()).toBeGreaterThan(baseline);
    expect(ctx.drawImage).toHaveBeenCalled();

    expect(() => {
      emitStageFx({ type: 'miss', channel: theme });
      emitStageFx({ type: 'celebrate', channel: theme, kind: 'newBest', value: 3 });
      emitStageFx({ type: 'celebrate', channel: theme, kind: 'streak', value: 10, major: true });
      emitStageFx({ type: 'celebrate', channel: theme, kind: 'perfect' });
      for (let i = 0; i < 90; i++) frameArcs();
    }).not.toThrow();

    // Going idle hands over to the static backdrop and clears the last frame.
    ctx.clearRect.mockClear();
    rerender(<JourneyStageCanvas theme={theme} channel={theme} active={false} beat="off" />);
    expect(cancelSpy).toHaveBeenCalledWith(7);
    expect(ctx.clearRect).toHaveBeenCalled();
    expect(screen.getByTestId(`${theme}-stage-canvas`)).toHaveAttribute('data-backdrop', 'static');
    unmount();
  });
});
