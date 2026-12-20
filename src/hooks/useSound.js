import { useCallback, useRef } from 'react';
import useSettingsStore from '../stores/useSettingsStore';
import {
  getHarmonicChimeVoices,
  getMilestoneChord,
  isMilestoneStreak,
  getBeatPulseSpec,
  POWER_DOWN_SPEC,
  ORB_POP_SPEC,
} from '../utils/harmonicAudio';

let audioCtx = null;

// Kept exported for backwards compatibility with docs / callers.
export const HIT_PITCH_STREAK_CAP = 8;

// Test-only helper to clear the cached AudioContext between unit tests.
export function __resetAudioContextForTests() {
  audioCtx = null;
}

// Shared with the background music (useMusic) so the app keeps one context.
export function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  if (!audioCtx) {
    audioCtx = new AudioCtor();
  }
  if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
    try {
      const p = audioCtx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) {
      // Resume may be rejected before a user gesture; fail silently.
    }
  }
  return audioCtx;
}

function scheduleVoice(ctx, {
  frequency,
  type = 'sine',
  gain = 0.12,
  attack = 0.008,
  duration = 0.2,
  delay = 0,
}) {
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);

  if (typeof env.gain.linearRampToValueAtTime === 'function' && attack > 0) {
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(gain, start + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, start + attack + duration);
  } else {
    env.gain.setValueAtTime(gain, start);
    env.gain.exponentialRampToValueAtTime(0.001, start + duration);
  }

  osc.connect(env);
  env.connect(ctx.destination);

  osc.start(start);
  osc.stop(start + attack + duration + 0.02);
}

export default function useSound() {
  const lastPlayedRef = useRef(0);

  const playTone = useCallback((frequency, duration, type = 'sine', volume = 0.15) => {
    if (useSettingsStore.getState().muted) return;
    const now = Date.now();
    if (now - lastPlayedRef.current < 100) return;
    lastPlayedRef.current = now;

    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      scheduleVoice(ctx, { frequency, duration, type, gain: volume, attack: 0.006, delay: 0 });
    } catch (e) {
      // Audio may not be available
    }
  }, []);

  const playToneImmediate = useCallback((frequency, duration, type = 'sine', volume = 0.15) => {
    if (useSettingsStore.getState().muted) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      scheduleVoice(ctx, { frequency, duration, type, gain: volume, attack: 0.006, delay: 0 });
    } catch (e) {
      // Audio may not be available
    }
  }, []);

  const playVoices = useCallback((voices) => {
    if (useSettingsStore.getState().muted) return;
    if (!Array.isArray(voices) || voices.length === 0) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      voices.forEach((voice) => scheduleVoice(ctx, voice));
    } catch (e) {
      // Audio may not be available
    }
  }, []);

  const playMilestoneChord = useCallback((variant = 'milestone', streak = 5) => {
    playVoices(getMilestoneChord(variant, { streak }));
  }, [playVoices]);

  // Rising major pentatonic chime that wraps cleanly an octave at high streaks.
  // Default streak = 1 keeps zero-arg callers working cleanly.
  const playSuccess = useCallback((streak = 1) => {
    if (useSettingsStore.getState().muted) return;
    const voices = getHarmonicChimeVoices(streak);
    playVoices(voices);
    if (isMilestoneStreak(streak)) {
      playMilestoneChord('milestone', streak);
    }
  }, [playVoices, playMilestoneChord]);

  // Tactile low-pass descending "power-down" release on a miss.
  const playFail = useCallback(() => {
    if (useSettingsStore.getState().muted) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const {
        type, startFreq, endFreq, filterStartHz, filterEndHz, gain, attack, duration,
      } = POWER_DOWN_SPEC;
      const start = ctx.currentTime;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, start);
      if (typeof osc.frequency.exponentialRampToValueAtTime === 'function') {
        osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
      }

      if (typeof env.gain.linearRampToValueAtTime === 'function') {
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(gain, start + attack);
        env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      } else {
        env.gain.setValueAtTime(gain, start);
        env.gain.exponentialRampToValueAtTime(0.001, start + duration);
      }

      if (typeof ctx.createBiquadFilter === 'function') {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(filterStartHz, start);
        if (typeof filter.frequency.exponentialRampToValueAtTime === 'function') {
          filter.frequency.exponentialRampToValueAtTime(filterEndHz, start + duration);
        }
        osc.connect(filter);
        filter.connect(env);
      } else {
        osc.connect(env);
      }

      env.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    } catch (e) {
      // Audio may not be available
    }
  }, []);

  // Warm layered harmonic chord bloom on NEW BEST!
  const playNewBest = useCallback(() => {
    playMilestoneChord('newBest', 10);
  }, [playMilestoneChord]);

  // Fever near hit: warm pentatonic chime climbing softly with the chain.
  const playFeverHit = useCallback((streak = 1) => {
    const voices = getHarmonicChimeVoices(streak);
    playVoices(voices);
    if (isMilestoneStreak(streak)) {
      playMilestoneChord('milestone', streak);
    }
  }, [playVoices, playMilestoneChord]);

  // Fever PERFECT hit: bright pentatonic chime + harmonic chord bloom on chains.
  const playFeverPerfect = useCallback((perfectStreak = 1, hitStreak = perfectStreak) => {
    const step = Math.max(perfectStreak || 1, hitStreak || 1);
    playVoices(getHarmonicChimeVoices(step, { bright: true }));
    if (perfectStreak >= 2) {
      playMilestoneChord('feverPerfect', perfectStreak);
    } else if (isMilestoneStreak(hitStreak)) {
      playMilestoneChord('milestone', hitStreak);
    }
  }, [playVoices, playMilestoneChord]);

  // Subtle low-frequency rhythmic :00 pulse escalating smoothly across flow tiers.
  const playBeatPulse = useCallback((flowTier = 0, streak = 0) => {
    if (useSettingsStore.getState().muted) return;
    const spec = getBeatPulseSpec(flowTier, streak);
    if (!spec) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const start = ctx.currentTime;
      const { sub, ticks } = spec;

      const subOsc = ctx.createOscillator();
      const subEnv = ctx.createGain();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(sub.startFreq, start);
      if (typeof subOsc.frequency.exponentialRampToValueAtTime === 'function') {
        subOsc.frequency.exponentialRampToValueAtTime(sub.endFreq, start + sub.duration);
      }
      if (typeof subEnv.gain.linearRampToValueAtTime === 'function') {
        subEnv.gain.setValueAtTime(0.0001, start);
        subEnv.gain.linearRampToValueAtTime(sub.gain, start + sub.attack);
        subEnv.gain.exponentialRampToValueAtTime(0.0001, start + sub.duration);
      } else {
        subEnv.gain.setValueAtTime(sub.gain, start);
        subEnv.gain.exponentialRampToValueAtTime(0.001, start + sub.duration);
      }
      subOsc.connect(subEnv);
      subEnv.connect(ctx.destination);
      subOsc.start(start);
      subOsc.stop(start + sub.duration + 0.02);

      ticks.forEach((tick) => {
        scheduleVoice(ctx, {
          frequency: tick.frequency,
          type: 'sine',
          gain: tick.gain,
          attack: tick.attack,
          duration: tick.duration,
          delay: 0,
        });
      });
    } catch (e) {
      // Audio may not be available
    }
  }, []);

  const playMultiplierChime = useCallback((multiplier) => {
    const baseFreq = 440 + (multiplier - 1) * 165;
    playToneImmediate(baseFreq, 0.1, 'sine', 0.12);
    setTimeout(() => playToneImmediate(baseFreq * 1.25, 0.1, 'sine', 0.12), 80);
    setTimeout(() => playToneImmediate(baseFreq * 1.5, 0.15, 'sine', 0.14), 160);
    if (multiplier >= 3) {
      setTimeout(() => playToneImmediate(baseFreq * 2, 0.2, 'sine', 0.13), 240);
    }
    if (multiplier >= 4) {
      setTimeout(() => playToneImmediate(baseFreq * 2.5, 0.25, 'triangle', 0.1), 320);
    }
  }, [playToneImmediate]);

  const playFeverEnd = useCallback(() => {
    playFail();
  }, [playFail]);

  const playLifeLost = useCallback(() => {
    playFail();
  }, [playFail]);

  const playBossDefeat = useCallback(() => {
    playMilestoneChord('newBest', 10);
  }, [playMilestoneChord]);

  const playPowerUp = useCallback(() => {
    playToneImmediate(660, 0.08, 'sine', 0.12);
    setTimeout(() => playToneImmediate(990, 0.08, 'sine', 0.12), 50);
    setTimeout(() => playToneImmediate(1320, 0.12, 'sine', 0.1), 100);
  }, [playToneImmediate]);

  const playShieldBreak = useCallback(() => {
    playToneImmediate(800, 0.1, 'square', 0.09);
    setTimeout(() => playToneImmediate(400, 0.2, 'triangle', 0.08), 50);
    setTimeout(() => playToneImmediate(200, 0.3, 'triangle', 0.06), 100);
  }, [playToneImmediate]);

  // Fever 2.0 Overdrive activation: bright harmonic chord bloom.
  const playOverdriveStart = useCallback(() => {
    playMilestoneChord('newBest', 10);
  }, [playMilestoneChord]);

  // Fever 2.0 Heat Shield save: resonant harmonic cushion + soft shield absorb chime.
  const playHeatShieldSave = useCallback(() => {
    playVoices([
      { frequency: 587.33, type: 'triangle', gain: 0.11, attack: 0.006, duration: 0.14, delay: 0 },
      { frequency: 440, type: 'sine', gain: 0.1, attack: 0.008, duration: 0.22, delay: 0.05 },
      { frequency: 392, type: 'sine', gain: 0.09, attack: 0.01, duration: 0.28, delay: 0.11 },
    ]);
  }, [playVoices]);

  // Journey hit: warm pentatonic voices per tier; PERFECT climbs the scale
  // and blooms into a harmonic chord swell on chains / milestones.
  const playHitTier = useCallback((tier, perfectStreak = 0) => {
    if (tier === 'perfect') {
      const step = Math.max(1, perfectStreak || 1);
      playVoices(getHarmonicChimeVoices(step, { bright: true }));
      if (perfectStreak >= 3 || isMilestoneStreak(perfectStreak)) {
        playMilestoneChord('feverPerfect', perfectStreak);
      }
    } else if (tier === 'great') {
      playVoices(getHarmonicChimeVoices(2));
    } else {
      playVoices(getHarmonicChimeVoices(1));
    }
  }, [playVoices, playMilestoneChord]);

  // A power-up put to use: a quick upward sweep, unlike the storing chime.
  const playPowerUpUse = useCallback(() => {
    playToneImmediate(392, 0.06, 'square', 0.06);
    setTimeout(() => playToneImmediate(784, 0.1, 'square', 0.06), 40);
    setTimeout(() => playToneImmediate(1568, 0.16, 'sine', 0.1), 80);
  }, [playToneImmediate]);

  // A boss got away: a low thud.
  const playBossEscape = useCallback(() => {
    playToneImmediate(90, 0.35, 'sine', 0.22);
    playToneImmediate(60, 0.3, 'triangle', 0.14);
  }, [playToneImmediate]);

  // A boss or reaper orb tapped: a short pitch-drop pop.
  const playOrbPop = useCallback(() => {
    if (useSettingsStore.getState().muted) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const { type, startFreq, endFreq, gain, attack, duration } = ORB_POP_SPEC;
      const start = ctx.currentTime;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, start);
      if (typeof osc.frequency.exponentialRampToValueAtTime === 'function') {
        osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
      }
      if (typeof env.gain.linearRampToValueAtTime === 'function') {
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(gain, start + attack);
        env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      } else {
        env.gain.setValueAtTime(gain, start);
        env.gain.exponentialRampToValueAtTime(0.001, start + duration);
      }
      osc.connect(env);
      env.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    } catch (e) {
      // Audio may not be available
    }
  }, []);

  return {
    playOrbPop,
    playHitTier,
    playPowerUpUse,
    playBossEscape,
    playSuccess,
    playFail,
    playNewBest,
    playFeverHit,
    playFeverPerfect,
    playMultiplierChime,
    playFeverEnd,
    playLifeLost,
    playBossDefeat,
    playPowerUp,
    playShieldBreak,
    playOverdriveStart,
    playHeatShieldSave,
    playBeatPulse,
    playMilestoneChord,
  };
}
