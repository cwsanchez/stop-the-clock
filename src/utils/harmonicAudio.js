// Pure musical / harmonic audio math for Tetris Effect-style flow escalation.
// Zero DOM, Web Audio, or React dependencies so every pitch, chord, and gating
// rule can be unit tested deterministically.

// Lush major pentatonic scale intervals (in semitones): 1, 2, 3, 5, 6.
export const PENTATONIC_SEMITONES = [0, 2, 4, 7, 9];

// G4 root: 2 octaves span G4 (392 Hz) -> E6 (1318.51 Hz), staying warm and
// musical without ever getting shrill at high streaks.
export const ROOT_FREQ_HZ = 392;

// 2 octaves (10 steps) before wrapping cleanly down one octave into octave 1.
export const PENTATONIC_STEPS_PER_OCTAVE = PENTATONIC_SEMITONES.length;
export const PENTATONIC_MAX_SPAN_STEPS = PENTATONIC_STEPS_PER_OCTAVE * 2;
export const MILESTONE_INTERVAL = 5;

function roundHz(hz) {
  return Math.round(hz * 100) / 100;
}

export function semitoneToFreq(rootHz, semitones) {
  return roundHz(rootHz * 2 ** (semitones / 12));
}

// Maps a 1-based hit streak onto a rising major pentatonic scale.
// Hits 1..10 climb two full octaves; hits 11+ wrap cleanly down one octave
// (into octave 1, steps 5..9) so long streaks stay bright and musical instead
// of climbing into shrill frequencies.
export function getPentatonicFrequency(streak = 1, { rootHz = ROOT_FREQ_HZ } = {}) {
  const n = Number(streak);
  const step = Number.isFinite(n) && n > 1 ? Math.floor(n) - 1 : 0;
  const effectiveStep = step < PENTATONIC_MAX_SPAN_STEPS
    ? step
    : PENTATONIC_STEPS_PER_OCTAVE + ((step - PENTATONIC_MAX_SPAN_STEPS) % PENTATONIC_STEPS_PER_OCTAVE);

  const octave = Math.floor(effectiveStep / PENTATONIC_STEPS_PER_OCTAVE);
  const degree = effectiveStep % PENTATONIC_STEPS_PER_OCTAVE;
  const semitones = octave * 12 + PENTATONIC_SEMITONES[degree];
  return semitoneToFreq(rootHz, semitones);
}

// Builds a soft, warm chime/synth voice stack for a hit at `streak`:
// fundamental sine + gentle perfect-fifth overtone + optional octave shimmer
// (shifting to a warm sub-octave if the octave would exceed 2200 Hz).
export function getHarmonicChimeVoices(streak = 1, { rootHz = ROOT_FREQ_HZ, bright = false } = {}) {
  const fundamental = getPentatonicFrequency(streak, { rootHz });
  const safeStreak = Number.isFinite(Number(streak)) ? Math.max(0, Math.floor(Number(streak))) : 0;

  const voices = [
    {
      frequency: fundamental,
      type: 'sine',
      gain: bright ? 0.135 : 0.125,
      attack: 0.008,
      duration: 0.24,
      delay: 0,
    },
    {
      frequency: roundHz(fundamental * 1.5),
      type: 'sine',
      gain: bright ? 0.036 : 0.028,
      attack: 0.01,
      duration: 0.18,
      delay: 0.012,
    },
  ];

  if (safeStreak >= 3 || bright) {
    const overtoneFreq = fundamental * 2 <= 2200
      ? roundHz(fundamental * 2)
      : roundHz(fundamental * 0.5);
    voices.push({
      frequency: overtoneFreq,
      type: 'sine',
      gain: bright ? 0.026 : 0.018,
      attack: 0.014,
      duration: 0.16,
      delay: 0.02,
    });
  }

  return voices;
}

export function isMilestoneStreak(streak = 0) {
  const n = Number(streak);
  return Number.isFinite(n) && n > 0 && Math.floor(n) === n && n % MILESTONE_INTERVAL === 0;
}

// Staggered warm major-add9 chord swell for streak milestones (5, 10, 15...),
// Fever / Journey PERFECT chains, and NEW BEST celebrations.
export function getMilestoneChord(variant = 'milestone', { streak = 5, rootHz = ROOT_FREQ_HZ } = {}) {
  const safeStreak = Number.isFinite(Number(streak)) ? Math.max(1, Math.floor(Number(streak))) : 1;

  if (variant === 'newBest') {
    const intervals = [0, 4, 7, 12, 14]; // lush major add9 + octave bloom
    return intervals.map((semi, idx) => ({
      frequency: semitoneToFreq(rootHz, semi),
      type: idx === 0 ? 'triangle' : 'sine',
      gain: idx === 0 ? 0.075 : 0.065 - idx * 0.005,
      attack: 0.032,
      duration: 0.62,
      delay: idx * 0.055,
    }));
  }

  if (variant === 'feverPerfect') {
    // Climb root gently across the lower pentatonic octave for chain variety.
    const chainRoot = getPentatonicFrequency(((safeStreak - 1) % PENTATONIC_STEPS_PER_OCTAVE) + 1, { rootHz });
    const intervals = safeStreak >= 4 ? [0, 4, 7, 14] : [0, 4, 7];
    return intervals.map((semi, idx) => ({
      frequency: semitoneToFreq(chainRoot, semi),
      type: 'sine',
      gain: 0.058 - idx * 0.007,
      attack: 0.024,
      duration: 0.42,
      delay: idx * 0.036,
    }));
  }

  // 'milestone': streak 5, 10, 15... (major bloom every 10 hits)
  const isMajor = safeStreak >= 10 && safeStreak % 10 === 0;
  const intervals = isMajor ? [0, 4, 7, 12, 14] : [0, 4, 7, 14];
  return intervals.map((semi, idx) => ({
    frequency: semitoneToFreq(rootHz, semi),
    type: idx === 0 ? 'triangle' : 'sine',
    gain: (isMajor ? 0.068 : 0.058) - idx * 0.006,
    attack: 0.035,
    duration: isMajor ? 0.65 : 0.52,
    delay: idx * 0.045,
  }));
}

// Gates the subtle :00 rhythmic beat pulse. Stops immediately when not running,
// paused, muted, or before a streak is underway.
export function shouldPlayBeatPulse({
  streak = 0,
  flowTier = 0,
  running = false,
  paused = false,
  muted = false,
} = {}) {
  if (!running || paused || muted) return false;
  return flowTier >= 2 || streak >= 2;
}

// Escalating :00 beat pulse recipe across flow tiers:
//   Tier 2 (or streak >= 2): soft warm sub-pulse locked to G2 (98 Hz -> 64 Hz)
//   Tier 3:                  sub-pulse + subtle tonic harmonic tick (G4)
//   Tier 4 ("Zone"):         sub-pulse + warm tonic & fifth harmonic shimmer (G4 + D5)
export function getBeatPulseSpec(flowTier = 0, streak = 0) {
  const safeTier = Number.isFinite(Number(flowTier)) ? Math.floor(Number(flowTier)) : 0;
  const safeStreak = Number.isFinite(Number(streak)) ? Math.floor(Number(streak)) : 0;
  const effectiveTier = safeTier >= 2 ? Math.min(4, safeTier) : (safeStreak >= 2 ? 2 : 0);

  if (effectiveTier < 2) return null;

  if (effectiveTier === 2) {
    return {
      tier: 2,
      sub: {
        startFreq: 98,
        endFreq: 64,
        gain: 0.06,
        attack: 0.006,
        duration: 0.14,
      },
      ticks: [],
    };
  }

  if (effectiveTier === 3) {
    return {
      tier: 3,
      sub: {
        startFreq: 98,
        endFreq: 64,
        gain: 0.072,
        attack: 0.006,
        duration: 0.15,
      },
      ticks: [
        { frequency: ROOT_FREQ_HZ, gain: 0.022, attack: 0.005, duration: 0.055 },
      ],
    };
  }

  return {
    tier: 4,
    sub: {
      startFreq: 98,
      endFreq: 64,
      gain: 0.082,
      attack: 0.006,
      duration: 0.16,
    },
    ticks: [
      { frequency: ROOT_FREQ_HZ, gain: 0.024, attack: 0.005, duration: 0.06 },
      { frequency: roundHz(ROOT_FREQ_HZ * 1.5), gain: 0.015, attack: 0.008, duration: 0.075 },
    ],
  };
}

// Smooth low-pass descending "power-down" release for misses (playFail).
export const POWER_DOWN_SPEC = {
  type: 'triangle',
  startFreq: 293.66, // D4
  endFreq: 98,       // G2
  filterStartHz: 920,
  filterEndHz: 140,
  gain: 0.095,
  attack: 0.012,
  duration: 0.36,
};

// Short bright "pop" for boss / reaper orb clicks: a quick sine pitch drop
// with a fast attack, so every orb tap answers (on :00 or not).
export const ORB_POP_SPEC = {
  type: 'sine',
  startFreq: 1180,
  endFreq: 520,
  gain: 0.13,
  attack: 0.003,
  duration: 0.09,
};
