import confetti from 'canvas-confetti';

export function prefersReducedMotion() {
  try {
    return Boolean(
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
  } catch (e) {
    return false;
  }
}

// Confetti that stays off when the player asked the OS for reduced motion.
export function fireConfetti(options) {
  if (prefersReducedMotion()) return null;
  return confetti({ ...options, disableForReducedMotion: true });
}

// A mouse/touch click leaves focus on the clicked button, which then owns
// Space / Enter instead of the game's primary action. Drop focus after a
// pointer click; keyboard activation (detail === 0) keeps focus where it is.
export function blurAfterPointerClick(e) {
  if (e && e.detail !== 0 && e.currentTarget && typeof e.currentTarget.blur === 'function') {
    e.currentTarget.blur();
  }
}
