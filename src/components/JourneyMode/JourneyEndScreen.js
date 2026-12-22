import React, { useCallback, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Swords, Target, Clock, TrendingUp, Trophy, RotateCcw, Zap } from 'lucide-react';
import useJourneyStore, { OBJECTIVES, BOSS_DEFEAT_POINTS } from '../../stores/useJourneyStore';
import useAuthStore from '../../stores/useAuthStore';
import useGameStore from '../../stores/useGameStore';
import { supabaseConfigured } from '../../lib/supabaseClient';
import { getDifficultyLabel, getDifficultyScoreMultiplier } from '../../game/judge';
import { formatBestDelta } from '../../game/bestDelta';
import useRunStatsStore from '../../stores/useRunStatsStore';
import RunSummary from '../RunSummary/RunSummary';
import { formatDateKey } from '../../game/daily';
import { getDailyStreak } from '../../lib/dailyBest';
import { DAILY_RULE } from '../DailyChallenge/DailyChallengeCard';
import { RETRY_ARM_DELAY_MS } from '../Controls/Controls';

// A Daily Challenge run's result: today's best (kept on this device only).
function DailyResult({ daily, result }) {
  const best = result ? result.best : 0;
  const streak = getDailyStreak(daily.date);
  return (
    <div
      data-testid="daily-result"
      className="w-full rounded-xl border border-amber-400/30 bg-amber-400/5 p-3 text-center font-mono"
    >
      <span className="block text-[10px] uppercase tracking-wider text-amber-300/80">
        Daily Challenge · {getDifficultyLabel(daily.mutators?.difficulty)} · {formatDateKey(daily.date)}
      </span>
      <span className="block text-sm text-gray-300 mt-1">
        Today&apos;s best <span className="font-display tabular-nums text-amber-300">{best.toFixed(1)}</span>
        {result && result.attempts > 0 && (
          <span className="text-gray-500"> · {result.attempts} {result.attempts === 1 ? 'try' : 'tries'}</span>
        )}
      </span>
      {result && result.isNewBest && (
        <span className="block text-xs text-neon-yellow mt-1">★ New best today! ★</span>
      )}
      {streak > 0 && (
        <span data-testid="daily-result-streak" className="block text-xs text-amber-300/90 mt-1">
          🔥 {streak}-day daily streak
        </span>
      )}
      <span className="block text-[10px] text-gray-500 mt-1">{DAILY_RULE} Not sent to the leaderboards.</span>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, color, delay }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      className="flex flex-col items-center p-2.5 rounded-xl bg-dark-800/50 border border-gray-800/50"
    >
      <Icon size={14} className={`${color} mb-1`} />
      <span className={`text-lg font-display tabular-nums ${color}`}>{value}</span>
      <span className="text-[10px] text-gray-500 uppercase tracking-wider font-mono">{label}</span>
    </motion.div>
  );
}

function ObjectiveSummary({ powerUpsCollected, totalHits, bossesDefeated, delay }) {
  const values = [powerUpsCollected, totalHits, bossesDefeated];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      className="w-full rounded-xl bg-dark-800/50 border border-gray-800/50 p-3"
    >
      <span className="text-[10px] text-gray-500 uppercase tracking-wider font-mono block text-center mb-2">
        Objectives
      </span>
      <div className="flex gap-3">
        {OBJECTIVES.map((obj, i) => {
          const current = Math.min(values[i], obj.target);
          const complete = current >= obj.target;

          return (
            <div key={obj.id} className="flex flex-col items-center flex-1 min-w-0">
              <span className="text-sm mb-0.5">{obj.emoji}</span>
              <div className="w-full h-1.5 rounded-full bg-gray-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    background: complete ? '#4ade80' : obj.color,
                    width: `${(current / obj.target) * 100}%`,
                    boxShadow: complete ? '0 0 8px rgba(74,222,128,0.5)' : 'none',
                  }}
                />
              </div>
              <span
                className="text-[9px] font-mono mt-0.5 tabular-nums"
                style={{ color: complete ? '#4ade80' : '#6b7280' }}
              >
                {current}/{obj.target}
              </span>
            </div>
          );
        })}
      </div>
    </motion.div>
  );
}

// How the final score was reached, one step per row. Every number is a
// field of the scoreBreakdown that endJourney() stored, which is the same
// object the final score was taken from.
function ScoreBreakdown({ breakdown, bossesDefeated, diffLabel, delay }) {
  if (!breakdown) return null;
  const fmt = (n) => n.toFixed(2);
  const rows = [
    { label: 'Raw points', op: '', value: breakdown.rawScore },
    { label: `Boss bonus (${bossesDefeated} × ${BOSS_DEFEAT_POINTS})`, op: '+', value: breakdown.bossBonus },
    { label: 'Objective bonus', op: '+', value: breakdown.objectiveBonus },
    { label: 'Subtotal', op: '=', value: breakdown.subtotal, rule: true },
    { label: `Efficiency ${(breakdown.efficiency * 100).toFixed(1)}%`, op: '×', value: breakdown.afterEfficiency },
    { label: `${diffLabel} ×${breakdown.difficultyMultiplier}`, op: '×', value: breakdown.final, strong: true },
  ];
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      data-testid="journey-score-breakdown"
      className="w-full rounded-xl bg-dark-800/50 border border-gray-800/50 p-3"
    >
      <span className="text-[10px] text-gray-500 uppercase tracking-wider font-mono block text-center mb-2">
        Score breakdown
      </span>
      <table className="w-full text-xs font-mono">
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className={r.rule ? 'border-t border-gray-700/60' : ''}>
              <td className="w-4 text-gray-500">{r.op}</td>
              <td className="text-gray-400 py-0.5">{r.label}</td>
              <td className={`text-right tabular-nums ${r.strong ? 'text-purple-300' : 'text-gray-200'}`}>
                {fmt(r.value)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </motion.div>
  );
}

export default function JourneyEndScreen({ onSubmit, onReset }) {
  const {
    finalScore, totalHits, totalSeconds,
    efficiency, bossesDefeated, powerUpsCollected, difficulty, scoreBreakdown,
    daily, dailyResult, previousBest,
  } = useJourneyStore();
  const entries = useRunStatsStore((s) => s.offsets.journey);
  const { user } = useAuthStore();
  const { score } = useGameStore();

  // Guard Play Again against a HIT mashed at the moment of death (same 0.4 s
  // arm delay used by Fever Play Again and Casual/Classic Try Again).
  const armedRef = useRef(false);
  useEffect(() => {
    armedRef.current = false;
    const timer = setTimeout(() => { armedRef.current = true; }, RETRY_ARM_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  const handlePlayAgain = useCallback(() => {
    if (!armedRef.current) return;
    onReset();
  }, [onReset]);

  const efficiencyPct = (efficiency * 100).toFixed(1);
  const isHighEff = efficiency >= 0.8;
  const diffLabel = getDifficultyLabel(difficulty);
  const diffMultiplier = getDifficultyScoreMultiplier(difficulty);
  const prevBest = daily ? (dailyResult?.previousBest ?? 0) : previousBest;
  const bestDelta = formatBestDelta({ score: finalScore, previousBest: prevBest, decimals: 1 });

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className="w-full"
    >
      <div className="text-center mb-4">
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 200, delay: 0.1 }}
          className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-purple-500/10 border border-purple-500/30 mb-3"
        >
          <Swords size={16} className="text-purple-400" />
          <span className="text-xs font-display uppercase tracking-wider text-purple-400">
            {daily ? 'Daily Challenge Complete' : 'Journey Complete'}
          </span>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <span className="block text-xs text-gray-500 uppercase tracking-wider font-mono mb-1">
            Final Score ({diffLabel})
          </span>
          <span className="text-5xl sm:text-6xl font-display text-purple-400 tabular-nums drop-shadow-[0_0_20px_rgba(168,85,247,0.5)]">
            {finalScore.toFixed(1)}
          </span>
          <span
            data-testid="journey-difficulty-multiplier"
            className="block text-xs text-gray-500 font-mono mt-1"
          >
            Includes ×{diffMultiplier} {diffLabel} difficulty bonus
          </span>
          {bestDelta && (
            <p
              data-testid="best-delta"
              className={`text-xs font-mono mt-2 ${
                bestDelta.kind === 'newBest'
                  ? 'text-neon-yellow font-semibold'
                  : bestDelta.kind === 'tied'
                    ? 'text-purple-300'
                    : 'text-gray-400'
              }`}
            >
              {bestDelta.kind === 'newBest' ? `★ ${bestDelta.text} ★` : bestDelta.text}
            </p>
          )}
        </motion.div>
      </div>

      {/* Primary actions sit right under the score so Play Again is in view on
          both desktop (1280x800) and mobile (390x844) without scrolling. */}
      <motion.div
        className="flex flex-col items-center gap-2 mt-4 mb-5"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25 }}
      >
        <div className="flex flex-wrap justify-center gap-3">
          <motion.button
            type="button"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={handlePlayAgain}
            data-primary-action=""
            data-reset-action=""
            data-testid="journey-play-again"
            className="flex items-center gap-2 px-6 py-3 rounded-xl border font-mono uppercase tracking-wider text-purple-300 bg-purple-500/15 border-purple-500/50 hover:bg-purple-500/25 hover:shadow-[0_0_20px_rgba(168,85,247,0.3)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 focus-visible:ring-offset-2 focus-visible:ring-offset-dark-900"
          >
            <RotateCcw size={18} />
            Play Again
          </motion.button>
          {user && score > 0 && !daily && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={onSubmit}
              className="flex items-center gap-2 px-6 py-3 rounded-xl border font-mono uppercase tracking-wider text-neon-yellow bg-neon-yellow/10 border-neon-yellow/50 hover:bg-neon-yellow/20 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-yellow focus-visible:ring-offset-2 focus-visible:ring-offset-dark-900"
            >
              <Trophy size={18} />
              Submit Score
            </motion.button>
          )}
        </div>
        {supabaseConfigured && !user && !daily && (
          <p className="text-xs text-gray-600 font-mono mt-1">
            Sign in to save scores & compete on the leaderboard
          </p>
        )}
      </motion.div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mt-4">
        <StatCard icon={Swords} label="Bosses" value={bossesDefeated} color="text-amber-400" delay={0.3} />
        <StatCard icon={Target} label="Hits" value={totalHits} color="text-purple-300" delay={0.35} />
        <StatCard icon={Zap} label="Power-ups" value={powerUpsCollected} color="text-purple-400" delay={0.4} />
        <StatCard icon={Clock} label="Duration" value={`${totalSeconds.toFixed(1)}s`} color="text-gray-300" delay={0.45} />
        <StatCard
          icon={TrendingUp}
          label="Efficiency"
          value={`${efficiencyPct}%`}
          color={isHighEff ? 'text-neon-green' : 'text-gray-300'}
          delay={0.5}
        />
      </div>

      {daily && (
        <div className="mt-3">
          <DailyResult daily={daily} result={dailyResult} />
        </div>
      )}

      <RunSummary
        className="mt-4"
        mode="journey"
        score={finalScore}
        entries={entries}
        difficulty={difficulty}
        dailyDate={daily ? daily.date : null}
      />

      <div className="mt-3">
        <ScoreBreakdown
          breakdown={scoreBreakdown}
          bossesDefeated={bossesDefeated}
          diffLabel={diffLabel}
          delay={0.52}
        />
      </div>

      <div className="mt-3">
        <ObjectiveSummary
          powerUpsCollected={powerUpsCollected}
          totalHits={totalHits}
          bossesDefeated={bossesDefeated}
          delay={0.55}
        />
      </div>
    </motion.div>
  );
}
