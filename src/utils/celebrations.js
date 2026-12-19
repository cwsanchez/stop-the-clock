// Which celebration (if any) a Classic / Weenie Hut Jr hit earns. Purely
// visual: it is decided after the hit is judged and scored, and never feeds
// back into either.
//
// Streak milestones land every 5 hits in a row; every 10th is a "major" one
// with a bigger burst. A milestone outranks a new best (which also gets the
// confetti and the Best counter pop), and both outrank a plain PERFECT.
export const STREAK_MILESTONE_EVERY = 5;
export const STREAK_MAJOR_EVERY = 10;

export function isStreakMilestone(streak) {
  return streak > 0 && streak % STREAK_MILESTONE_EVERY === 0;
}

export function pickStreakCelebration({ streak = 0, newBest = false, perfect = false } = {}) {
  if (isStreakMilestone(streak)) {
    return { kind: 'streak', value: streak, major: streak % STREAK_MAJOR_EVERY === 0 };
  }
  if (newBest) return { kind: 'newBest', value: streak };
  if (perfect) return { kind: 'perfect' };
  return null;
}

// Badge text for a celebration event.
export function celebrationLabel({ kind, value } = {}) {
  if (kind === 'newBest') return 'NEW BEST!';
  if (kind === 'streak') return `${value} IN A ROW!`;
  if (kind === 'perfect') return value > 1 ? `PERFECT ×${value}` : 'PERFECT!';
  return '';
}
