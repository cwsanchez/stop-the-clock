import {
  ROOT_FREQ_HZ,
  getPentatonicFrequency,
  getHarmonicChimeVoices,
  isMilestoneStreak,
  getMilestoneChord,
  shouldPlayBeatPulse,
  getBeatPulseSpec,
  POWER_DOWN_SPEC,
} from './harmonicAudio';

describe('harmonicAudio pure helpers', () => {
  test('getPentatonicFrequency climbs a 2-octave major pentatonic scale for streaks 1..10', () => {
    const freqs = Array.from({ length: 10 }, (_, i) => getPentatonicFrequency(i + 1));
    expect(freqs[0]).toBe(ROOT_FREQ_HZ); // G4 = 392 Hz
    for (let i = 1; i < freqs.length; i++) {
      expect(freqs[i]).toBeGreaterThan(freqs[i - 1]);
    }
    // Streak 6 is exactly one octave above streak 1
    expect(freqs[5]).toBeCloseTo(freqs[0] * 2, 1);
    // Top of 2-octave span stays warm and non-shrill (E6 ≈ 1318.51 Hz)
    expect(freqs[9]).toBeLessThanOrEqual(1320);
  });

  test('getPentatonicFrequency wraps cleanly down one octave at streak 11+ instead of getting shrill', () => {
    const streak6 = getPentatonicFrequency(6);
    const streak10 = getPentatonicFrequency(10);
    const streak11 = getPentatonicFrequency(11);
    const streak15 = getPentatonicFrequency(15);
    const streak16 = getPentatonicFrequency(16);
    const streak50 = getPentatonicFrequency(50);

    expect(streak11).toBe(streak6); // Wraps cleanly down 1 octave from G6 to G5
    expect(streak15).toBe(streak10);
    expect(streak16).toBe(streak6);
    expect(streak50).toBeLessThanOrEqual(streak10);
    expect(streak50).toBeGreaterThanOrEqual(ROOT_FREQ_HZ);
  });

  test('getPentatonicFrequency handles default, 0, negative, and NaN inputs safely', () => {
    expect(getPentatonicFrequency()).toBe(ROOT_FREQ_HZ);
    expect(getPentatonicFrequency(0)).toBe(ROOT_FREQ_HZ);
    expect(getPentatonicFrequency(-5)).toBe(ROOT_FREQ_HZ);
    expect(getPentatonicFrequency(NaN)).toBe(ROOT_FREQ_HZ);
  });

  test('getHarmonicChimeVoices layers fundamental + fifth and adds non-shrill shimmer at streak >= 3', () => {
    const v1 = getHarmonicChimeVoices(1);
    expect(v1).toHaveLength(2);
    expect(v1[0].frequency).toBe(ROOT_FREQ_HZ);
    expect(v1[1].frequency).toBeCloseTo(ROOT_FREQ_HZ * 1.5, 1);

    const v3 = getHarmonicChimeVoices(3);
    expect(v3).toHaveLength(3);
    expect(v3[2].frequency).toBeCloseTo(v3[0].frequency * 2, 1);

    // At high streak (E6 = 1318.51 Hz), octave would exceed 2200 Hz, so shimmer uses warm sub-octave
    const v10 = getHarmonicChimeVoices(10, { bright: true });
    expect(v10).toHaveLength(3);
    expect(v10[2].frequency).toBeCloseTo(v10[0].frequency * 0.5, 1);
  });

  test('isMilestoneStreak detects multiples of 5 only', () => {
    expect(isMilestoneStreak(0)).toBe(false);
    expect(isMilestoneStreak(-5)).toBe(false);
    expect(isMilestoneStreak(1)).toBe(false);
    expect(isMilestoneStreak(4)).toBe(false);
    expect(isMilestoneStreak(5)).toBe(true);
    expect(isMilestoneStreak(10)).toBe(true);
    expect(isMilestoneStreak(15)).toBe(true);
    expect(isMilestoneStreak(20)).toBe(true);
    expect(isMilestoneStreak(5.5)).toBe(false);
    expect(isMilestoneStreak(NaN)).toBe(false);
  });

  test('getMilestoneChord generates warm staggered chord swells for milestones, feverPerfect, and newBest', () => {
    const m5 = getMilestoneChord('milestone', { streak: 5 });
    const m10 = getMilestoneChord('milestone', { streak: 10 });
    const fp2 = getMilestoneChord('feverPerfect', { streak: 2 });
    const fp4 = getMilestoneChord('feverPerfect', { streak: 4 });
    const nb = getMilestoneChord('newBest');

    expect(m5).toHaveLength(4);
    expect(m10).toHaveLength(5); // major milestone adds octave shimmer
    expect(fp2).toHaveLength(3);
    expect(fp4).toHaveLength(4);
    expect(nb).toHaveLength(5);

    // Notes stagger monotonically in time with smooth attack
    [m5, m10, fp2, nb].forEach((chord) => {
      for (let i = 1; i < chord.length; i++) {
        expect(chord[i].delay).toBeGreaterThan(chord[i - 1].delay);
        expect(chord[i].frequency).toBeGreaterThan(chord[i - 1].frequency);
        expect(chord[i].attack).toBeGreaterThan(0);
      }
    });
  });

  test('shouldPlayBeatPulse gates strictly on running, paused, muted, and streak/flowTier', () => {
    expect(shouldPlayBeatPulse({ running: false, streak: 5, flowTier: 2 })).toBe(false);
    expect(shouldPlayBeatPulse({ running: true, paused: true, streak: 5, flowTier: 2 })).toBe(false);
    expect(shouldPlayBeatPulse({ running: true, muted: true, streak: 5, flowTier: 2 })).toBe(false);
    expect(shouldPlayBeatPulse({ running: true, streak: 0, flowTier: 0 })).toBe(false);
    expect(shouldPlayBeatPulse({ running: true, streak: 1, flowTier: 1 })).toBe(false);
    expect(shouldPlayBeatPulse({ running: true, streak: 2, flowTier: 1 })).toBe(true);
    expect(shouldPlayBeatPulse({ running: true, streak: 3, flowTier: 2 })).toBe(true);
    expect(shouldPlayBeatPulse({ running: true, streak: 10, flowTier: 4 })).toBe(true);
  });

  test('getBeatPulseSpec escalates gently across flow tiers and stays subtle', () => {
    expect(getBeatPulseSpec(0, 0)).toBeNull();
    expect(getBeatPulseSpec(1, 1)).toBeNull();

    const t2 = getBeatPulseSpec(2, 3);
    const t2FromStreak = getBeatPulseSpec(1, 2);
    const t3 = getBeatPulseSpec(3, 6);
    const t4 = getBeatPulseSpec(4, 10);

    expect(t2.tier).toBe(2);
    expect(t2FromStreak.tier).toBe(2);
    expect(t2.ticks).toHaveLength(0);
    expect(t3.tier).toBe(3);
    expect(t3.ticks).toHaveLength(1);
    expect(t4.tier).toBe(4);
    expect(t4.ticks).toHaveLength(2);

    // Sub-pulse gain stays subtle (well below hit chime fundamental)
    expect(t2.sub.gain).toBeLessThan(0.1);
    expect(t4.sub.gain).toBeLessThan(0.1);
    expect(t3.sub.gain).toBeGreaterThan(t2.sub.gain);
    expect(t4.sub.gain).toBeGreaterThan(t3.sub.gain);
  });

  test('POWER_DOWN_SPEC defines a descending low-pass release', () => {
    expect(POWER_DOWN_SPEC.endFreq).toBeLessThan(POWER_DOWN_SPEC.startFreq);
    expect(POWER_DOWN_SPEC.filterEndHz).toBeLessThan(POWER_DOWN_SPEC.filterStartHz);
    expect(POWER_DOWN_SPEC.duration).toBeGreaterThan(0);
  });
});
