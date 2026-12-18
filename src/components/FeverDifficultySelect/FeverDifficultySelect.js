import React from 'react';
import { motion } from 'framer-motion';
import useSettingsStore from '../../stores/useSettingsStore';
import useGameStore from '../../stores/useGameStore';
import { FEVER_DIFFICULTIES, getFeverToleranceCs } from '../../game/judge';
import { blurAfterPointerClick } from '../../utils/motion';

export const FEVER_EASY_NOTE = "Easy runs aren't on the Fever leaderboard";

const DIFFICULTY_STYLE = {
  normal: { color: '#f87171', icon: '🔥' },
  easy: { color: '#4ade80', icon: '🌿' },
};

function formatTolerance(cs) {
  return `±${(cs / 100).toFixed(2)}s`;
}

// Compact Normal / Easy picker for Fever Mode, shown only while idle.
export default function FeverDifficultySelect() {
  const feverDifficulty = useSettingsStore((s) => s.feverDifficulty);
  const setFeverDifficulty = useSettingsStore((s) => s.setFeverDifficulty);
  const feverRunActive = useGameStore((s) => s.feverRunActive);

  return (
    <div
      data-testid="fever-difficulty-select"
      className="mt-5 mx-auto w-full max-w-xs flex flex-col gap-2"
    >
      <span className="text-[11px] font-mono uppercase tracking-[0.25em] text-gray-500 text-center">
        Difficulty
      </span>
      <div
        role="group"
        aria-label="Fever difficulty"
        className="grid grid-cols-2 gap-2 w-full"
      >
        {FEVER_DIFFICULTIES.map((d) => {
          const active = feverDifficulty === d.key;
          const style = DIFFICULTY_STYLE[d.key];
          const tol = formatTolerance(getFeverToleranceCs(d.key));
          return (
            <motion.button
              key={d.key}
              type="button"
              whileHover={feverRunActive ? undefined : { scale: 1.02 }}
              whileTap={feverRunActive ? undefined : { scale: 0.98 }}
              disabled={feverRunActive}
              aria-pressed={active}
              data-testid={`fever-difficulty-${d.key}`}
              onClick={(e) => {
                // Keep Space / Enter bound to Start Fever after a mouse click.
                blurAfterPointerClick(e);
                if (!feverRunActive) setFeverDifficulty(d.key);
              }}
              className="min-w-0 flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              style={{
                background: active ? `${style.color}15` : 'rgba(18,18,26,0.5)',
                borderColor: active ? `${style.color}50` : 'rgba(75,75,100,0.3)',
                boxShadow: active ? `0 0 12px ${style.color}20` : 'none',
              }}
            >
              <div className="min-w-0 flex items-center gap-2">
                <span className="text-base leading-none shrink-0" aria-hidden="true">
                  {style.icon}
                </span>
                <div className="min-w-0 text-left">
                  <span
                    className="block text-xs sm:text-sm font-display uppercase tracking-wider truncate"
                    style={{ color: active ? style.color : '#9ca3af' }}
                  >
                    {d.label}
                  </span>
                  <span className="block text-[11px] font-mono text-gray-400 tabular-nums">
                    {tol}
                  </span>
                </div>
              </div>
              {active && (
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: style.color }}
                  aria-hidden="true"
                />
              )}
            </motion.button>
          );
        })}
      </div>
      {feverDifficulty === 'easy' && (
        <p data-testid="fever-easy-hint" className="text-[11px] font-mono text-green-300/70 text-center">
          {FEVER_EASY_NOTE}
        </p>
      )}
    </div>
  );
}
