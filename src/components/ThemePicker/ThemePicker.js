import React, { useEffect, useRef, useState } from 'react';
import { Palette } from 'lucide-react';
import useSettingsStore from '../../stores/useSettingsStore';
import { THEME_PRESETS, getThemePreset } from '../../lib/themePresets';
import { blurAfterPointerClick } from '../../utils/motion';

// Header button that opens a compact 2×2 popover of background colour
// presets. The popover opens from the button's left edge (it is the first
// item in the header's button row), so it stays on screen at 360px wide.
// Closes on Escape, outside click, tabbing away, or a pick.
export default function ThemePicker() {
  const themePreset = useSettingsStore((s) => s.themePreset);
  const setThemePreset = useSettingsStore((s) => s.setThemePreset);
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const current = getThemePreset(themePreset);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      if (triggerRef.current) triggerRef.current.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const pick = (e, key) => {
    setThemePreset(key);
    setOpen(false);
    // Mouse / touch: drop focus so Space / Enter go back to the game.
    // Keyboard: return focus to the palette button.
    if (e.detail !== 0) blurAfterPointerClick(e);
    else if (triggerRef.current) triggerRef.current.focus();
  };

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(e) => {
        if (open && rootRef.current && e.relatedTarget && !rootRef.current.contains(e.relatedTarget)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          blurAfterPointerClick(e);
          setOpen((v) => !v);
        }}
        aria-label="Background colour"
        aria-expanded={open}
        aria-controls="theme-picker-popover"
        title={`Background colour: ${current.label}`}
        data-testid="theme-picker-button"
        className="relative flex items-center justify-center p-2 rounded-lg border border-gray-800 text-gray-400 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
      >
        <Palette size={16} />
        <span
          aria-hidden="true"
          className="absolute bottom-1 right-1 w-1.5 h-1.5 rounded-full"
          style={{ background: current.swatch }}
        />
      </button>
      {open && (
        <div
          id="theme-picker-popover"
          role="group"
          aria-label="Background colour"
          data-testid="theme-picker-popover"
          className="absolute left-0 top-full mt-2 z-50 w-44 grid grid-cols-2 gap-1.5 p-2 rounded-xl border border-gray-700/60 bg-dark-800/95 backdrop-blur-sm shadow-2xl"
        >
          {THEME_PRESETS.map((p) => {
            const selected = p.key === themePreset;
            return (
              <button
                key={p.key}
                type="button"
                aria-pressed={selected}
                data-testid={`theme-preset-${p.key}`}
                onClick={(e) => pick(e, p.key)}
                className="flex items-center gap-2 px-2 py-1.5 rounded-lg border text-[11px] font-mono uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                style={{
                  color: selected ? '#fff' : '#9ca3af',
                  borderColor: selected ? `${p.swatch}80` : 'transparent',
                  background: selected ? `${p.swatch}1f` : 'transparent',
                }}
              >
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 shrink-0 rounded-full"
                  style={{
                    background: p.swatch,
                    boxShadow: selected ? `0 0 8px ${p.swatch}` : 'none',
                  }}
                />
                {p.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
