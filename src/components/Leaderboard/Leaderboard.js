import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Trophy, Medal, Flame, Sparkles, Zap, Swords, Clock } from 'lucide-react';
import { ToggleGroup, ToggleGroupItem } from '../ui/toggle-group';
import useLeaderboardStore from '../../stores/useLeaderboardStore';
import useAuthStore from '../../stores/useAuthStore';
import { supabaseConfigured } from '../../lib/supabaseClient';

// Every rank sits in the same 28px circle so 1–3 line up with 4, 5, 6…;
// the top three get a gold / silver / bronze tint instead of an emoji.
const PODIUM = {
  1: 'bg-amber-400/15 border-amber-400/50 text-amber-300',
  2: 'bg-slate-300/10 border-slate-300/40 text-slate-200',
  3: 'bg-orange-500/10 border-orange-400/40 text-orange-300',
};

export function rankBadgeClass(rank) {
  return PODIUM[rank] || 'bg-dark-900/40 border-gray-800 text-gray-500';
}

export function RankBadge({ rank }) {
  return (
    <span
      data-testid="rank-badge"
      data-rank={rank}
      aria-label={`Rank ${rank}`}
      className={`flex-shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-full border text-[11px] font-mono font-bold tabular-nums ${rankBadgeClass(rank)}`}
    >
      {rank}
    </span>
  );
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// The daily board's day: it resets at 00:00 UTC, so the date is the UTC one
// ("Sat, Dec 19 UTC"), whatever the player's time zone.
export function formatDailyBoardDate(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(d.getTime())) return '';
  return `${DAY_NAMES[d.getUTCDay()]}, ${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCDate()} UTC`;
}

function DailyInfo() {
  const timeUntilReset = useLeaderboardStore((s) => s.timeUntilReset);

  return (
    <div
      data-testid="daily-board-info"
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-3 px-1 text-[10px] text-gray-500 font-mono"
    >
      <span className="whitespace-nowrap">
        Today · <span className="text-gray-300">{formatDailyBoardDate()}</span>
      </span>
      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        <Clock size={10} className="text-gray-600" />
        Resets in <span className="text-gray-300 tabular-nums">{timeUntilReset}</span>
      </span>
    </div>
  );
}

const TABS = [
  { key: 'weenie', label: 'Casual', icon: Sparkles, activeClass: 'bg-amber-400/10 text-amber-400 border border-amber-400/20' },
  { key: 'classic', label: 'Classic', icon: Flame, activeClass: 'bg-neon-cyan/10 text-neon-cyan border border-neon-cyan/20' },
  { key: 'fever', label: 'Fever Legends', icon: Zap, activeClass: 'bg-red-500/10 text-red-400 border border-red-500/20' },
  { key: 'journey', label: 'Epic Journeys', icon: Swords, activeClass: 'bg-purple-500/10 text-purple-400 border border-purple-500/20' },
];

export default function Leaderboard({ iconsOnly = false }) {
  const {
    classicLeaderboard, weenieLeaderboard, feverLeaderboard, journeyLeaderboard,
    loading,
    activeLeaderboardTab, setActiveLeaderboardTab,
    period, setPeriod,
  } = useLeaderboardStore();
  const { profile } = useAuthStore();

  const handleTabChange = (newTab) => {
    setActiveLeaderboardTab(newTab);
  };

  const leaderboardMap = {
    classic: classicLeaderboard,
    weenie: weenieLeaderboard,
    fever: feverLeaderboard,
    journey: journeyLeaderboard,
  };

  const leaderboard = leaderboardMap[activeLeaderboardTab] || [];
  const isFever = activeLeaderboardTab === 'fever';
  const isWeenie = activeLeaderboardTab === 'weenie';
  const isJourney = activeLeaderboardTab === 'journey';

  const getHighlightColor = () => {
    if (isJourney) return { bg: 'bg-purple-500/5 border border-purple-500/10', text: 'text-purple-400' };
    if (isFever) return { bg: 'bg-red-500/5 border border-red-500/10', text: 'text-red-400' };
    if (isWeenie) return { bg: 'bg-amber-400/5 border border-amber-400/10', text: 'text-amber-400' };
    return { bg: 'bg-neon-cyan/5 border border-neon-cyan/10', text: 'text-neon-cyan' };
  };

  const scoreColor = isJourney ? 'text-purple-400' : isFever ? 'text-red-400' : isWeenie ? 'text-amber-400' : 'text-neon-green';
  const highlight = getHighlightColor();

  return (
    <div className="bg-dark-800/50 border border-gray-800 rounded-2xl p-4 sm:p-5">
      <div className="flex items-center gap-2 mb-3 min-w-0">
        <Trophy size={18} className={`flex-shrink-0 ${isJourney ? 'text-purple-400' : isFever ? 'text-red-400' : isWeenie ? 'text-amber-400' : 'text-neon-yellow'}`} />
        <h2 className="whitespace-nowrap text-xs sm:text-sm font-display uppercase tracking-wider sm:tracking-widest text-gray-300">
          Leaderboard
        </h2>
        <ToggleGroup
          type="single"
          value={period}
          onValueChange={(val) => { if (val) setPeriod(val); }}
          className="ml-auto flex-shrink-0"
        >
          <ToggleGroupItem value="all-time">All Time</ToggleGroupItem>
          <ToggleGroupItem value="daily">Daily</ToggleGroupItem>
        </ToggleGroup>
      </div>

      {period === 'daily' && <DailyInfo />}

      <div className="flex gap-1 mb-3 bg-dark-900/50 rounded-xl p-1">
        {TABS.map(({ key, label, icon: Icon, activeClass }) => (
          <button
            key={key}
            onClick={() => handleTabChange(key)}
            className={`flex-1 min-w-0 flex items-center justify-center gap-1 px-2 py-2 rounded-lg text-[10px] sm:text-xs font-mono uppercase tracking-wider transition-all overflow-hidden ${
              activeLeaderboardTab === key ? activeClass : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <Icon size={iconsOnly ? 14 : 12} className="flex-shrink-0" />
            {!iconsOnly && (
              <>
                <span className="hidden sm:inline truncate">{label}</span>
                <span className="sm:hidden truncate">{key === 'journey' ? 'Journey' : key === 'fever' ? 'Fever' : key === 'weenie' ? 'Casual' : 'Classic'}</span>
              </>
            )}
          </button>
        ))}
      </div>

      {!supabaseConfigured ? (
        <div className="text-center py-8 text-gray-600 text-sm font-mono">
          <Medal size={24} className="mx-auto mb-2 opacity-50" />
          Leaderboards need Supabase — playing offline
        </div>
      ) : loading ? (
        <div className="text-center py-8">
          <div className="inline-block w-5 h-5 border-2 border-gray-700 border-t-neon-cyan rounded-full animate-spin" />
        </div>
      ) : leaderboard.length === 0 ? (
        <div className="text-center py-8 text-gray-600 text-sm font-mono">
          <Medal size={24} className="mx-auto mb-2 opacity-50" />
          {period === 'daily' ? 'No scores today yet. Be the first!' : 'No scores yet. Be the first!'}
        </div>
      ) : (
        <div className="space-y-1 max-h-80 overflow-y-auto pr-1 scrollbar-thin">
          <AnimatePresence mode="popLayout">
            {leaderboard.map((entry, idx) => {
              const isYou = profile && entry.displayName === profile.display_name;
              return (
                <motion.div
                  key={`${entry.displayName}-${idx}`}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: idx * 0.03 }}
                  data-testid="leaderboard-row"
                  className={`flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-sm font-mono transition-colors ${
                    isYou ? highlight.bg : 'hover:bg-dark-700/50'
                  }`}
                >
                  <RankBadge rank={idx + 1} />
                  <span
                    className={`flex-1 min-w-0 truncate ${isYou ? highlight.text : 'text-gray-300'}`}
                  >
                    {entry.displayName}
                    {isYou && <span className="text-[10px] ml-1 opacity-60">(you)</span>}
                  </span>
                  <span className={`flex-shrink-0 tabular-nums font-display text-sm sm:text-base ${scoreColor}`}>
                    {entry.highScore}
                  </span>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
