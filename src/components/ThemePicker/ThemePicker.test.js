import { render, screen, fireEvent, act } from '@testing-library/react';
import { SETTINGS_KEY, readThemePreset, readSettings, DEFAULT_SETTINGS } from '../../stores/useSettingsStore';
import useSettingsStore from '../../stores/useSettingsStore';
import { THEME_PRESETS, normalizeThemePreset, applyThemePreset } from '../../lib/themePresets';
import ThemePicker from './ThemePicker';

// A fresh store module, as on a page load, reading whatever is stored now.
function loadStore() {
  let store;
  jest.isolateModules(() => {
    store = require('../../stores/useSettingsStore').default;
  });
  return store;
}

const stored = () => JSON.parse(localStorage.getItem(SETTINGS_KEY));
const htmlTheme = () => document.documentElement.dataset.theme;

beforeEach(() => {
  localStorage.clear();
  applyThemePreset('purple');
  act(() => { useSettingsStore.setState({ themePreset: 'purple' }); });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('background colour presets: storage', () => {
  test('offers exactly Purple, Blue, Ember and Emerald, defaulting to Purple', () => {
    expect(THEME_PRESETS.map((p) => p.label)).toEqual(['Purple', 'Blue', 'Ember', 'Emerald']);
    expect(readThemePreset()).toBe('purple');
    expect(loadStore().getState().themePreset).toBe('purple');
    // Purple is the original look: no data-theme attribute at all.
    expect(htmlTheme()).toBeUndefined();
  });

  test('a picked preset survives a reload and is applied to <html> as the store loads', () => {
    loadStore().getState().setThemePreset('emerald');
    expect(stored()).toEqual({ themePreset: 'emerald' });
    expect(htmlTheme()).toBe('emerald');

    applyThemePreset('purple'); // as on a fresh page
    expect(htmlTheme()).toBeUndefined();
    const again = loadStore().getState();
    expect(again.themePreset).toBe('emerald');
    expect(htmlTheme()).toBe('emerald');
  });

  test('switching back to Purple removes the attribute', () => {
    const store = loadStore();
    store.getState().setThemePreset('ember');
    expect(htmlTheme()).toBe('ember');
    store.getState().setThemePreset('purple');
    expect(htmlTheme()).toBeUndefined();
    expect(stored()).toEqual({ themePreset: 'purple' });
  });

  test('saving a preset keeps the other settings (and they keep it)', () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ muted: true, weenieStartGapMs: 1500 }));
    const store = loadStore();
    store.getState().setThemePreset('blue');
    expect(stored()).toEqual({ muted: true, weenieStartGapMs: 1500, themePreset: 'blue' });
    store.getState().setWeenieExtraEasy(true);
    expect(stored()).toEqual({ muted: true, weenieStartGapMs: 1500, themePreset: 'blue', weenieExtraEasy: true });
    // The gameplay settings keep their own shape.
    expect(Object.keys(readSettings())).toEqual(Object.keys(DEFAULT_SETTINGS));
  });

  test('unknown or corrupt stored values fall back to Purple', () => {
    ['neon', '', 42, null, true, ['blue'], { key: 'blue' }].forEach((v) => {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ themePreset: v }));
      expect(readThemePreset()).toBe('purple');
    });
    ['{not json', '[1,2]', '"blue"', 'null'].forEach((raw) => {
      localStorage.setItem(SETTINGS_KEY, raw);
      expect(readThemePreset()).toBe('purple');
      expect(loadStore().getState().themePreset).toBe('purple');
      expect(htmlTheme()).toBeUndefined();
    });
    expect(normalizeThemePreset('emerald')).toBe('emerald');
    expect(normalizeThemePreset('EMERALD')).toBe('purple');

    const store = loadStore();
    store.getState().setThemePreset('sparkly');
    expect(store.getState().themePreset).toBe('purple');
  });

  test('storage errors never break the picker: reads fall back, writes still apply for this visit', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    const store = loadStore();
    expect(store.getState().themePreset).toBe('purple');
    expect(() => store.getState().setThemePreset('blue')).not.toThrow();
    expect(store.getState().themePreset).toBe('blue');
    expect(htmlTheme()).toBe('blue');
  });
});

describe('background colour presets: header picker', () => {
  const trigger = () => screen.getByRole('button', { name: 'Background colour' });
  const popover = () => screen.queryByTestId('theme-picker-popover');

  test('opens a labelled group of four swatches with the current one pressed', () => {
    render(<ThemePicker />);
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(popover()).not.toBeInTheDocument();

    fireEvent.click(trigger());
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('group', { name: 'Background colour' })).toBe(popover());
    const swatches = ['Purple', 'Blue', 'Ember', 'Emerald'].map((name) => screen.getByRole('button', { name }));
    expect(swatches.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false']);
  });

  test('a mouse pick applies, saves, closes and drops focus so Space / Enter drive the game', () => {
    render(<ThemePicker />);
    fireEvent.click(trigger(), { detail: 1 });
    const blue = screen.getByRole('button', { name: 'Blue' });
    blue.focus();
    fireEvent.click(blue, { detail: 1 });
    expect(useSettingsStore.getState().themePreset).toBe('blue');
    expect(stored()).toEqual({ themePreset: 'blue' });
    expect(htmlTheme()).toBe('blue');
    expect(popover()).not.toBeInTheDocument();
    expect(document.activeElement).toBe(document.body);

    fireEvent.click(trigger(), { detail: 1 });
    expect(screen.getByRole('button', { name: 'Blue' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('a keyboard pick returns focus to the palette button', () => {
    render(<ThemePicker />);
    fireEvent.click(trigger(), { detail: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Ember' }), { detail: 0 });
    expect(useSettingsStore.getState().themePreset).toBe('ember');
    expect(document.activeElement).toBe(trigger());
  });

  test('closes on Escape (focus back on the button) and on an outside click, without changing the preset', () => {
    render(
      <div>
        <ThemePicker />
        <p data-testid="outside">elsewhere</p>
      </div>,
    );
    fireEvent.click(trigger());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(popover()).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger());

    fireEvent.click(trigger());
    fireEvent.pointerDown(screen.getByTestId('outside'));
    expect(popover()).not.toBeInTheDocument();
    expect(useSettingsStore.getState().themePreset).toBe('purple');
  });
});
