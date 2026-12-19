// Decides from game state whether the background music plays, whether it is
// ducked (quieter while the game waits on the player) and how intense it is
// (1–3, see TIER_LAYERS in musicPattern.js). Pure, so it is unit tested.

export const SILENT = Object.freeze({ playing: false, ducked: false, intensity: 1 });

// Classic / Weenie: the current streak.
function streakTier(streak) {
  if (streak >= 10) return 3;
  if (streak >= 3) return 2;
  return 1;
}

// Fever: the live multiplier.
function feverTier(multiplier) {
  if (multiplier >= 4) return 3;
  if (multiplier >= 2) return 2;
  return 1;
}

// Journey: a boss on screen is the most pressure; a raised tempo or a
// PERFECT chain lifts the groove a step.
function journeyTier({ currentBoss, currentSpecialBoss, tempoLevel = 0, perfectStreak = 0 }) {
  if (currentBoss || currentSpecialBoss) return 3;
  if (tempoLevel >= 1 || perfectStreak >= 3) return 2;
  return 1;
}

export function getMusicState({
  musicMuted = false,
  hidden = false,
  mode = 'classic',
  phase = 'idle',
  score = 0,
  feverRunActive = false,
  currentMultiplier = 1,
  journey = {},
} = {}) {
  if (musicMuted || hidden) return SILENT;

  if (mode === 'journey') {
    if (!journey.journeyActive || journey.journeyEnded) return SILENT;
    // Paused, or a perk draft / special-boss offer is waiting on the player.
    const ducked = Boolean(journey.paused || journey.perkDraft || journey.specialBossOffer);
    return { playing: true, ducked, intensity: journeyTier(journey) };
  }

  if (mode === 'fever') {
    if (!feverRunActive) return SILENT;
    return { playing: true, ducked: false, intensity: feverTier(currentMultiplier) };
  }

  // Classic / Weenie Hut Jr: plays while the clock runs, stays on (ducked)
  // after a successful stop while the streak lives, and stops on a miss.
  if (phase === 'running') return { playing: true, ducked: false, intensity: streakTier(score) };
  if (phase === 'stopped-success') return { playing: true, ducked: true, intensity: streakTier(score) };
  return SILENT;
}
