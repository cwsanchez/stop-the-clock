import React from 'react';
import useSettingsStore from '../../stores/useSettingsStore';
import { blurAfterPointerClick } from '../../utils/motion';
import { STOP_TOLERANCE_CS, csToSeconds } from '../../utils/formatTime';

export const UNRANKED_NOTE = "Extra easy runs aren't ranked";

// Weenie Hut Jr's own settings, shown only before a game starts. The
// numbers come from the constants the judge uses.
export default function WeenieOptions({ onExtraEasyChange }) {
  const extraEasy = useSettingsStore((s) => s.weenieExtraEasy);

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
    </div>
  );
}
