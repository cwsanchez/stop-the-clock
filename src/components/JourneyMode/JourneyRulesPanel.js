import React from 'react';
import { Swords } from 'lucide-react';
import RulesPanel, { RuleRow } from '../RulesPanel/RulesPanel';
import {
  OBJECTIVES, POWERUPS, MINI_BOSSES, POWERUP_SLOTS, OBJECTIVE_WAVE_GROWTH,
  STARTING_LIVES, INACTIVITY_PENALTY_MS, INACTIVITY_WARMUP_MS, FIRST_BOSS_DELAY_MS, BOSS_SPAWN_DELAY_MS, BOSS_TIME_SLACK_MS,
  SPECIAL_BOSS_DURATION_MS, SPECIAL_BOSS_POINT_FACTOR,
} from '../../stores/useJourneyStore';
import {
  JOURNEY_TOLERANCE_CS, DIFFICULTY_SCORE_MULTIPLIERS, MULTIPLIER_STEP, MAX_MULTIPLIER, DECAY_AFTER_MS,
  JOURNEY_DIFFICULTIES, getJourneyTolerance, getMaxTempoLevel, getDifficultyLabel,
} from '../../game/judge';
import { csToSeconds } from '../../utils/formatTime';
import { PERKS, PERK_DRAFT_SIZE } from '../../game/perks';
import { BLIND_FINISH_LEAD_CS } from '../../game/classicMutators';

const THEME = {
  button: 'bg-purple-950/40 border-purple-500/30 text-purple-400/60 hover:text-purple-400 hover:bg-purple-950/70',
  panel: 'border-purple-500/20',
  header: 'bg-purple-950/30',
  accent: 'text-purple-400',
  close: 'text-purple-400/50 hover:text-purple-400',
};

const secs = (ms) => ms / 1000;

function toleranceText(cs) {
  return cs === 0 ? 'exact only' : `±${csToSeconds(cs)}s`;
}

// "Normal ±0.05s → ±0.005s": the window at tempo 0 and at the top level.
function tempoRange(key) {
  return `${getDifficultyLabel(key)} ${toleranceText(getJourneyTolerance(key, 0))} → ${toleranceText(getJourneyTolerance(key, getMaxTempoLevel(key)))}`;
}

const DIFFICULTY_CLASS = {
  easy: 'text-green-300',
  normal: 'text-purple-300',
  insanity: 'text-red-300',
};
const DIFFICULTIES = JOURNEY_DIFFICULTIES.map((d) => ({ ...d, className: DIFFICULTY_CLASS[d.key] }));
// Difficulties whose window narrows with tempo (Insanity is exact-only).
const TEMPO_KEYS = JOURNEY_DIFFICULTIES.map((d) => d.key).filter((k) => getMaxTempoLevel(k) > 0);

// Every number here comes from the constants the game itself uses.
const byId = Object.fromEntries(MINI_BOSSES.map((b) => [b.id, b]));

export default function JourneyRulesPanel() {
  const objectives = OBJECTIVES.map((o) => `${o.target} ${o.label.toLowerCase()}`).join(', ');
  const powerUps = POWERUPS.map((p) => `${p.name} ${secs(p.duration)}s`).join(', ');
  const slotKeys = Array.from({ length: POWERUP_SLOTS }, (_, i) => i + 1).join(' / ');

  return (
    <RulesPanel mode="journey" title="How Journey Mode Works" icon={Swords} theme={THEME} widthClass="w-80">
      <RuleRow icon="❤️" iconClass="text-red-400">
        Start with <strong className="text-red-300">{STARTING_LIVES} lives</strong> — hard miss or {secs(INACTIVITY_PENALTY_MS)}s without a hit costs 1 life ({secs(INACTIVITY_WARMUP_MS)}s warm-up at run start)
      </RuleRow>
      <RuleRow icon="⚔️" iconClass="text-purple-400">
        Timer <strong className="text-purple-300">never stops</strong> — keep hitting at :00 nonstop
      </RuleRow>
      <RuleRow icon="⚡" iconClass="text-yellow-400">
        Each hit: <strong className="text-yellow-300">+1 × multiplier</strong>. A perfect :00 adds +{MULTIPLIER_STEP}× (max {MAX_MULTIPLIER}×); {secs(DECAY_AFTER_MS)}s+ between hits resets it to 1×
      </RuleRow>
      <RuleRow icon="🌿" iconClass="text-green-400">
        {DIFFICULTIES.map((d, i) => (
          <React.Fragment key={d.key}>
            {i > 0 && ' · '}
            <strong className={d.className}>{d.label}</strong> {toleranceText(JOURNEY_TOLERANCE_CS[d.key])} (×{DIFFICULTY_SCORE_MULTIPLIERS[d.key]} score)
          </React.Fragment>
        ))}
      </RuleRow>
      <RuleRow icon="🔮" iconClass="text-blue-400">
        <strong className="text-blue-300">Floating orbs</strong> appear on the sides — tap one anytime to store its power-up in one of {POWERUP_SLOTS} slots ({powerUps}). Tapping on :00 also counts as the second's hit. Tap a slot or press <strong className="text-blue-300">{slotKeys}</strong> to use it (Extra Pocket adds slot {POWERUP_SLOTS + 1})
      </RuleRow>
      <RuleRow icon="👁️" iconClass="text-amber-400">
        <strong className="text-amber-300">Mini-bosses</strong> appear {secs(FIRST_BOSS_DELAY_MS)}s into the run and {secs(BOSS_SPAWN_DELAY_MS)}s after each defeat — {MINI_BOSSES.length} types. Orb bosses' orbs can be tapped anytime (tapping on :00 also counts as a hit). Beat each before its timer ends (its work + {secs(BOSS_TIME_SLACK_MS)}s) or it escapes and costs 1 life.
        {' '}<strong className="text-blue-300">Pendulum</strong> {byId.pendulum.emoji} (from {byId.pendulum.minTime}s) moves the target to <strong className="text-blue-300">.50</strong> until beaten ({byId.pendulum.baseRequirement} hits on .50; a habit press on :00 doesn't count, but isn't a miss).
        {' '}<strong className="text-indigo-300">Veiled Clock</strong> {byId.veiled.emoji} (from {byId.veiled.minTime}s): the veil hides the final {BLIND_FINISH_LEAD_CS} centiseconds before the target ({byId.veiled.baseRequirement} hits)
      </RuleRow>
      <RuleRow icon="🥁" iconClass="text-amber-400">
        <strong className="text-amber-300">Tempo</strong> rises with every boss you defeat: the hit window narrows a little each time ({TEMPO_KEYS.map(tempoRange).join(', ')})
      </RuleRow>
      <RuleRow icon="💀" iconClass="text-red-400">
        <strong className="text-red-300">Special bosses</strong> are offered for objectives: accept for ×{SPECIAL_BOSS_POINT_FACTOR} points for {secs(SPECIAL_BOSS_DURATION_MS)}s, but if you haven't beaten it by then it escapes and costs 1 life. Declining is free
      </RuleRow>
      <RuleRow icon="🃏" iconClass="text-amber-300">
        <strong className="text-amber-300">Perks</strong>: when you accept a special boss and beat it, the run pauses and you pick 1 of {PERK_DRAFT_SIZE} — keys {Array.from({ length: PERK_DRAFT_SIZE }, (_, i) => i + 1).join(' / ')} or tap. It lasts the rest of the run:
        {PERKS.map((p) => (
          <span key={p.id} className="block mt-0.5">
            {p.emoji} <strong className="text-amber-200">{p.name}</strong> — {p.description}{p.maxStacks > 1 ? ` (stacks ×${p.maxStacks})` : ''}
          </span>
        ))}
      </RuleRow>
      <RuleRow icon="🎯" iconClass="text-purple-300">
        <strong className="text-purple-300">Objectives</strong>: {objectives}. Complete all three and they roll into <strong className="text-purple-300">Wave 2</strong>, 3… (+{Math.round(OBJECTIVE_WAVE_GROWTH * 100)}% of Wave 1 each); every objective you complete again offers its special boss again
      </RuleRow>
      <RuleRow icon="⏸" iconClass="text-gray-500">
        <strong className="text-gray-300">P</strong> or Pause freezes the run; switching tabs pauses it too. End Run finishes with your score so far; Restart (<strong className="text-gray-300">Shift+R</strong>) starts fresh
      </RuleRow>
      <RuleRow icon="🏆" iconClass="text-neon-green" footer footerClass="border-purple-500/10">
        Final score = (raw pts + boss bonus + objective bonus) × efficiency × difficulty
      </RuleRow>
    </RulesPanel>
  );
}
