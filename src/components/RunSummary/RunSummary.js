import React from 'react';
import AccuracyHistogram from './AccuracyHistogram';
import ShareButton from './ShareButton';
import { buildShareResult } from '../../game/shareText';
import { localDateKey } from '../../game/daily';

// The end-of-run block every mode shares: the accuracy histogram and the
// Share button. `entries` are the run's recorded presses (useRunStatsStore).
export default function RunSummary({
  mode, score, entries = [], extraEasy = false, difficulty = null, dailyDate = null, mutators = null, centerLabel = ':00', className = '',
}) {
  const activeMutators = Array.isArray(mutators) && mutators.length > 0 ? mutators : null;
  const result = buildShareResult({
    mode, score, entries, extraEasy, difficulty, dailyDate, mutators: activeMutators, date: localDateKey(),
  });
  return (
    <div data-testid="run-summary" className={`w-full flex flex-col items-center gap-3 ${className}`}>
      {activeMutators && (
        <div
          data-testid="run-summary-mutators"
          className="flex flex-wrap items-center justify-center gap-1.5"
        >
          {activeMutators.map((label) => (
            <span
              key={label}
              className={`px-2 py-0.5 rounded-full border text-[10px] font-mono uppercase tracking-wider ${
                mode === 'weenie'
                  ? 'border-amber-400/30 bg-amber-400/10 text-amber-300/90'
                  : mode === 'fever'
                    ? 'border-red-400/30 bg-red-400/10 text-red-300/90'
                    : 'border-neon-cyan/30 bg-neon-cyan/10 text-neon-cyan/90'
              }`}
            >
              {label}
            </span>
          ))}
        </div>
      )}
      <AccuracyHistogram entries={entries} centerLabel={centerLabel} />
      <ShareButton result={result} />
    </div>
  );
}
