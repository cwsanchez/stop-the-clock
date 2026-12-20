// After a press is handled on pointerdown, the browser still sends a click
// when the finger/button is released. That click lands on whatever is under
// the pointer *now* (e.g. the Reset button that replaced Stop), so swallow
// the one click that ends this gesture. Browsers don't always send that click
// (e.g. when the pressed button was removed), so the guard also disarms on
// the next pointerdown: any genuine new click starts with one.
function swallowTrailingClick(pointerId) {
  let timer = null;
  const cleanup = () => {
    window.removeEventListener('click', onClick, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', cleanup, true);
    window.removeEventListener('pointerdown', cleanup, true);
    clearTimeout(timer);
  };
  const onClick = (ev) => {
    if (ev.detail === 0) return; // keyboard / programmatic, not our gesture
    ev.preventDefault();
    ev.stopPropagation();
    cleanup();
  };
  const onUp = (ev) => {
    if (ev.pointerId !== pointerId) return;
    timer = setTimeout(cleanup, 1000); // safety net; the click follows pointerup at once
  };
  window.addEventListener('click', onClick, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', cleanup, true);
  window.addEventListener('pointerdown', cleanup, true);
}

// Props for buttons whose timing matters (Stop / HIT! / power-up targets).
// Pointer input fires on press (pointerdown) so touch registers immediately
// instead of on release. Keyboard or programmatic activation still arrives
// as a click with `detail === 0`, so we accept that; the trailing click that
// follows a real pointer press is swallowed.
export function pressHandlers(onPress) {
  return {
    onPointerDown: (e) => {
      // Only real pointer presses. framer-motion's whileTap dispatches a
      // synthetic (untrusted) pointerdown when Enter is pressed on a focused
      // motion.button; the keyboard path below already handles that press.
      if (!e.nativeEvent.isTrusted || e.button !== 0) return;
      swallowTrailingClick(e.pointerId);
      onPress(e);
    },
    // Don't take focus on a mouse/touch press. A focused button owns Space,
    // which the browser fires as a click on keyup: a press that stayed (a
    // power-up orb that missed or found the slots full) would then turn the
    // player's next Space presses into late orb presses (misses) instead of
    // HIT. Same reason as blurAfterPointerClick, which can't run here because
    // the trailing click is swallowed. Tab focus and keyboard presses are
    // unaffected.
    onMouseDown: (e) => e.preventDefault(),
    onClick: (e) => {
      if (e.detail === 0) onPress(e);
    },
  };
}

// Keys whose initial keydown we handled and that are still held down. Their
// auto-repeat keydowns and final keyup are swallowed so a held key neither
// scrolls the page nor makes the browser click a focused button on keyup.
const heldKeys = new Set();

// Space / Enter trigger the on-screen primary action button (marked with
// `data-primary-action`) unless something else should own the key: a text
// field, an open modal, or a different focused control.
export function handlePrimaryActionKey(e) {
  if (e.key !== ' ' && e.key !== 'Enter') return;
  if (e.repeat) {
    if (heldKeys.has(e.key)) e.preventDefault(); // held key: no action
    return;
  }
  heldKeys.delete(e.key);
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (document.querySelector('[aria-modal="true"]')) return;

  const primary = document.querySelector('[data-primary-action]');
  if (!primary || primary.disabled) return;

  const active = document.activeElement;
  const focusIsFree =
    !active ||
    active === document.body ||
    active === primary ||
    !active.closest('input, textarea, select, button, a[href], [contenteditable=""], [contenteditable="true"], [role="button"], [tabindex]');
  if (!focusIsFree) return;

  // preventDefault stops page scroll on Space and the browser's own
  // (keyup-delayed for Space) activation of a focused primary button,
  // so the action fires exactly once, on key press.
  e.preventDefault();
  heldKeys.add(e.key);
  primary.click();
}

export function handlePrimaryActionKeyUp(e) {
  if (!heldKeys.delete(e.key)) return;
  e.preventDefault();
}

// R presses the on-screen Reset / Play Again button (marked with
// `data-reset-action`) for a quick retry. Only a fresh press counts (no
// auto-repeat, no modifiers, so Ctrl+R still reloads), and never while a
// modal is open or the player is typing. The button itself still applies
// its arm delay, so R mashed as a run ends can't reset it at once.
export function handleResetKey(e) {
  if (e.key !== 'r' && e.key !== 'R') return;
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (document.querySelector('[aria-modal="true"]')) return;
  const active = document.activeElement;
  if (active && active.closest && active.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;

  const reset = document.querySelector('[data-reset-action]');
  if (!reset || reset.disabled) return;
  e.preventDefault();
  reset.click();
}
