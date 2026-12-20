import React from 'react';
import { Flame, Baby } from 'lucide-react';
import RulesPanel, { RuleRow } from '../RulesPanel/RulesPanel';
import { STOP_TOLERANCE_CS, csToSeconds } from '../../utils/formatTime';
import { START_GAP_MAX_MS } from '../../stores/useSettingsStore';
import {
  OVERCLOCK_SPEED,
  ECHO_WINDOW_DEFAULT,
  ECHO_WINDOW_MARKED,
  formatTargetCs,
} from '../../game/classicMutators';

const THEMES = {
  classic: {
    button: 'bg-dark-800/60 border-neon-cyan/30 text-neon-cyan/60 hover:text-neon-cyan hover:bg-neon-cyan/10',
    panel: 'border-neon-cyan/20',
    header: 'bg-neon-cyan/5',
    accent: 'text-neon-cyan',
    close: 'text-neon-cyan/50 hover:text-neon-cyan',
    strong: 'text-cyan-200',
    footer: 'border-neon-cyan/10',
  },
  weenie: {
    button: 'bg-amber-950/40 border-amber-400/30 text-amber-400/60 hover:text-amber-400 hover:bg-amber-950/70',
    panel: 'border-amber-400/20',
    header: 'bg-amber-950/30',
    accent: 'text-amber-400',
    close: 'text-amber-400/50 hover:text-amber-400',
    strong: 'text-amber-300',
    footer: 'border-amber-400/10',
  },
};

// ":95 to :05" for a ±5 cs window.
const windowRange = (cs) => `:${100 - cs} to :${String(cs).padStart(2, '0')}`;

// Rules for the two stop-the-clock modes (Classic and Weenie Hut Jr). The
// hit windows match isStopSuccess() in utils/formatTime.
export default function ClassicRulesPanel({ mode = 'classic' }) {
  const isWeenie = mode === 'weenie';
  const theme = isWeenie ? THEMES.weenie : THEMES.classic;
  const title = isWeenie ? 'How Weenie Hut Jr Works' : 'How Classic Works';

  return (
    <RulesPanel mode={mode} title={title} icon={isWeenie ? Baby : Flame} theme={theme} widthClass="w-72">
      <RuleRow icon="⏱" iconClass={theme.accent}>
        Press Start, then Stop the clock when the centiseconds read <strong className={theme.strong}>:00</strong>
      </RuleRow>
      {isWeenie ? (
        <RuleRow icon="🧽" iconClass="text-amber-400">
          Weenie Hut Jr is forgiving: anything within <strong className="text-amber-300">±{csToSeconds(STOP_TOLERANCE_CS.weenie)}s</strong> of :00 ({windowRange(STOP_TOLERANCE_CS.weenie)}) is a hit
        </RuleRow>
      ) : (
        <RuleRow icon="🎯" iconClass="text-neon-green">
          Only an <strong className="text-green-300">exact :00</strong> is a hit; :99 or :01 is a miss
        </RuleRow>
      )}
      {isWeenie && (
        <RuleRow icon="🍼" iconClass="text-amber-400">
          <strong className="text-amber-300">Extra easy</strong> (switch it on before you start) widens that to <strong className="text-amber-300">±{csToSeconds(STOP_TOLERANCE_CS.weenieExtraEasy)}s</strong> ({windowRange(STOP_TOLERANCE_CS.weenieExtraEasy)}). Extra easy runs aren't ranked: no leaderboard, no Best
        </RuleRow>
      )}
      {isWeenie && (
        <RuleRow icon="⏳" iconClass="text-amber-400">
          <strong className="text-amber-300">Countdown</strong> (up to {START_GAP_MAX_MS / 1000}s) gives you time to get ready before the clock starts. After a hit, <strong className="text-amber-300">Chain</strong> appears right where Stop was
        </RuleRow>
      )}
      <RuleRow icon="🔥" iconClass="text-orange-400">
        Each hit adds 1 to your <strong className="text-orange-300">streak</strong>. Chain restarts the clock to keep it going
      </RuleRow>
      <RuleRow icon="✗" iconClass="text-red-500">
        A miss <strong className="text-red-400">ends the streak</strong>. Reset to start a new one
      </RuleRow>
      <RuleRow icon="⭐" iconClass="text-neon-yellow">
        <strong className="text-yellow-300">Best</strong> is your longest streak{isWeenie ? ', kept separately from Classic' : ''}
      </RuleRow>
      {!isWeenie && (
        <RuleRow icon="🎛️" iconClass="text-neon-cyan">
          <strong className="text-cyan-200">Mutators</strong> (combine freely between runs; unranked with separate combo bests):{' '}
          <strong className="text-pink-300">Marked Target</strong> (rotating target per hit),{' '}
          <strong className="text-orange-300">Overclock</strong> ({OVERCLOCK_SPEED}× speed),{' '}
          <strong className="text-violet-300">Echo</strong> (digits dim {formatTargetCs(ECHO_WINDOW_DEFAULT.startCs)}–{formatTargetCs(ECHO_WINDOW_DEFAULT.endCs)}, or {formatTargetCs(ECHO_WINDOW_MARKED.startCs)}–{formatTargetCs(ECHO_WINDOW_MARKED.endCs)} with Marked Target)
        </RuleRow>
      )}
      <RuleRow icon="⌨️" iconClass="text-gray-500" footer footerClass={theme.footer}>
        Space or Enter works as Start / Stop{isWeenie ? ' / Chain' : ''}
      </RuleRow>
    </RulesPanel>
  );
}
