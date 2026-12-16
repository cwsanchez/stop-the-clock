import React from 'react';
import AccuracyHistogram from './AccuracyHistogram';
import ShareButton from './ShareButton';
import { buildShareResult } from '../../game/shareText';
import { localDateKey } from '../../game/daily';

// The end-of-run block every mode shares: the accuracy histogram and the
// Share button. `entries` are the run's recorded presses (useRunStatsStore).
export default function RunSummary({
  mode, score, entries = [], extraEasy = false, difficulty = null, dailyDate = null, className = '',
}) {
  const result = buildShareResult({
    mode, score, entries, extraEasy, difficulty, dailyDate, date: localDateKey(),
  });
  return (
    <div data-testid="run-summary" className={`w-full flex flex-col items-center gap-3 ${className}`}>
      <AccuracyHistogram entries={entries} />
      <ShareButton result={result} />
    </div>
  );
}
