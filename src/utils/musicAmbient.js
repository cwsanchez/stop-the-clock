// Pure musical data for the ambient bed in Classic and Weenie Hut Jr. Those
// modes start, stop and chain all the time, so a beat would keep falling
// out of step with the player's pauses. Instead: a slow, soft pad in the
// same G harmony as the groove (G – Em/G – C/G – Dsus4/G, one chord every
// 8 s), with no bass pulse, hi-hats, percussion or arpeggio. Every voice
// swells in over seconds, holds, and crossfades into the next chord's
// voice, so the bed is continuous (no gaps between swells) and has no
// felt pulse. No Web Audio here, so every event can be unit tested.
import { semitoneToFreq } from './harmonicAudio';
import { CHORDS } from './musicPattern';

// A coarse, slow grid: events land on half-second steps, but the voices
// are seconds long and staggered, so nothing is heard as a beat.
export const AMBIENT_STEP_SEC = 0.5;
export const AMBIENT_STEPS_PER_CHORD = 16; // 8 s per chord
export const AMBIENT_LOOP_STEPS = AMBIENT_STEPS_PER_CHORD * CHORDS.length; // 32 s loop

// Levels: softer than the groove (MUSIC_MASTER_GAIN 0.06). While the game
// waits on Chain after a successful stop it only dips a little, so it stays
// clearly audible (the groove's 0.02 duck made it nearly vanish).
export const AMBIENT_MASTER_GAIN = 0.04;
export const AMBIENT_WAIT_GAIN = 0.03;
export const AMBIENT_FADE_SEC = 1.2; // fade in / out and tier crossfades
export const AMBIENT_LOWPASS_HZ = 1800;
// A step the scheduler reaches up to this late (a busy main thread) still
// plays, a moment late: a skipped pad voice would leave an 8 s hole, and a
// slow swell starting 0.2 s late is inaudible.
export const AMBIENT_LATE_GRACE_SEC = 1;

export const AMBIENT_TIER_LAYERS = {
  1: ['drone', 'pad'],
  2: ['drone', 'pad', 'shimmer'],
  3: ['drone', 'pad', 'shimmer', 'air'],
};

const DRONE_ROOT_HZ = 98; // G2
const PAD_ROOT_HZ = 196; // G3
const HIGH_ROOT_HZ = 392; // G4, the SFX root

// Pad voices enter staggered (0, 1.5, 2.5 s into the chord), so a chord
// change is a slow bloom, not an attack.
export const PAD_ENTRY_STEPS = [0, 3, 5];
// Each voice's release starts exactly when the same voice of the next chord
// begins, and lasts as long as that voice's attack: a seamless crossfade.
const PAD_ATTACK = 2.5;
const PAD_HOLD = AMBIENT_STEPS_PER_CHORD * AMBIENT_STEP_SEC - PAD_ATTACK; // 5.5 s
const DRONE_ATTACK = 3;
const DRONE_HOLD = AMBIENT_STEPS_PER_CHORD * AMBIENT_STEP_SEC - DRONE_ATTACK; // 5 s
// Shimmer: two high chord tones that drift in mid-chord.
const SHIMMER = [{ step: 6, voice: 1 }, { step: 11, voice: 2 }];
// Air: one very soft high swell at an irregular point in each chord.
const AIR_STEPS = [2, 13, 7, 10];

// Consecutive chords are detuned a few cents apart, so a voice that keeps
// its pitch across a chord change (the G on the bottom) never cancels
// itself mid-crossfade; it just shimmers gently.
const DETUNE_CENTS = 4;

function ambientTone(layer, frequency, gain, attack, hold, release, { type = 'sine', detune = 0 } = {}) {
  return {
    layer, kind: 'tone', type, frequency, gain, attack, hold, duration: release, release: 'linear', detune,
  };
}

function wrap(step) {
  return ((Math.floor(step) % AMBIENT_LOOP_STEPS) + AMBIENT_LOOP_STEPS) % AMBIENT_LOOP_STEPS;
}

export function ambientChordIndex(step) {
  return Math.floor(wrap(step) / AMBIENT_STEPS_PER_CHORD);
}

export function ambientChordForStep(step) {
  return CHORDS[ambientChordIndex(step)];
}

// The voices that start on `step` (0..AMBIENT_LOOP_STEPS-1) at intensity
// `tier` (1–3; higher tiers add soft high layers, never rhythm). Gains are
// relative to the ambient master gain.
export function getAmbientStepEvents(step, tier = 1) {
  const t = Math.min(3, Math.max(1, Math.floor(Number(tier)) || 1));
  const layers = AMBIENT_TIER_LAYERS[t];
  const index = ambientChordIndex(step);
  const chord = CHORDS[index];
  const s = wrap(step) % AMBIENT_STEPS_PER_CHORD;
  const detune = index % 2 === 0 ? DETUNE_CENTS : -DETUNE_CENTS;
  const events = [];

  if (layers.includes('drone') && s === 0) {
    events.push(ambientTone('drone', DRONE_ROOT_HZ, 0.06, DRONE_ATTACK, DRONE_HOLD, DRONE_ATTACK, { detune }));
  }

  if (layers.includes('pad')) {
    PAD_ENTRY_STEPS.forEach((entry, voice) => {
      if (s !== entry) return;
      events.push(ambientTone('pad', semitoneToFreq(PAD_ROOT_HZ, chord.pad[voice]), 0.075,
        PAD_ATTACK, PAD_HOLD, PAD_ATTACK, { type: 'triangle', detune }));
    });
  }

  if (layers.includes('shimmer')) {
    SHIMMER.forEach(({ step: entry, voice }) => {
      if (s !== entry) return;
      events.push(ambientTone('shimmer', semitoneToFreq(HIGH_ROOT_HZ, chord.pad[voice]), 0.03,
        3, 1.5, 4, { detune: detune * 2 }));
    });
  }

  if (layers.includes('air') && s === AIR_STEPS[index]) {
    events.push(ambientTone('air', semitoneToFreq(HIGH_ROOT_HZ, chord.arp[(index + 1) % chord.arp.length] + 12), 0.018,
      1.5, 0.5, 3));
  }

  return events;
}
