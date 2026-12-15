import React from 'react';
import { Zap } from 'lucide-react';
import RulesPanel, { RuleRow } from '../RulesPanel/RulesPanel';

const THEME = {
  button: 'bg-red-950/40 border-red-500/30 text-red-400/60 hover:text-red-400 hover:bg-red-950/70',
  panel: 'border-red-500/20',
  header: 'bg-red-950/30',
  accent: 'text-red-400',
  close: 'text-red-400/50 hover:text-red-400',
};

export default function FeverRulesPanel() {
  return (
    <RulesPanel mode="fever" title="How Fever Mode Works" icon={Zap} theme={THEME} widthClass="w-72">
      <RuleRow icon="🔥" iconClass="text-red-400">
        Timer <strong className="text-red-300">never stops</strong> — keep hitting at :00 nonstop
      </RuleRow>
      <RuleRow icon="⚡" iconClass="text-yellow-400">
        Perfect hit (exact :00): <strong className="text-yellow-300">+1 × multiplier</strong> + bumps multiplier by 0.5× (max 5×)
      </RuleRow>
      <RuleRow icon="✓" iconClass="text-orange-400">
        Near hit (±0.05s): <strong className="text-orange-300">+1 × multiplier</strong> — keeps your run alive
      </RuleRow>
      <RuleRow icon="⏭" iconClass="text-gray-500">
        Skip 1-4 seconds: <strong className="text-gray-300">multiplier resets to 1×</strong> but run continues
      </RuleRow>
      <RuleRow icon="✗" iconClass="text-red-500">
        Hard miss (&gt;±0.05s) or 5s inactivity: <strong className="text-red-400">run ends</strong>
      </RuleRow>
      <RuleRow icon="🏆" iconClass="text-neon-green" footer footerClass="border-red-500/10">
        Final score = raw points × efficiency (hits ÷ seconds)
      </RuleRow>
    </RulesPanel>
  );
}
