import React, { useState } from 'react';
import { CalendarDays, Play } from 'lucide-react';
import {
  DAILY_DIFFICULTIES, DAILY_DIFFICULTY, formatDateKey, getDailyRun, localDateKey,
} from '../../game/daily';
import { getDifficultyLabel } from '../../game/judge';
import { dailyHistory, getDailyRecord, getDailyStreak } from '../../lib/dailyBest';

export const DAILY_RULE = 'Retry as often as you like: your best score today counts. Saved on this device only.';

// The Daily Challenge entry on Journey's start screen: today's date, the
// format, an Easy / Normal toggle (same seed; Normal by default), the
// attempt rule, today's best for the selected difficulty and a short
// history. `onStart(difficulty)` starts the run.
export default function DailyChallengeCard({ onStart }) {
  const [difficulty, setDifficulty] = useState(DAILY_DIFFICULTY);
  const today = localDateKey();
  const run = getDailyRun(today, difficulty);
  const record = getDailyRecord(today, undefined, difficulty);
  const streak = getDailyStreak(today);
  const past = dailyHistory(undefined, difficulty).filter((d) => d.date !== today);
  // Easy first, reading left to right from gentler to harder.
  const options = ['easy', ...DAILY_DIFFICULTIES.filter((d) => d !== 'easy')];

  return (
    <section
      aria-labelledby="daily-challenge-title"
      data-testid="daily-challenge-card"
      className="w-full max-w-xs rounded-2xl border border-amber-400/30 bg-amber-400/5 p-4 flex flex-col gap-2"
    >
      <div className="flex items-center gap-2">
        <CalendarDays size={18} className="text-amber-400 flex-shrink-0" aria-hidden="true" />
        <h3 id="daily-challenge-title" className="text-sm font-display uppercase tracking-wider text-amber-300">
          Daily Challenge
        </h3>
        <span className="ml-auto text-xs font-mono text-amber-200/80 whitespace-nowrap" data-testid="daily-date">
          {formatDateKey(today)}
        </span>
      </div>
      {/* Radios (not buttons): a segmented Easy / Normal switch. */}
      <div
        role="radiogroup"
        aria-label="Daily Challenge difficulty"
        data-testid="daily-difficulty"
        className="flex self-start rounded-lg border border-amber-400/30 overflow-hidden text-[11px] font-mono uppercase tracking-wider"
      >
        {options.map((key) => {
          const selected = key === difficulty;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={`daily-difficulty-${key}`}
              onClick={() => setDifficulty(key)}
              className={`px-3 py-1 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                selected ? 'bg-amber-400/20 text-amber-200' : 'text-gray-500 hover:text-amber-200/80'}`}
            >
              {getDifficultyLabel(key)}
            </button>
          );
        })}
      </div>
      <p className="text-[11px] font-mono text-gray-400">
        Today&apos;s seeded Journey on {getDifficultyLabel(run.mutators.difficulty)}: the same bosses, power-ups and
        perk offers for everyone (Easy and Normal share the seed; each has its own best).
      </p>
      <p className="text-[11px] font-mono text-amber-200/70" data-testid="daily-rule">{DAILY_RULE}</p>
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col">
          <span className="text-xs font-mono text-gray-400" data-testid="daily-best">
            Today&apos;s best{' '}
            <span className="text-base font-display tabular-nums text-amber-300">{record.best.toFixed(1)}</span>
            {record.attempts > 0 && (
              <span className="text-gray-500"> · {record.attempts} {record.attempts === 1 ? 'try' : 'tries'}</span>
            )}
          </span>
          {streak > 0 && (
            <span className="text-[11px] font-mono text-amber-300/80" data-testid="daily-streak">
              🔥 {streak}-day streak
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => onStart(difficulty)}
          data-testid="daily-start"
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl border font-mono text-xs uppercase tracking-wider text-amber-300 bg-amber-400/10 border-amber-400/40 hover:bg-amber-400/20 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
        >
          <Play size={14} aria-hidden="true" />
          Play Daily
        </button>
      </div>
      {past.length > 0 && (
        <details className="text-[11px] font-mono text-gray-500">
          <summary className="cursor-pointer">Recent days</summary>
          <ul className="mt-1 space-y-0.5" data-testid="daily-history">
            {past.map((d) => (
              <li key={d.date} className="flex justify-between tabular-nums">
                <span>{formatDateKey(d.date)}</span>
                <span className="text-gray-300">{d.best.toFixed(1)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
