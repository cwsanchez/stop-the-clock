// Background colour presets. Purple is the original look and changes
// nothing; the others retint the page background, the ambient blobs
// (CSS in index.css, keyed off <html data-theme>) and the stage canvas
// palette (stageMath.getPaletteForTier).
//
// public/index.html repeats these keys in a tiny inline script so the
// saved preset is applied before the first paint; keep the two in sync.
export const THEME_PRESETS = [
  { key: 'purple', label: 'Purple', swatch: '#a855f7', tint: null },
  { key: 'blue', label: 'Blue', swatch: '#3b82f6', tint: [59, 130, 246] },
  { key: 'ember', label: 'Ember', swatch: '#f97316', tint: [249, 115, 22] },
  { key: 'emerald', label: 'Emerald', swatch: '#10b981', tint: [16, 185, 129] },
];

export const DEFAULT_THEME_PRESET = 'purple';

const PRESET_KEYS = THEME_PRESETS.map((p) => p.key);

// Anything that isn't one of the four keys (old, corrupt, or missing)
// falls back to Purple.
export function normalizeThemePreset(value) {
  return PRESET_KEYS.includes(value) ? value : DEFAULT_THEME_PRESET;
}

export function getThemePreset(key) {
  return THEME_PRESETS.find((p) => p.key === key) || THEME_PRESETS[0];
}

// Purple leaves no attribute at all, so the default page is byte-for-byte
// the same CSS as before presets existed.
export function applyThemePreset(key) {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const preset = normalizeThemePreset(key);
  if (preset === DEFAULT_THEME_PRESET) {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = preset;
  }
}
