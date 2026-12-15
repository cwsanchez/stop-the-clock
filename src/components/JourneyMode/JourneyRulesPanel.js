import React from 'react';
import { Swords } from 'lucide-react';
import RulesPanel, { RuleRow } from '../RulesPanel/RulesPanel';

const THEME = {
  button: 'bg-purple-950/40 border-purple-500/30 text-purple-400/60 hover:text-purple-400 hover:bg-purple-950/70',
  panel: 'border-purple-500/20',
  header: 'bg-purple-950/30',
  accent: 'text-purple-400',
  close: 'text-purple-400/50 hover:text-purple-400',
};

export default function JourneyRulesPanel() {
  return (
    <RulesPanel mode="journey" title="How Journey Mode Works" icon={Swords} theme={THEME} widthClass="w-80">
      <RuleRow icon="❤️" iconClass="text-red-400">
        Start with <strong className="text-red-300">5 lives</strong> — hard miss or 5s inactivity costs 1 life
      </RuleRow>
      <RuleRow icon="⚔️" iconClass="text-purple-400">
        Timer <strong className="text-purple-300">never stops</strong> — keep hitting at :00 nonstop
      </RuleRow>
      <RuleRow icon="⚡" iconClass="text-yellow-400">
        Perfect hit: <strong className="text-yellow-300">+1 × multiplier</strong> + bumps multiplier (max 5×)
      </RuleRow>
      <RuleRow icon="🌿" iconClass="text-green-400">
        <strong className="text-green-300">Easy</strong> ±0.1s · <strong className="text-purple-300">Normal</strong> ±0.05s · <strong className="text-red-300">Insanity</strong> exact only
      </RuleRow>
      <RuleRow icon="🔮" iconClass="text-blue-400">
        <strong className="text-blue-300">Floating orbs</strong> appear on sides — tap for power-ups (2×, shield)
      </RuleRow>
      <RuleRow icon="👁️" iconClass="text-amber-400">
        <strong className="text-amber-300">Mini-bosses</strong> spawn every 15s — 4 types, difficulty ramps over time
      </RuleRow>
      <RuleRow icon="🎯" iconClass="text-purple-300">
        <strong className="text-purple-300">Objectives</strong>: collect 10 power-ups, land 15 hits, defeat 4 bosses
      </RuleRow>
      <RuleRow icon="🏆" iconClass="text-neon-green" footer footerClass="border-purple-500/10">
        Final score = (raw pts + boss bonus + objective bonus) × efficiency
      </RuleRow>
    </RulesPanel>
  );
}
