import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Info } from 'lucide-react';
import { hasSeenRules, markRulesSeen } from '../../lib/rulesSeen';
import useRulesPanelStore from '../../stores/useRulesPanelStore';
import { blurAfterPointerClick } from '../../utils/motion';

// The "How <mode> works" panel behind the (i) button in a game card's
// top-right corner. It opens by itself the first time a player visits the
// mode. While open it is modal: a backdrop covers the card (so Start / HIT
// can't be pressed through it), Space / Enter don't reach the game, and the
// Start handlers refuse to start. Closing it hands focus back to the page so
// Space / Enter drive the game again.
//
// `theme` holds full Tailwind class strings so the build can see them.
export default function RulesPanel({ mode, title, icon: Icon, theme, widthClass = 'w-72', children }) {
  const [expanded, setExpanded] = useState(false);
  const rootRef = useRef(null);
  const closeRef = useRef(null);
  const titleId = useId();

  // Keep the open panel's bottom inside the viewport wherever the card sits
  // (the body scrolls instead). Measured from the panel's own top, so it
  // holds on short screens and in every mode.
  const [maxH, setMaxH] = useState(null);
  useLayoutEffect(() => {
    if (!expanded) return undefined;
    const measure = () => {
      const dialog = rootRef.current && rootRef.current.querySelector('[role="dialog"]');
      if (!dialog) return;
      const top = dialog.getBoundingClientRect().top;
      setMaxH(Math.max(160, Math.floor(window.innerHeight - top - 20)));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [expanded]);

  // First visit to this mode: open once, and remember it.
  useEffect(() => {
    if (hasSeenRules(mode)) return;
    markRulesSeen(mode);
    setExpanded(true);
  }, [mode]);

  useEffect(() => {
    useRulesPanelStore.setState({ open: expanded });
  }, [expanded]);
  useEffect(() => () => useRulesPanelStore.setState({ open: false }), []);

  const close = useCallback(() => {
    // The panel lingers briefly for its exit animation; drop the modal flag
    // now so Space / Enter go back to the game straight away.
    const dialog = rootRef.current && rootRef.current.querySelector('[role="dialog"]');
    if (dialog) dialog.removeAttribute('aria-modal');
    // Don't leave focus on the (i) or close button, which would own
    // Space / Enter instead of the game's primary action.
    const active = document.activeElement;
    if (active && rootRef.current && rootRef.current.contains(active) && typeof active.blur === 'function') {
      active.blur();
    }
    setExpanded(false);
  }, []);

  useEffect(() => {
    if (!expanded) return undefined;
    if (closeRef.current) closeRef.current.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded, close]);

  return (
    <>
      {expanded && (
        <div
          className="absolute inset-0 z-40 rounded-3xl bg-black/20"
          onClick={close}
          aria-hidden="true"
          data-testid="rules-backdrop"
        />
      )}
      <div ref={rootRef} className={`absolute top-3 right-3 ${expanded ? 'z-40' : 'z-20'}`}>
        <button
          type="button"
          onClick={(e) => {
            blurAfterPointerClick(e);
            if (expanded) close();
            else setExpanded(true);
          }}
          className={`flex items-center justify-center w-7 h-7 rounded-full border transition-all duration-200 ${theme.button}`}
          title={title}
          aria-label={title}
          aria-expanded={expanded}
        >
          <Info size={13} />
        </button>

        <AnimatePresence>
          {expanded && (
            <motion.div
              role="dialog"
              style={maxH ? { maxHeight: maxH } : undefined}
              aria-modal="true"
              aria-labelledby={titleId}
              initial={{ opacity: 0, y: -6, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              className={`absolute right-0 top-9 ${widthClass} max-w-[calc(100vw-2.5rem)] max-h-[calc(100vh-23rem)] flex flex-col bg-dark-800 border rounded-2xl shadow-2xl overflow-hidden z-30 ${theme.panel}`}
            >
              <div className={`shrink-0 flex items-center justify-between px-4 py-2.5 ${theme.header}`}>
                <div className="flex items-center gap-2">
                  <Icon size={13} className={theme.accent} />
                  <span id={titleId} className={`text-xs font-display uppercase tracking-wider ${theme.accent}`}>
                    {title}
                  </span>
                </div>
                <button
                  ref={closeRef}
                  type="button"
                  onClick={close}
                  className={`transition-colors ${theme.close}`}
                  aria-label="Close"
                >
                  <X size={13} />
                </button>
              </div>
              <div
                data-testid="rules-panel-body"
                className="min-h-0 overflow-y-auto overscroll-contain px-4 py-3 space-y-1.5 text-xs font-mono text-gray-400"
              >
                {children}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}

export function RuleRow({ icon, iconClass, children, footer = false, footerClass = '' }) {
  return (
    <div className={`flex items-start gap-2 ${footer ? `pt-1.5 border-t ${footerClass}` : ''}`}>
      <span className={`${iconClass} mt-0.5`}>{icon}</span>
      <span>{children}</span>
    </div>
  );
}
