import {
  AMBIENT_STEP_SEC, AMBIENT_LOOP_STEPS, AMBIENT_STEPS_PER_CHORD, AMBIENT_TIER_LAYERS,
  AMBIENT_MASTER_GAIN, AMBIENT_WAIT_GAIN, PAD_ENTRY_STEPS,
  ambientChordForStep, getAmbientStepEvents,
} from './musicAmbient';
import { MUSIC_MASTER_GAIN, MUSIC_DUCK_GAIN, CHORDS, getStepEvents, LOOP_STEPS } from './musicPattern';
import { getArrangement, ARRANGEMENTS } from './musicArrangements';
import { PENTATONIC_SEMITONES } from './harmonicAudio';

const allEvents = (tier) => {
  const out = [];
  for (let s = 0; s < AMBIENT_LOOP_STEPS; s += 1) {
    getAmbientStepEvents(s, tier).forEach((e) => out.push({ ...e, start: s * AMBIENT_STEP_SEC }));
  }
  return out;
};
const endOf = (e) => e.start + e.attack + (e.hold || 0) + e.duration;
const LOOP_SEC = AMBIENT_LOOP_STEPS * AMBIENT_STEP_SEC;

test('a slow loop: one chord every 8 s through the groove\'s G harmony', () => {
  expect(AMBIENT_STEPS_PER_CHORD * AMBIENT_STEP_SEC).toBe(8);
  expect(LOOP_SEC).toBe(32);
  expect([0, 16, 32, 48, 64].map((s) => ambientChordForStep(s).name)).toEqual(['G', 'Em', 'C', 'Dsus4', 'G']);
});

test('no bass pulse, hi-hats, percussion or arpeggio at any tier', () => {
  [1, 2, 3].forEach((tier) => {
    const events = allEvents(tier);
    const layers = new Set(events.map((e) => e.layer));
    ['bass', 'hat', 'energy', 'arp'].forEach((l) => expect(layers.has(l)).toBe(false));
    events.forEach((e) => {
      expect(e.kind).toBe('tone'); // no noise bursts
      expect(e.attack).toBeGreaterThanOrEqual(1.5); // swells, never plucks
      expect(e.release).toBe('linear');
      expect(e.attack + (e.hold || 0) + e.duration).toBeGreaterThanOrEqual(5);
    });
  });
});

test('no felt pulse: few note onsets, never on a steady grid', () => {
  const onsets = [...new Set(allEvents(3).map((e) => e.start))].sort((a, b) => a - b);
  // A handful of onsets per 8 s chord (a 120 BPM groove has 16 per 2 s bar).
  expect(onsets.length / (LOOP_SEC / 8)).toBeLessThanOrEqual(6);
  const gaps = onsets.slice(1).map((t, i) => t - onsets[i]);
  expect(new Set(gaps).size).toBeGreaterThan(2); // irregular spacing
});

test('the pad never leaves a gap: some voice is always at full level', () => {
  // Over two loops (so wrap-around voices count), sample every 0.1 s.
  const events = [...allEvents(1), ...allEvents(1).map((e) => ({ ...e, start: e.start + LOOP_SEC }))]
    .filter((e) => e.layer === 'pad');
  const level = (t) => events.reduce((sum, e) => {
    const peak = e.start + e.attack;
    const relStart = peak + e.hold;
    if (t < e.start || t > endOf(e)) return sum;
    if (t < peak) return sum + (t - e.start) / e.attack;
    if (t < relStart) return sum + 1;
    return sum + (endOf(e) - t) / e.duration;
  }, 0);
  for (let t = LOOP_SEC; t < LOOP_SEC * 2; t += 0.1) {
    // Three voices; each voice's crossfade sums to ~1, so ~3 throughout.
    expect(level(t)).toBeGreaterThan(2.5);
    expect(level(t)).toBeLessThan(3.5);
  }
});

test('each pad voice crossfades into the next chord\'s same voice', () => {
  const pads = allEvents(1).filter((e) => e.layer === 'pad');
  expect(pads).toHaveLength(PAD_ENTRY_STEPS.length * CHORDS.length);
  pads.forEach((e) => {
    // Release starts as the next chord's voice begins, as long as its attack.
    expect(e.attack + e.hold).toBeCloseTo(8);
    expect(e.duration).toBeCloseTo(e.attack);
  });
});

test('voices stay in the G harmony (pentatonic + C over the C chord)', () => {
  const allowed = new Set(PENTATONIC_SEMITONES.concat([5]));
  allEvents(3).forEach((e) => {
    const semis = Math.round(12 * Math.log2(e.frequency / 98)) % 12;
    expect(allowed.has(semis)).toBe(true);
  });
});

test('tiers add soft high layers on top of the last', () => {
  const layersAt = (tier) => [...new Set(allEvents(tier).map((e) => e.layer))].sort();
  expect(layersAt(1)).toEqual(['drone', 'pad']);
  expect(layersAt(2)).toEqual(['drone', 'pad', 'shimmer']);
  expect(layersAt(3)).toEqual(['air', 'drone', 'pad', 'shimmer']);
  expect(AMBIENT_TIER_LAYERS[3]).toEqual(expect.arrayContaining(AMBIENT_TIER_LAYERS[2]));
  expect(getAmbientStepEvents(0, 0)).toEqual(getAmbientStepEvents(0, 1));
  expect(getAmbientStepEvents(0, 9)).toEqual(getAmbientStepEvents(0, 3));
});

test('quieter than the groove, and waiting on Chain only dips a little', () => {
  expect(AMBIENT_MASTER_GAIN).toBeLessThan(MUSIC_MASTER_GAIN);
  expect(AMBIENT_WAIT_GAIN).toBeLessThan(AMBIENT_MASTER_GAIN);
  // Still clearly audible while waiting: well above the groove's duck.
  expect(AMBIENT_WAIT_GAIN).toBeGreaterThan(MUSIC_DUCK_GAIN);
  expect(AMBIENT_WAIT_GAIN / AMBIENT_MASTER_GAIN).toBeGreaterThanOrEqual(0.7);
  allEvents(3).forEach((e) => expect(e.gain).toBeLessThanOrEqual(0.1));
});

test('arrangements: ambient vs groove, unknown styles fall back to the groove', () => {
  expect(getArrangement('ambient').getStepEvents).toBe(getAmbientStepEvents);
  expect(getArrangement('groove').getStepEvents).toBe(getStepEvents);
  expect(getArrangement('nope')).toBe(ARRANGEMENTS.groove);
  expect(getArrangement('groove').loopSteps).toBe(LOOP_STEPS);
  expect(getArrangement('groove').lateGraceSec).toBe(0);
  expect(getArrangement('ambient').lateGraceSec).toBeGreaterThan(0);
});
