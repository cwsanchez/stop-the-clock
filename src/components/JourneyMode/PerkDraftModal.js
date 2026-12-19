import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import useFocusTrap from '../../hooks/useFocusTrap';
import { getPerk, perkCount } from '../../game/perks';
import { prefersReducedMotion } from '../../utils/motion';

const ARROWS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/* ─── Perk draft ─── */
// Opens after an accepted special boss is beaten, on a frozen run. Keys 1 / 2 / 3 pick a card,
// arrows move between cards, Enter / Space pick the focused card. Focus
// starts on the dialog, not a card, so Space / Enter mashed as hits can't
// pick by accident. Escape does nothing: picking is a game decision.
//
// Portalled to <body>: the game card's backdrop blur would otherwise make
// `fixed` mean "the card", and a tall card pushes the draft off a phone.
//
// The keys are caught on window in the capture phase and stopped there, so
// 1 / 2 / 3 never also use a power-up slot and Enter / Space never also HIT.
export default function PerkDraftModal({ draft, owned = {}, onPick }) {
  const ref = useRef(null);
  const labelId = useId();
  const open = Boolean(draft);
  useFocusTrap(ref, open, { initialFocus: 'container' });

  const latest = useRef({ draft, onPick });
  latest.current = { draft, onPick };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || !ref.current) return;
      const ids = latest.current.draft;
      const cards = Array.from(ref.current.querySelectorAll('[data-perk-card]'));
      const focused = cards.indexOf(document.activeElement);
      let index = -1;
      if (/^[1-9]$/.test(e.key)) index = Number(e.key) - 1;
      else if (e.key === 'Enter' || e.key === ' ') {
        if (focused < 0) return; // nothing chosen yet: the key does nothing
        index = focused;
      } else if (ARROWS[e.key]) {
        e.preventDefault();
        e.stopPropagation();
        const step = ARROWS[e.key];
        const next = focused < 0 ? (step > 0 ? 0 : cards.length - 1) : (focused + step + cards.length) % cards.length;
        cards[next].focus();
        return;
      } else return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat && index < ids.length) latest.current.onPick(ids[index]);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  if (!open) return null;
  const animate = !prefersReducedMotion();

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm overflow-y-auto">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelId}
        tabIndex={-1}
        data-testid="perk-draft"
        className="outline-none flex flex-col items-center gap-2 sm:gap-3 px-3 py-4 sm:px-6 sm:py-6 rounded-2xl border max-w-2xl w-full mx-3 my-4 bg-dark-800 border-amber-400/30"
        style={animate ? { animation: 'journey-draft-in 0.25s ease-out' } : undefined}
      >
        <h3 id={labelId} className="text-xl font-display uppercase tracking-[0.2em] text-amber-300">
          Choose a perk
        </h3>
        <p className="text-xs font-mono text-gray-400 text-center">
          Boss beaten! Pick one; it lasts the rest of the run. The run waits for you.
        </p>
        <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 w-full">
          {draft.map((id, i) => {
            const perk = getPerk(id);
            const have = perkCount(owned, id);
            return (
              <button
                key={id}
                type="button"
                data-perk-card=""
                onClick={() => onPick(id)}
                aria-label={`${perk.name}: ${perk.description} (key ${i + 1})`}
                className="relative flex-1 flex sm:flex-col items-center sm:items-center gap-3 sm:gap-2 px-3 py-2.5 sm:p-4 rounded-xl border text-left sm:text-center bg-amber-500/5 border-amber-400/30 hover:bg-amber-500/15 focus:bg-amber-500/15 focus:border-amber-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 transition-colors"
              >
                <span className="absolute top-1 right-2 text-[10px] font-mono text-gray-500">{i + 1}</span>
                <span className="text-3xl shrink-0" aria-hidden="true">{perk.emoji}</span>
                <span className="flex flex-col gap-1 min-w-0">
                  <span className="text-sm font-display uppercase tracking-wider text-amber-200">{perk.name}</span>
                  <span className="text-[11px] font-mono text-gray-300 leading-snug">{perk.description}</span>
                  {perk.maxStacks > 1 && (
                    <span className="text-[10px] font-mono text-gray-500">Stacks: {have}/{perk.maxStacks} owned</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <p className="hidden sm:block text-[10px] font-mono text-gray-500 text-center">
          Keys {draft.map((_, i) => i + 1).join(' / ')}, or arrows then Enter
        </p>
      </div>
    </div>,
    document.body,
  );
}
