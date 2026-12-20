import {
  BPM, STEP_SEC, LOOP_STEPS, STEPS_PER_BAR, CHORDS, TIER_LAYERS,
  MUSIC_MASTER_GAIN, MUSIC_DUCK_GAIN,
  clampTier, chordForStep, getStepEvents,
} from './musicPattern';
import { PENTATONIC_SEMITONES } from './harmonicAudio';

const layersAt = (tier) => {
  const set = new Set();
  for (let s = 0; s < LOOP_STEPS; s += 1) getStepEvents(s, tier).forEach((e) => set.add(e.layer));
  return [...set].sort();
};

test('120 BPM on a 16th-note grid: 125 ms steps, 4-bar loop', () => {
  expect(BPM).toBe(120);
  expect(STEP_SEC).toBeCloseTo(0.125);
  expect(LOOP_STEPS).toBe(64);
});

test('one chord per bar, cycling through the progression', () => {
  expect(chordForStep(0).name).toBe('G');
  expect(chordForStep(STEPS_PER_BAR).name).toBe('Em');
  expect(chordForStep(STEPS_PER_BAR * 3 + 15).name).toBe('Dsus4');
  expect(chordForStep(LOOP_STEPS).name).toBe('G');
});

test('arp notes stay inside G major pentatonic (no clash with SFX chimes)', () => {
  const allowed = new Set(PENTATONIC_SEMITONES.concat([5])); // + C over the C chord
  CHORDS.forEach((c) => c.arp.forEach((semi) => expect(allowed.has(semi % 12)).toBe(true)));
});

test('each tier adds layers on top of the last', () => {
  expect(layersAt(1)).toEqual(['bass', 'pad']);
  expect(layersAt(2)).toEqual(['arp', 'bass', 'hat', 'pad']);
  expect(layersAt(3)).toEqual(['arp', 'bass', 'energy', 'hat', 'pad']);
  expect(TIER_LAYERS[3]).toEqual(expect.arrayContaining(TIER_LAYERS[2]));
});

test('bass pulses on every beat; pad swells at the top of the bar', () => {
  const bassSteps = [];
  for (let s = 0; s < STEPS_PER_BAR; s += 1) {
    if (getStepEvents(s, 1).some((e) => e.layer === 'bass')) bassSteps.push(s);
  }
  expect(bassSteps).toEqual([0, 4, 8, 12]);
  expect(getStepEvents(0, 1).filter((e) => e.layer === 'pad')).toHaveLength(3);
});

test('every note has a soft envelope and modest relative gain', () => {
  for (let s = 0; s < LOOP_STEPS; s += 1) {
    getStepEvents(s, 3).forEach((e) => {
      expect(e.attack).toBeGreaterThan(0);
      expect(e.duration).toBeGreaterThan(0);
      expect(e.gain).toBeLessThanOrEqual(0.5);
    });
  }
  // Even a full-strength note stays far below the SFX gains (~0.06–0.14).
  expect(MUSIC_MASTER_GAIN * 0.5).toBeLessThan(0.06);
  expect(MUSIC_DUCK_GAIN).toBeLessThan(MUSIC_MASTER_GAIN);
});

test('clampTier keeps tiers in 1..3', () => {
  expect(clampTier(0)).toBe(1);
  expect(clampTier(9)).toBe(3);
  expect(clampTier('x')).toBe(1);
  expect(clampTier(2.7)).toBe(2);
});
