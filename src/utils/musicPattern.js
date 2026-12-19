// Pure musical data for the groove (Fever and Journey; Classic / Weenie use
// the ambient bed in musicAmbient.js): a 4-bar, 120 BPM loop on a 16th-note
// grid, in G major to sit under the G pentatonic SFX chimes. No Web Audio
// here, so every step can be unit tested.
import { semitoneToFreq } from './harmonicAudio';

export const BPM = 120;
export const STEPS_PER_BEAT = 4; // 16th notes
export const STEP_SEC = 60 / BPM / STEPS_PER_BEAT; // 0.125 s
export const STEPS_PER_BAR = 16;
export const LOOP_BARS = 4;
export const LOOP_STEPS = STEPS_PER_BAR * LOOP_BARS;

// Levels. The SFX voices peak around 0.06–0.14 straight into the speakers;
// every music note goes through this master gain, so the music stays well
// underneath them.
export const MUSIC_MASTER_GAIN = 0.06;
export const MUSIC_DUCK_GAIN = 0.02;
export const MUSIC_FADE_SEC = 0.3;
export const MUSIC_FAST_FADE_SEC = 0.05;
export const MUSIC_LOWPASS_HZ = 2400;

export const MIN_TIER = 1;
export const MAX_TIER = 3;

const BASS_ROOT_HZ = 98; // G2
const PAD_ROOT_HZ = 196; // G3
const ARP_ROOT_HZ = 392; // G4, the SFX root

// G – Em – C – Dsus4, one chord per bar. Semitones from G in each register.
// The pad keeps G on the bottom and Dsus4 avoids F#, so nothing rubs
// against the pentatonic chimes (G A B D E).
export const CHORDS = [
  { name: 'G', bass: 0, pad: [0, 4, 7], arp: [0, 4, 7, 12] },
  { name: 'Em', bass: -3, pad: [0, 4, 9], arp: [0, 4, 9, 12] },
  { name: 'C', bass: 5, pad: [0, 5, 9], arp: [0, 5, 9, 12] },
  { name: 'Dsus4', bass: 7, pad: [0, 2, 7], arp: [0, 2, 7, 12] },
];

// Which layers play at each intensity tier (each tier adds to the last).
export const TIER_LAYERS = {
  1: ['bass', 'pad'],
  2: ['bass', 'pad', 'arp', 'hat'],
  3: ['bass', 'pad', 'arp', 'hat', 'energy'],
};

const ARP_ORDER = [0, 1, 2, 3, 2, 1, 2, 3];

export function clampTier(tier) {
  const n = Math.floor(Number(tier));
  if (!Number.isFinite(n)) return MIN_TIER;
  return Math.min(MAX_TIER, Math.max(MIN_TIER, n));
}

export function chordForStep(step) {
  const s = ((Math.floor(step) % LOOP_STEPS) + LOOP_STEPS) % LOOP_STEPS;
  return CHORDS[Math.floor(s / STEPS_PER_BAR)];
}

function tone(layer, frequency, gain, attack, duration, type = 'sine') {
  return { layer, kind: 'tone', type, frequency, gain, attack, duration };
}

function noise(layer, gain, duration, filterType, filterHz) {
  return { layer, kind: 'noise', gain, attack: 0.003, duration, filter: { type: filterType, frequency: filterHz } };
}

// The notes that start on `step` (0..LOOP_STEPS-1) at intensity `tier`.
// Gains are relative to the music master gain.
export function getStepEvents(step, tier = MIN_TIER) {
  const layers = TIER_LAYERS[clampTier(tier)];
  const chord = chordForStep(step);
  const s = ((Math.floor(step) % STEPS_PER_BAR) + STEPS_PER_BAR) % STEPS_PER_BAR;
  const events = [];

  // Soft sub pulse on every beat, a little stronger on 1 and 3.
  if (layers.includes('bass') && s % 4 === 0) {
    const strong = s % 8 === 0;
    events.push(tone('bass', semitoneToFreq(BASS_ROOT_HZ, chord.bass), strong ? 0.5 : 0.32, 0.012, 0.34));
  }

  // Warm pad: the chord swells in at the top of each bar and fades by its end.
  if (layers.includes('pad') && s === 0) {
    chord.pad.forEach((semi) => {
      events.push(tone('pad', semitoneToFreq(PAD_ROOT_HZ, semi), 0.11, 0.45, 1.6, 'triangle'));
    });
  }

  // Gentle 8th-note arpeggio over the chord.
  if (layers.includes('arp') && s % 2 === 0) {
    const note = chord.arp[ARP_ORDER[s / 2]];
    events.push(tone('arp', semitoneToFreq(ARP_ROOT_HZ, note), 0.14, 0.01, 0.2));
  }

  // Light off-beat hi-hat.
  if (layers.includes('hat') && s % 4 === 2) {
    events.push(noise('hat', 0.1, 0.045, 'highpass', 7000));
  }

  // Energy: soft backbeat, 16th shaker and an octave bass bounce.
  if (layers.includes('energy')) {
    if (s === 4 || s === 12) events.push(noise('energy', 0.12, 0.11, 'bandpass', 1800));
    if (s % 2 === 1) events.push(noise('energy', 0.04, 0.03, 'highpass', 8000));
    if (s === 6 || s === 14) {
      events.push(tone('energy', semitoneToFreq(BASS_ROOT_HZ, chord.bass + 12), 0.22, 0.01, 0.14));
    }
  }

  return events;
}
