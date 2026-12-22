import React from 'react';
import { motion } from 'framer-motion';
import { Swords, Play, Star } from 'lucide-react';
import useJourneyStore, { STARTING_LIVES, INACTIVITY_WARMUP_MS } from '../../stores/useJourneyStore';
import useGameStore from '../../stores/useGameStore';
import { JOURNEY_DIFFICULTIES, getDifficultyScoreMultiplier, getJourneyTolerance } from '../../game/judge';
import { csToSeconds } from '../../utils/formatTime';
import DailyChallengeCard from '../DailyChallenge/DailyChallengeCard';

function toleranceDesc(difficulty) {
  const cs = getJourneyTolerance(difficulty);
  return cs === 0 ? 'Exact :00 only' : `±${csToSeconds(cs)}s tolerance`;
}

const DIFFICULTY_STYLE = {
  easy: { color: '#4ade80', icon: '🌿' },
  normal: { color: '#a855f7', icon: '⚔️' },
  insanity: { color: '#ef4444', icon: '💀' },
};

/* ─── Difficulty Select ─── */
export default function DifficultySelect({ onSelect, onStart, onStartDaily }) {
  const { difficulty, setDifficulty } = useJourneyStore();
  const personalBest = useGameStore((s) => s.personalBest);

  const difficulties = JOURNEY_DIFFICULTIES.map((d) => ({
    ...d, ...DIFFICULTY_STYLE[d.key], desc: toleranceDesc(d.key),
  }));

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-6 py-8"
    >
      <motion.div
        initial={{ y: -20 }}
        animate={{ y: 0 }}
        className="flex items-center gap-3"
      >
        <Swords size={28} className="text-purple-400" />
        <h2 className="text-2xl font-display uppercase tracking-[0.2em] text-purple-300">
          Journey Mode
        </h2>
      </motion.div>

      <p
        data-testid="mode-inline-hint"
        className="text-xs sm:text-sm font-mono text-gray-400 text-center max-w-md leading-relaxed"
      >
        Hit :00 nonstop with {STARTING_LIVES} lives — beat timed mini-bosses, survive rising tempo ({INACTIVITY_WARMUP_MS / 1000}s warm-up).
      </p>

      <div className="flex items-center gap-2" data-testid="journey-best">
        <Star size={14} className="text-purple-400" />
        <span className="text-xs font-mono uppercase tracking-widest text-gray-500">Best</span>
        <span className="text-lg font-display tabular-nums text-purple-300">{personalBest}</span>
      </div>

      <div className="flex flex-col gap-3 w-full max-w-xs">
        <span className="text-xs font-mono uppercase tracking-[0.3em] text-gray-500 text-center">
          Select Difficulty
        </span>
        {difficulties.map(d => (
          <motion.button
            key={d.key}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => setDifficulty(d.key)}
            aria-pressed={difficulty === d.key}
            className="flex items-center gap-3 px-4 py-3 rounded-xl border transition-all"
            style={{
              background: difficulty === d.key ? `${d.color}15` : 'rgba(18,18,26,0.5)',
              borderColor: difficulty === d.key ? `${d.color}50` : 'rgba(75,75,100,0.3)',
              boxShadow: difficulty === d.key ? `0 0 15px ${d.color}20` : 'none',
            }}
          >
            <span className="text-xl">{d.icon}</span>
            <div className="text-left flex-1">
              <span className="text-sm font-display uppercase tracking-normal sm:tracking-wider whitespace-nowrap" style={{ color: difficulty === d.key ? d.color : '#9ca3af' }}>
                {d.label}
              </span>
              <span className="block text-[10px] font-mono text-gray-500">{d.desc}</span>
            </div>
            <span
              data-testid={`difficulty-multiplier-${d.key}`}
              className="text-xs font-mono tabular-nums whitespace-nowrap"
              style={{ color: difficulty === d.key ? d.color : '#6b7280' }}
            >
              ×{getDifficultyScoreMultiplier(d.key)} score
            </span>
            {difficulty === d.key && (
              <motion.div layoutId="diff-check" className="w-2 h-2 rounded-full" style={{ background: d.color }} />
            )}
          </motion.button>
        ))}
      </div>

      <motion.button
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        onClick={onStart}
        data-primary-action=""
        className="flex items-center gap-2 px-8 py-4 rounded-2xl border font-mono uppercase tracking-wider text-purple-300 bg-purple-500/10 border-purple-500/40 hover:bg-purple-500/20 hover:shadow-[0_0_20px_rgba(168,85,247,0.3)] transition-all"
      >
        <Play size={20} />
        Begin Journey
      </motion.button>

      {onStartDaily && <DailyChallengeCard onStart={onStartDaily} />}
    </motion.div>
  );
}
