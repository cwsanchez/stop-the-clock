import React from 'react';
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

  return (
    <div
      data-testid="weenie-options"
      className="mt-5 mx-auto w-full max-w-xs flex flex-col gap-3 rounded-xl border border-amber-400/15 bg-amber-950/10 px-4 py-3 font-mono text-xs text-amber-200/80"
    >
      <label className="flex items-start gap-3 cursor-pointer">
        <input
          type="checkbox"
          checked={extraEasy}
          onChange={(e) => onExtraEasyChange(e.target.checked)}
          // After a mouse click, Space / Enter should press Start again.
          onClick={blurAfterPointerClick}
          className="mt-0.5 h-4 w-4 accent-amber-400 cursor-pointer"
        />
        <span>
          <span className="block text-amber-300 uppercase tracking-wider">Extra easy</span>
          <span className="block text-[11px] text-amber-200/60">
            ±{csToSeconds(STOP_TOLERANCE_CS.weenieExtraEasy)}s window (normally ±{csToSeconds(STOP_TOLERANCE_CS.weenie)}s). {UNRANKED_NOTE}
          </span>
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
