import React from 'react';
import { motion } from 'framer-motion';
import { Heart, Zap } from 'lucide-react';
import useTimerStore from '../../stores/useTimerStore';
import { OBJECTIVES, STARTING_LIVES, getObjectiveWaveProgress } from '../../stores/useJourneyStore';
import { isBlindFinishHidden } from '../../game/classicMutators';
import { formatTime, csToSeconds } from '../../utils/formatTime';
import { getJourneyTolerance, getMaxTempoLevel, HIT_TIERS } from '../../game/judge';
import { PERKS } from '../../game/perks';

// Journey's heads-up display: background, lives, multiplier, clock,
// objective bars, bottom stats and the hit/shield flashes.

/* ─── Parallax Background ─── */
export function JourneyBackground({ multiplier, active }) {
  const intensity = active ? Math.min((multiplier - 1) / 4, 1) : 0;

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      <div
        className="absolute w-[600px] h-[600px] rounded-full blur-3xl"
        style={{
          top: '10%', left: '-10%',
          background: `radial-gradient(circle, rgba(168,85,247,${0.03 + intensity * 0.08}) 0%, transparent 70%)`,
          animation: 'journey-drift-1 20s ease-in-out infinite',
        }}
      />
      <div
        className="absolute w-[500px] h-[500px] rounded-full blur-3xl"
        style={{
          bottom: '5%', right: '-5%',
          background: `radial-gradient(circle, rgba(139,92,246,${0.03 + intensity * 0.06}) 0%, transparent 70%)`,
          animation: 'journey-drift-2 18s ease-in-out infinite',
        }}
      />
      {active && intensity > 0 && (
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(ellipse at center, rgba(168,85,247,${0.02 + intensity * 0.06}) 0%, rgba(124,58,237,${0.01 + intensity * 0.03}) 40%, transparent 70%)`,
            animation: 'journey-pulse 1.5s ease-in-out infinite',
          }}
        />
      )}
      {active && multiplier >= 3 && (
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(ellipse at center, rgba(139,92,246,${0.04 + intensity * 0.06}) 0%, transparent 60%)`,
            animation: 'journey-pulse 0.8s ease-in-out infinite',
          }}
        />
      )}
    </div>
  );
}

/* ─── Lives Display ─── */
// Heart at a Price can take lives past the starting count: one dot each.
export function LivesDisplay({ lives, maxLives = Math.max(STARTING_LIVES, lives) }) {
  return (
    <div className="flex items-center gap-1.5">
      <Heart size={16} className="text-red-400" />
      <div className="flex gap-1">
        {Array.from({ length: maxLives }).map((_, i) => (
          <div
            key={i}
            className={`w-3 h-3 rounded-full transition-all duration-300 ${
              i < lives ? 'bg-red-400 shadow-[0_0_6px_rgba(248,113,113,0.6)]' : 'bg-gray-700 opacity-20'
            }`}
          />
        ))}
      </div>
      <span className="text-xs font-mono text-gray-400 ml-1">{lives}</span>
    </div>
  );
}

/* ─── Multiplier Display ─── */
// `bumps` counts step-ups (0 with reduced motion): each one restarts a glow.
export function MultiplierHUD({ multiplier, bumps = 0 }) {
  const color = multiplier >= 5 ? '#c084fc' : multiplier >= 4 ? '#a855f7' : multiplier >= 3 ? '#8b5cf6' : multiplier >= 2 ? '#7c3aed' : '#9ca3af';
  const intensity = Math.min((multiplier - 1) / 4, 1);

  return (
    <div
      data-testid="journey-multiplier"
      className="flex items-center gap-1.5"
      style={bumps ? { animation: `journey-glow-step-${bumps % 2} 0.6s ease-out` } : undefined}
    >
      <Zap size={14} style={{ color }} />
      <span
        className="text-lg font-display tabular-nums transition-all duration-200"
        style={{
          color,
          textShadow: `0 0 ${10 + intensity * 15}px ${color}`,
        }}
      >
        {multiplier.toFixed(1)}×
      </span>
    </div>
  );
}

/* ─── Tempo ─── */
// The current tempo level and the hit window it gives, both read from
// TEMPO_TOLERANCE_CS through the judge.
export function TempoHUD({ difficulty, level }) {
  const max = getMaxTempoLevel(difficulty);
  const cs = getJourneyTolerance(difficulty, level);
  const windowText = cs === 0 ? 'exact' : `±${csToSeconds(cs)}s`;
  return (
    <div
      data-testid="journey-tempo"
      className="flex flex-col items-end sm:flex-row sm:items-center sm:gap-1.5 text-[10px] font-mono uppercase tracking-wide sm:tracking-wider text-gray-400 whitespace-nowrap"
      title="Each boss you defeat raises the tempo: the hit window gets narrower"
    >
      <span className="text-amber-300">{max === 0 ? 'Tempo fixed' : `Tempo ${level}/${max}`}</span>
      <span className="hidden sm:inline opacity-50">·</span>
      <span className="text-purple-300">{windowText}</span>
    </div>
  );
}

/* ─── Perks ─── */
// One small emoji pill per owned perk (×n when stacked, and Steady Hand's
// hits left); the name and effect are in the title and the accessible
// name. Floats under the pause controls (out of the HUD's layout flow, so
// a new perk never moves the clock) and wraps within 9rem on phones.
// The list takes pointer events back so the titles show on hover.
export function PerkBadges({ owned, steadyHandHits = 0 }) {
  const list = PERKS.filter((p) => owned[p.id]);
  if (list.length === 0) return null;
  return (
    <ul data-testid="journey-perks" aria-label="Perks" className="flex flex-wrap justify-start gap-1 max-w-[9rem] sm:max-w-xs pointer-events-auto">
      {list.map((p) => {
        const count = owned[p.id];
        const left = p.id === 'steadyHand' ? steadyHandHits : null;
        const label = `${p.name}${count > 1 ? ` ×${count}` : ''}: ${p.description}${left !== null ? ` (${left} hits left)` : ''}`;
        return (
          <li
            key={p.id}
            title={label}
            aria-label={label}
            className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded-full border text-xs leading-none whitespace-nowrap bg-amber-500/10 border-amber-400/30 ${left === 0 ? 'opacity-40' : ''}`}
          >
            <span aria-hidden="true">{p.emoji}</span>
            {(left !== null || count > 1) && (
              <span aria-hidden="true" className="text-[9px] font-mono text-amber-200 tabular-nums">
                {left !== null ? left : `×${count}`}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ─── Objective Progress Bars ─── */
// Progress toward the current wave's targets (getObjectiveWaveProgress).
// From Wave 2 on, a small "Wave N" tag sits above the bars; Wave 1 shows
// none, so a first run looks exactly as before.
export function ObjectiveProgress({ powerUpsCollected, totalHits, bossesDefeated, wave = 1 }) {
  const values = [powerUpsCollected, totalHits, bossesDefeated];

  return (
    <div className="flex flex-col items-center w-full max-w-md">
      {wave > 1 && (
        <span
          data-testid="objective-wave"
          className="mb-1 text-[9px] font-mono uppercase tracking-[0.2em] text-amber-300/80"
        >
          Wave {wave}
        </span>
      )}
    <div className="flex items-stretch gap-3 w-full" data-testid="objective-bars" data-wave={wave}>
      {OBJECTIVES.map((obj, i) => {
        const { current, target, complete } = getObjectiveWaveProgress(obj, values[i], wave);
        const pct = current / target;

        return (
          <div key={obj.id} className="flex flex-col items-center flex-1 min-w-0">
            <div className="flex items-center gap-1 mb-1">
              <span className="text-xs">{obj.emoji}</span>
              <span
                className="text-[9px] font-mono uppercase tracking-wider truncate"
                style={{ color: complete ? '#4ade80' : '#9ca3af' }}
              >
                {obj.label}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-gray-800 overflow-hidden">
              <motion.div
                className="h-full rounded-full"
                initial={false}
                animate={{ width: `${pct * 100}%` }}
                transition={{ duration: 0.3 }}
                style={{
                  background: complete ? '#4ade80' : obj.color,
                  boxShadow: complete ? '0 0 8px rgba(74,222,128,0.5)' : 'none',
                }}
              />
            </div>
            <span
              className="text-[9px] font-mono mt-0.5 tabular-nums"
              style={{ color: complete ? '#4ade80' : '#6b7280' }}
            >
              {current}/{target}
            </span>
          </div>
        );
      })}
    </div>
    </div>
  );
}

/* ─── Hit tier label ─── */
const TIER_STYLE = {
  [HIT_TIERS.PERFECT]: { label: 'PERFECT', color: '#fde047' },
  [HIT_TIERS.GREAT]: { label: 'GREAT', color: '#4ade80' },
  [HIT_TIERS.GOOD]: { label: 'GOOD', color: '#a5b4fc' },
};

// Formats a non-perfect hit's offset (from getPressOffsetMs) as a clean whole
// millisecond string ("15ms late", "12ms early"), never below 1ms and free of
// floating-point noise from performance.now() differences.
export function formatHitOffsetMs(offsetMs) {
  const early = offsetMs < 0;
  const raw = early ? -offsetMs : offsetMs - 9;
  const ms = Math.max(1, Math.round(raw));
  return `${ms}ms ${early ? 'early' : 'late'}`;
}

// The last hit's tier and how far off it was ("GREAT · 12ms early"). It
// keeps its row's height so nothing below jumps; with motion it pops in.
// PERFECT pops larger with a gold shimmer and shows "PERFECT ×N" at streak >= 2.
export function HitTierLabel({ feedback }) {
  const style = feedback && TIER_STYLE[feedback.tier];
  const isPerfect = feedback?.tier === HIT_TIERS.PERFECT;
  const streak = isPerfect && (feedback.perfectStreak || 0) >= 2 ? ` ×${feedback.perfectStreak}` : '';
  let offset = '';
  if (style && !isPerfect) {
    offset = ` · ${formatHitOffsetMs(feedback.offsetMs)}`;
  }
  const boostPts = feedback?.boostedPoints;
  const boostText = boostPts
    ? `+${Number.isInteger(boostPts) ? boostPts : boostPts.toFixed(1)}`
    : null;

  return (
    <div className="h-5 mt-1 flex items-center justify-center gap-2" aria-live="polite">
      {style && (
        <span
          key={feedback.n}
          data-testid="hit-tier"
          className={`${isPerfect ? 'text-sm font-bold' : 'text-xs'} font-display uppercase tracking-wider whitespace-nowrap leading-none`}
          style={{
            color: style.color,
            textShadow: isPerfect
              ? '0 0 12px rgba(253,224,71,0.85), 0 0 24px rgba(251,191,36,0.4)'
              : `0 0 8px ${style.color}`,
            animation: feedback.motion
              ? (isPerfect ? 'journey-perfect-pop 0.3s ease-out' : 'journey-tier-pop 0.25s ease-out')
              : undefined,
          }}
        >
          {style.label}{streak}{offset}
        </span>
      )}
      {style && boostText && (
        <span
          key={`pts-${feedback.n}`}
          data-testid="hit-boost-points"
          className="text-[11px] font-mono font-semibold text-amber-300 tabular-nums whitespace-nowrap leading-none"
          style={{
            textShadow: '0 0 8px rgba(251,191,36,0.6)',
            animation: feedback.motion ? 'journey-pts-float 0.65s ease-out forwards' : undefined,
          }}
        >
          {boostText}
        </span>
      )}
    </div>
  );
}

/* ─── Journey Timer ─── */
// The clock grows at ×3, but never past a 360px phone's card: the size is
// capped by the viewport width, a little more with a third minutes digit.
export function journeyClockFontSize({ multiplier, active, minutesDigits = 2 }) {
  const base = active && multiplier >= 3 ? 'clamp(4rem, 12vw, 10rem)' : 'clamp(3.5rem, 10vw, 8rem)';
  return `min(${base}, ${minutesDigits > 2 ? 14 : 15}vw)`;
}

// `pulse` is the hit feedback (a pulse per hit unless motion is reduced);
// `shake` is true while a life-lost flash shows (never with reduced motion).
// `veiled` (Veiled Clock is up): the centiseconds fade out for the 35 cs
// before the target (`targetCs`, .50 while it is forced) and snap back,
// the same Blind Finish rule as the Classic mutator; the column keeps its
// width, so nothing moves.
// The clock's row is always as tall as the normal (below ×3) clock: a hidden
// sizer holds the height and the digits are centred on top of it (absolute,
// so they never size the row). Growing at ×3 then only paints larger into
// the gaps around the clock and never moves anything below, such as the
// HIT! button, while keeping the card short enough to keep HIT! on screen.
const CLOCK_TEXT = 'font-display tracking-tight';
export function JourneyTimer({
  multiplier, active, pulse = null, shake = false, veiled = false, targetCs = 0,
}) {
  const elapsedMs = useTimerStore(state => state.elapsedMs);
  const running = useTimerStore(state => state.running);
  const { minutes, seconds, centiseconds } = formatTime(elapsedMs);
  const veilHidden = isBlindFinishHidden(elapsedMs, { blind: veiled && active, running, targetCs });
  const fontSize = journeyClockFontSize({ multiplier, active, minutesDigits: minutes.length });
  const reservedFontSize = journeyClockFontSize({ multiplier: 1, active: true });
  const intensity = Math.min((multiplier - 1) / 4, 1);
  const color = multiplier >= 4
    ? '#c084fc' : multiplier >= 3
      ? '#a855f7' : multiplier >= 2
        ? '#8b5cf6' : '#c4b5fd';

  let animation;
  if (shake) animation = 'journey-shake 0.35s ease-in-out';
  else if (pulse?.motion) animation = `journey-hit-pulse-${pulse.n % 2} 0.2s ease-out`;

  return (
    <div className="select-none" data-testid="journey-clock-fx" style={{ animation }}>
      <div data-testid="journey-clock-box" className="relative flex justify-center">
        <span
          aria-hidden="true"
          data-testid="journey-clock-sizer"
          className={`invisible whitespace-nowrap ${CLOCK_TEXT}`}
          style={{ fontSize: reservedFontSize }}
        >
          0
        </span>
        <div
          data-testid="journey-clock"
          className={`absolute inset-0 flex items-baseline justify-center min-w-0 whitespace-nowrap ${CLOCK_TEXT} transition-all duration-300`}
          style={{
            fontSize,
            color,
            textShadow: `0 0 ${15 + intensity * 25}px ${color}`,
          }}
        >
          <span className="tabular-nums">{minutes}</span>
          <span className="mx-1 opacity-40">:</span>
          <span className="tabular-nums">{seconds}</span>
          <span className="mx-1 opacity-40">:</span>
          <span
            className="tabular-nums transition-opacity duration-100"
            data-testid="journey-clock-cs"
            data-veil-hidden={veilHidden ? 'true' : 'false'}
            style={veilHidden ? { opacity: 0 } : undefined}
          >
            {centiseconds}
          </span>
        </div>
      </div>
      {active && (
        <div
          className="mx-auto h-1 rounded-full mt-2"
          style={{
            width: `${Math.min(multiplier / 5 * 100, 100)}%`,
            maxWidth: '200px',
            background: `linear-gradient(90deg, #7c3aed, ${color})`,
            boxShadow: multiplier >= 3 ? `0 0 10px ${color}` : 'none',
            opacity: 0.75,
          }}
        />
      )}
    </div>
  );
}

/* ─── Flash Overlays ─── */
export function ShieldFlash({ show }) {
  if (!show) return null;
  return (
    <div
      data-testid="shield-flash"
      className="absolute inset-0 z-40 pointer-events-none bg-blue-500/20 rounded-3xl"
      style={{ animation: 'journey-flash 0.5s ease-out forwards' }}
    />
  );
}

export function LifeLostFlash({ show }) {
  if (!show) return null;
  return (
    <div
      data-testid="life-lost-flash"
      className="absolute inset-0 z-40 pointer-events-none bg-red-500/20 rounded-3xl"
      style={{ animation: 'journey-flash 0.4s ease-out forwards' }}
    />
  );
}

/* ─── Bottom Stats ─── */
export function JourneyStats({ journeyScore, totalHits, bossesDefeated, personalBest }) {
  return (
    <div className="relative z-10 flex items-center justify-center gap-6 mt-6">
      <div className="flex flex-col items-center">
        <span className="text-[10px] font-mono text-gray-500 uppercase tracking-wider">Score</span>
        <span className="text-lg font-display tabular-nums text-purple-300">
          {journeyScore.toFixed(1)}
        </span>
      </div>
      <div className="h-8 w-px bg-gray-700/50" />
      <div className="flex flex-col items-center">
        <span className="text-[10px] font-mono text-gray-500 uppercase tracking-wider">Hits</span>
        <span className="text-lg font-display tabular-nums text-purple-300">{totalHits}</span>
      </div>
      <div className="h-8 w-px bg-gray-700/50" />
      <div className="flex flex-col items-center">
        <span className="text-[10px] font-mono text-gray-500 uppercase tracking-wider">Bosses</span>
        <span className="text-lg font-display tabular-nums text-purple-300">{bossesDefeated}</span>
      </div>
      <div className="h-8 w-px bg-gray-700/50" />
      <div className="flex flex-col items-center">
        <span className="text-[10px] font-mono text-gray-500 uppercase tracking-wider">Best</span>
        <span className="text-lg font-display tabular-nums text-purple-300">{personalBest}</span>
      </div>
    </div>
  );
}
