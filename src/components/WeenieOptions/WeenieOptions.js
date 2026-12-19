import React, { useRef } from 'react';
import useSettingsStore, { START_GAP_MAX_MS, START_GAP_STEP_MS } from '../../stores/useSettingsStore';
import { blurAfterPointerClick } from '../../utils/motion';
import { STOP_TOLERANCE_CS, csToSeconds } from '../../utils/formatTime';

export const UNRANKED_NOTE = "Extra easy runs aren't ranked";

// Weenie Hut Jr's own settings, shown only before a game starts. The
// numbers come from the constants the judge uses.
export default function WeenieOptions({ onExtraEasyChange }) {
  const extraEasy = useSettingsStore((s) => s.weenieExtraEasy);
  const gapMs = useSettingsStore((s) => s.weenieStartGapMs);
  const setGapMs = useSettingsStore((s) => s.setWeenieStartGapMs);
  const gapText = `${(gapMs / 1000).toFixed(1)} s`;
  const pointerPress = useRef(false);

  return (
    <div
      data-testid="weenie-options"
      className="mt-5 mx-auto w-full max-w-xs flex flex-col gap-3 rounded-xl border border-amber-400/15 bg-amber-950/10 px-4 py-3 font-mono text-xs text-amber-200/80"
    >
      {/* A real checkbox (so Space toggles it and the label names it), drawn
          as a pill switch: the input is visually hidden and the track /
          knob follow its checked and focus state through Tailwind `peer`. */}
      <label
        className="flex items-start justify-between gap-3 cursor-pointer"
        onPointerDown={() => { pointerPress.current = true; }}
      >
        <span>
          <span className="block text-amber-300 uppercase tracking-wider">Extra easy</span>
          <span className="block text-[11px] text-amber-200/60">
            ±{csToSeconds(STOP_TOLERANCE_CS.weenieExtraEasy)}s window (normally ±{csToSeconds(STOP_TOLERANCE_CS.weenie)}s). {UNRANKED_NOTE}
          </span>
        </span>
        <span className="relative mt-0.5 shrink-0 inline-flex">
          <input
            type="checkbox"
            data-testid="weenie-extra-easy-switch"
            checked={extraEasy}
            onChange={(e) => onExtraEasyChange(e.target.checked)}
            // After a mouse click, Space / Enter should press Start again.
            // The visible switch is a label, and a label-forwarded click may
            // carry detail 0, so a pointer press on the label also counts.
            onClick={(e) => {
              if (pointerPress.current) e.currentTarget.blur();
              else blurAfterPointerClick(e);
              pointerPress.current = false;
            }}
            onKeyDown={() => { pointerPress.current = false; }}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            data-testid="weenie-extra-easy-track"
            className="block w-10 h-[22px] rounded-full border border-amber-400/25 bg-dark-800/70 transition-all duration-200 peer-checked:bg-amber-400/25 peer-checked:border-amber-400/70 peer-checked:shadow-[0_0_12px_rgba(251,191,36,0.35)] peer-focus-visible:ring-2 peer-focus-visible:ring-amber-300/70 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-dark-900"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-[3px] left-[3px] w-4 h-4 rounded-full bg-amber-200/50 transition-all duration-200 peer-checked:translate-x-[18px] peer-checked:bg-amber-300 peer-checked:shadow-[0_0_8px_rgba(252,211,77,0.8)]"
          />
        </span>
      </label>
      <div className="flex flex-col gap-1">
        <label htmlFor="weenie-start-gap" className="flex justify-between">
          <span className="text-amber-300 uppercase tracking-wider">Countdown: {gapText}</span>
        </label>
        <input
          id="weenie-start-gap"
          type="range"
          min={0}
          max={START_GAP_MAX_MS}
          step={START_GAP_STEP_MS}
          value={gapMs}
          aria-valuetext={gapText}
          onChange={(e) => setGapMs(Number(e.target.value))}
          // After dragging with a mouse, Space / Enter should press Start
          // again; keyboard users keep focus to use the arrow keys.
          onPointerUp={(e) => e.currentTarget.blur()}
          className="w-full accent-amber-400 cursor-pointer"
        />
        <span className="text-[11px] text-amber-200/60">
          {gapMs > 0 ? 'Seconds to get ready before the clock starts' : 'The clock starts as soon as you press Start'}
        </span>
      </div>
    </div>
  );
}
