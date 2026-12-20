import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

// Keeps keyboard focus inside a modal dialog while `active`. `ref` is the
// dialog, or a panel inside it that holds all its controls (framer-motion's
// AnimatePresence warns about a ref on its direct child).
//
// - on open, focuses `initialFocus` ('first' focusable, preferring a text
//   field; 'container' for the dialog itself; or a ref)
// - Tab / Shift+Tab wrap around inside the dialog
// - Escape calls `onEscape`, if given (leave it out where closing isn't safe)
// - on close, focus goes back to the page, as RulesPanel does: whatever
//   inside the dialog held focus is blurred, so Space / Enter reach the game's
//   primary action again, and aria-modal is dropped at once so a dialog that
//   lingers for its exit animation doesn't keep swallowing those keys.
export default function useFocusTrap(ref, active, { onEscape, initialFocus = 'first' } = {}) {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;
  const initialRef = useRef(initialFocus);
  initialRef.current = initialFocus;

  useEffect(() => {
    if (!active) return undefined;
    const root = ref.current;
    if (!root) return undefined;

    // (Re)marks the dialog modal: an earlier close may have dropped it from
    // a node that framer-motion reuses when the dialog reopens mid-exit.
    const dialog = root.closest('[role="dialog"]') || root;
    dialog.setAttribute('aria-modal', 'true');
    const focusables = () => Array.from(root.querySelectorAll(FOCUSABLE)).filter((el) => !el.disabled);

    const initial = initialRef.current;
    let target = null;
    if (initial && typeof initial === 'object') target = initial.current;
    else if (initial === 'first') {
      target = focusables().find((el) => el.matches('input, textarea')) || focusables()[0];
    }
    if (!target) {
      if (!root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1');
      target = root;
    }
    // preventScroll: focusing a dialog must not scroll the page, or the
    // HIT! button ends up somewhere else once the dialog closes.
    target.focus({ preventScroll: true });

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (onEscapeRef.current) {
          e.preventDefault();
          onEscapeRef.current();
        }
        return;
      }
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (list.length === 0) {
        e.preventDefault();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const current = document.activeElement;
      const outside = !root.contains(current);
      if (e.shiftKey && (outside || current === first || current === root)) {
        e.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!e.shiftKey && (outside || current === last)) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      dialog.removeAttribute('aria-modal');
      const current = document.activeElement;
      if (current && root.contains(current) && typeof current.blur === 'function') current.blur();
    };
  }, [ref, active]);
}
