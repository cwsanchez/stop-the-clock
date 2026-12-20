import React from 'react';
import { Zap } from 'lucide-react';
import RulesPanel, { RuleRow } from '../RulesPanel/RulesPanel';
import {
  FEVER_TOLERANCE_CS,
  FEVER_EASY_TOLERANCE_CS,
  MULTIPLIER_STEP,
  MAX_MULTIPLIER,
  DECAY_AFTER_MS,
} from '../../game/judge';
import {
  FEVER_HEAT_MAX,
  FEVER_OVERDRIVE_DURATION_MS,
  FEVER_OVERDRIVE_POINT_FACTOR,
  FEVER_SHIELD_DROP_MULTIPLIER,
} from '../../game/feverHeat';
import { BLIND_FINISH_LEAD_CS } from '../../game/classicMutators';
import { FEVER_INACTIVITY_MS } from '../../stores/useGameStore';
import { csToSeconds } from '../../utils/formatTime';

const THEME = {
  button: 'bg-red-950/40 border-red-500/30 text-red-400/60 hover:text-red-400 hover:bg-red-950/70',
  panel: 'border-red-500/20',
  header: 'bg-red-950/30',
  accent: 'text-red-400',
  close: 'text-red-400/50 hover:text-red-400',
};

// Every number here comes from the constants the game itself uses.
export default function FeverRulesPanel() {
  const tolerance = csToSeconds(FEVER_TOLERANCE_CS);
  const easyTolerance = (FEVER_EASY_TOLERANCE_CS / 100).toFixed(2);
  return (
    <RulesPanel mode="fever" title="How Fever Mode Works" icon={Zap} theme={THEME} widthClass="w-80">
      <RuleRow icon="🔥" iconClass="text-red-400">
        Timer <strong className="text-red-300">never stops</strong> — keep hitting at :00 nonstop
      </RuleRow>
      <RuleRow icon="⚡" iconClass="text-yellow-400">
        Perfect hit (exact :00): <strong className="text-yellow-300">+1 × multiplier</strong> + bumps multiplier by {MULTIPLIER_STEP}× (max {MAX_MULTIPLIER}×)
      </RuleRow>
      <RuleRow icon="✓" iconClass="text-orange-400">
        Near hit (±{tolerance}s): <strong className="text-orange-300">+1 × multiplier</strong> and builds <strong className="text-orange-300">Heat</strong> — {FEVER_HEAT_MAX} near-hits in a row step multiplier +{MULTIPLIER_STEP}×
      </RuleRow>
      <RuleRow icon="🛡️" iconClass="text-amber-300">
        Reach {MAX_MULTIPLIER}× for a <strong className="text-amber-200">{FEVER_OVERDRIVE_DURATION_MS / 1000}s Overdrive Wave</strong>: {FEVER_OVERDRIVE_POINT_FACTOR}× gold points + a <strong className="text-cyan-300">Heat Shield</strong> that absorbs 1 slip (drops to {FEVER_SHIELD_DROP_MULTIPLIER}×)
      </RuleRow>
      <RuleRow icon="⏭" iconClass="text-gray-500">
        Skip a second ({DECAY_AFTER_MS / 1000}s+ between hits): <strong className="text-gray-300">multiplier resets to 1×</strong> and Heat clears, run continues
      </RuleRow>
      <RuleRow icon="✗" iconClass="text-red-500">
        Hard miss (&gt;±{tolerance}s) or {FEVER_INACTIVITY_MS / 1000}s without a hit: <strong className="text-red-400">run ends</strong>
      </RuleRow>
      <RuleRow icon="🌿" iconClass="text-green-400">
        <strong className="text-green-300">Easy</strong> widens the hit window to <strong className="text-green-300">±{easyTolerance}s</strong> — Easy bests are kept separately and aren't on the leaderboard
      </RuleRow>
      <RuleRow icon="🎯" iconClass="text-pink-400">
        Optional <strong className="text-pink-300">Marked Target</strong> (rotating centisecond) &amp; <strong className="text-violet-300">Blind Finish</strong> (hides final {BLIND_FINISH_LEAD_CS} cs) mutators track separate unranked local bests
      </RuleRow>
      <RuleRow icon="🏆" iconClass="text-neon-green" footer footerClass="border-red-500/10">
        Final score = raw points × efficiency (hits ÷ seconds)
      </RuleRow>
    </RulesPanel>
  );
}
