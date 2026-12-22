// Decides from game state whether the background music plays, which
// arrangement (`style`, see musicArrangements.js), whether it is ducked
// (quieter while the game waits on the player) and how intense it is (1–3).
// Pure, so it is unit tested.
//
// - Fever and Journey: the adaptive 120 BPM 'groove'.
// - Classic and Weenie Hut Jr: the beatless 'ambient' pad. Those modes
//   start, stop and chain constantly, so a beat would fall out of step with
//   the player's pauses. The pad plays from the first Start for as long as
//   the streak lives: softly while waiting on Chain, and straight through a
//   Chain's brief idle gap (`lingerMs`), never restarting. A miss, Reset,
//   leaving the mode, the Music toggle or a hidden tab fade it out.

export const SILENT = Object.freeze({
  playing: false, ducked: false, intensity: 1, style: 'groove', lingerMs: 0,
});

// Chain sends the clock through 'idle' for ~50 ms before it runs again
// (App's handleChain). Idle only stops the ambient bed if it lasts longer
// than this, so a Chain never interrupts it while a Reset (which stays
// idle) still fades it out a moment later.
export const CHAIN_LINGER_MS = 400;

// Classic / Weenie: the current streak.
function streakTier(streak) {
  if (streak >= 10) return 3;
  if (streak >= 3) return 2;
  return 1;
}

// Fever: the live multiplier (Overdrive keeps the peak groove tier).
function feverTier(multiplier, overdriveActive = false) {
  if (overdriveActive || multiplier >= 4) return 3;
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

function groove(ducked, intensity) {
  return { playing: true, ducked, intensity, style: 'groove', lingerMs: 0 };
}

export function getMusicState({
  muted = false,
  musicMuted = false,
  hidden = false,
  mode = 'classic',
  phase = 'idle',
  score = 0,
  feverRunActive = false,
  currentMultiplier = 1,
  feverOverdriveActive = false,
  journey = {},
} = {}) {
  if (muted || musicMuted || hidden) return SILENT;

  if (mode === 'journey') {
    if (!journey.journeyActive || journey.journeyEnded) return SILENT;
    // Paused, or a perk draft / special-boss offer is waiting on the player.
    const ducked = Boolean(journey.paused || journey.perkDraft || journey.specialBossOffer);
    return groove(ducked, journeyTier(journey));
  }

  if (mode === 'fever') {
    if (!feverRunActive) return SILENT;
    return groove(false, feverTier(currentMultiplier, feverOverdriveActive));
  }

  // Classic / Weenie Hut Jr: the ambient bed plays while the clock runs,
  // stays on (a little softer) after a successful stop while the streak
  // lives, carries through a Chain's idle gap, and stops on a miss.
  const ambient = { ducked: false, intensity: streakTier(score), style: 'ambient', lingerMs: 0 };
  if (phase === 'running') return { ...ambient, playing: true };
  if (phase === 'stopped-success') return { ...ambient, playing: true, ducked: true };
  if (phase === 'idle') return { ...ambient, playing: false, ducked: true, lingerMs: CHAIN_LINGER_MS };
  return { ...SILENT, style: 'ambient' };
}
