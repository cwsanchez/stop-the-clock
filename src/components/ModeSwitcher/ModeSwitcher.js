import React from 'react';
import { motion } from 'framer-motion';
import { Flame, Sparkles, Zap, Swords, CalendarDays } from 'lucide-react';
import useGameStore from '../../stores/useGameStore';
import useTimerStore from '../../stores/useTimerStore';
import useJourneyStore from '../../stores/useJourneyStore';
import useSettingsStore from '../../stores/useSettingsStore';
import { blurAfterPointerClick } from '../../utils/motion';
import { csToSeconds, getStopToleranceCs } from '../../utils/formatTime';
import { formatDateKey, localDateKey } from '../../game/daily';
import { getDailyRecord } from '../../lib/dailyBest';

const MODES = [
  { key: 'weenie', label: 'Casual', icon: Sparkles, color: 'text-amber-400' },
  { key: 'classic', label: 'Classic', icon: Flame, color: 'text-neon-cyan' },
  { key: 'fever', label: 'Fever', icon: Zap, color: 'text-red-400' },
  { key: 'journey', label: 'Journey', icon: Swords, color: 'text-purple-400' },
];

function getModeIndex(mode) {
  return MODES.findIndex(m => m.key === mode);
}

function getSliderStyle(mode) {
  const idx = getModeIndex(mode);
  const bgColors = {
    classic: 'bg-neon-cyan/10 border border-neon-cyan/20',
    weenie: 'bg-amber-400/10 border border-amber-400/20',
    fever: 'bg-red-500/10 border border-red-500/20',
    journey: 'bg-purple-500/10 border border-purple-500/20',
  };
  return {
    className: `absolute top-1 bottom-1 rounded-xl transition-colors duration-300 ${bgColors[mode]}`,
    x: `${idx * 100}%`,
    width: 'calc(25% - 3px)',
    left: '4px',
  };
}

// A shortcut to today's Daily Challenge (on Journey's start screen), with
// the date and today's local best.
function DailyChallengeLink({ disabled, onOpen }) {
  const today = localDateKey();
  const { best } = getDailyRecord(today);
  return (
    <button
      type="button"
      onClick={(e) => {
        blurAfterPointerClick(e);
        onOpen();
      }}
      disabled={disabled}
      data-testid="daily-link"
      className="inline-flex flex-nowrap justify-center max-w-full items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-full sm:rounded-2xl border border-amber-400/30 bg-amber-400/5 text-amber-300 font-mono text-[11px] sm:text-xs whitespace-nowrap hover:bg-amber-400/15 transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
    >
      <CalendarDays size={13} className="shrink-0" aria-hidden="true" />
      <span className="uppercase tracking-normal sm:tracking-wider shrink-0">Daily Challenge</span>
      <span className="text-amber-200/70 truncate">{formatDateKey(today)} · best {best.toFixed(1)}</span>
    </button>
  );
}

export default function ModeSwitcher({ resetTimerLoop } = {}) {
  const { mode, setMode, feverRunActive } = useGameStore();
  const { phase } = useTimerStore();
  const { journeyActive } = useJourneyStore();
  const extraEasy = useSettingsStore((s) => s.weenieExtraEasy);
  const disabled = phase === 'running' || feverRunActive || journeyActive;

  const handleSwitch = (newMode) => {
    if (disabled || newMode === mode) return;
    if (mode === 'journey') {
      useJourneyStore.getState().resetJourney();
    }
    if (resetTimerLoop) resetTimerLoop();
    useTimerStore.getState().resetTimer();
    setMode(newMode);
  };

  const sliderStyle = getSliderStyle(mode);

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center gap-3 mb-6"
    >
      <span className="text-xs font-mono uppercase tracking-[0.3em] text-gray-500">
        Game Mode
      </span>
      <div className="relative flex items-center w-full sm:w-auto bg-dark-800/60 border border-gray-800/60 rounded-2xl p-1">
        <motion.div
          className={sliderStyle.className}
          animate={{ x: sliderStyle.x }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          style={{ left: sliderStyle.left, width: sliderStyle.width }}
        />

        {MODES.map(({ key, label, icon: Icon, color }) => (
          <button
            key={key}
            onClick={(e) => {
              // Don't let the clicked tab keep focus: the next Space / Enter
              // should press Start, not re-activate this tab.
              blurAfterPointerClick(e);
              handleSwitch(key);
            }}
            disabled={disabled}
            className={`relative z-10 flex flex-1 flex-col sm:flex-row sm:min-w-[8rem] justify-center items-center gap-1 sm:gap-2 px-2 sm:px-4 py-2 sm:py-2.5 rounded-xl font-mono text-[10px] sm:text-sm uppercase tracking-wide sm:tracking-wider transition-all duration-300 disabled:cursor-not-allowed ${
              mode === key ? color : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <Icon size={16} className="flex-shrink-0" />
            <span className="whitespace-nowrap">{label}</span>
          </button>
        ))}
      </div>

      {mode !== 'journey' && (
        <DailyChallengeLink disabled={disabled} onOpen={() => handleSwitch('journey')} />
      )}

      {mode === 'weenie' && (
        <motion.p
          initial={{ opacity: 0, y: -5 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-xs font-mono text-amber-400/70"
        >
          ±{csToSeconds(getStopToleranceCs('weenie', { extraEasy }))}s forgiveness{extraEasy ? ' (extra easy)' : ''} — you got this! ✨
        </motion.p>
      )}

      {mode === 'fever' && (
        <motion.p
          initial={{ opacity: 0, y: -5 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-xs font-mono text-red-400/70"
        >
          Nonstop timer — keep hitting to build your multiplier! 🔥
        </motion.p>
      )}

      {mode === 'journey' && (
        <motion.p
          initial={{ opacity: 0, y: -5 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-xs font-mono text-purple-400/70"
        >
          5 lives — defeat mini-bosses, complete objectives, survive the journey! ⚔️
        </motion.p>
      )}
    </motion.div>
  );
}
