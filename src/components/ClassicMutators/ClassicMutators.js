import React from 'react';
import { Target, Gauge, EyeOff, Lock } from 'lucide-react';
import useClassicMutatorsStore from '../../stores/useClassicMutatorsStore';
import useSettingsStore from '../../stores/useSettingsStore';
import { CLASSIC_MUTATORS, hasActiveMutators } from '../../game/classicMutators';
import { blurAfterPointerClick } from '../../utils/motion';

export const MUTATORS_UNRANKED_NOTE = "Mutator runs aren't ranked";

const MUTATOR_STYLE = {
  marked: {
    icon: Target,
    color: '#f472b6',
    activeBg: 'rgba(244, 114, 182, 0.16)',
    activeBorder: 'rgba(244, 114, 182, 0.65)',
    activeShadow: '0 0 12px rgba(244, 114, 182, 0.28)',
  },
  overclock: {
    icon: Gauge,
    color: '#fb923c',
    activeBg: 'rgba(251, 146, 60, 0.16)',
    activeBorder: 'rgba(251, 146, 60, 0.65)',
    activeShadow: '0 0 12px rgba(251, 146, 60, 0.28)',
  },
  echo: {
    icon: EyeOff,
    color: '#a78bfa',
    activeBg: 'rgba(167, 139, 250, 0.16)',
    activeBorder: 'rgba(167, 139, 250, 0.65)',
    activeShadow: '0 0 12px rgba(167, 139, 250, 0.28)',
  },
};

// Compact row of three toggleable mutator pills (Classic & Weenie Hut Jr),
// rendered below Controls so toggling never shifts the clock or action button.
// Locked (disabled) during a countdown / active run / live streak while keeping
// active mutators clearly highlighted and preserving exact layout height.
export default function ClassicMutators({ mode = 'classic', locked = false, onToggle }) {
  const isWeenie = mode === 'weenie';
  const selected = useClassicMutatorsStore((s) => s.selectedByMode[mode] || s.selected);
  const runMutators = useClassicMutatorsStore((s) => s.runMutators);
  const extraEasy = useSettingsStore((s) => s.weenieExtraEasy);
  // While locked, reflect the mutators snapshotted for the active run.
  const shown = locked && runMutators ? runMutators : selected;
  const anyActive = hasActiveMutators(shown);
  const statusText = locked
    ? 'Locked for run · Unranked'
    : isWeenie && extraEasy
      ? 'Unranked · Extra easy (no Best)'
      : 'Unranked · Separate combo best';

  return (
    <div
      data-testid="classic-mutators"
      className={`${isWeenie ? 'mt-3' : 'mt-5'} mx-auto w-full max-w-md flex flex-col items-center`}
    >
      <div
        role="group"
        aria-label={isWeenie ? 'Weenie Hut Jr mutators' : 'Classic mutators'}
        className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 w-full"
      >
        {CLASSIC_MUTATORS.map((m) => {
          const active = shown[m.key] === true;
          const style = MUTATOR_STYLE[m.key];
          const Icon = style.icon;
          return (
            <button
              key={m.key}
              type="button"
              disabled={locked}
              aria-pressed={active}
              title={m.description}
              data-testid={`mutator-${m.key}`}
              onClick={(e) => {
                // Keep Space / Enter bound to Start / Stop after a pointer click.
                blurAfterPointerClick(e);
                if (!locked && onToggle) onToggle(m.key);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full border font-mono text-[11px] sm:text-xs tracking-wide whitespace-nowrap transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan/70 focus-visible:ring-offset-2 focus-visible:ring-offset-dark-900 ${
                locked
                  ? active
                    ? 'cursor-not-allowed opacity-95'
                    : 'cursor-not-allowed opacity-30'
                  : 'cursor-pointer hover:brightness-110'
              }`}
              style={active ? {
                color: style.color,
                background: style.activeBg,
                borderColor: style.activeBorder,
                boxShadow: style.activeShadow,
              } : {
                color: '#9ca3af',
                background: 'rgba(18, 18, 26, 0.55)',
                borderColor: 'rgba(75, 85, 99, 0.45)',
              }}
            >
              <Icon size={12} className="shrink-0" aria-hidden="true" />
              <span>{m.label}</span>
              {active && locked && (
                <Lock size={10} className="shrink-0 opacity-70" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>

      {/* Reserved single-line slot so toggling never shifts WeenieOptions or ScoreDisplay below. */}
      <div className="h-4 mt-1.5 flex items-center justify-center">
        {anyActive ? (
          <p
            data-testid="mutators-status"
            className="text-[11px] font-mono text-gray-400 tracking-wide whitespace-nowrap"
          >
            {statusText}
          </p>
        ) : (
          <span aria-hidden="true" />
        )}
      </div>
    </div>
  );
}
