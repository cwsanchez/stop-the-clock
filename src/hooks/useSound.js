import { useCallback, useRef } from 'react';
import useSettingsStore from '../stores/useSettingsStore';

let audioCtx = null;

// Journey: each perfect in a row plays a semitone higher, up to this many.
export const HIT_PITCH_STREAK_CAP = 8;

function getAudioContext() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioCtx;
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
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();

      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, ctx.currentTime);
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

      oscillator.connect(gain);
      gain.connect(ctx.destination);

      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + duration);
    } catch (e) {
      // Audio may not be available
    }
  }, []);

  const playToneImmediate = useCallback((frequency, duration, type = 'sine', volume = 0.15) => {
    if (useSettingsStore.getState().muted) return;
    try {
      const ctx = getAudioContext();
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();

      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, ctx.currentTime);
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

      oscillator.connect(gain);
      gain.connect(ctx.destination);

      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + duration);
    } catch (e) {
      // Audio may not be available
    }
  }, []);

  const playSuccess = useCallback(() => {
    playTone(880, 0.15, 'sine', 0.12);
    setTimeout(() => playTone(1100, 0.2, 'sine', 0.1), 100);
  }, [playTone]);

  const playFail = useCallback(() => {
    playTone(220, 0.3, 'sawtooth', 0.08);
  }, [playTone]);

  const playNewBest = useCallback(() => {
    playTone(660, 0.1, 'sine', 0.12);
    setTimeout(() => playTone(880, 0.1, 'sine', 0.12), 100);
    setTimeout(() => playTone(1100, 0.15, 'sine', 0.12), 200);
    setTimeout(() => playTone(1320, 0.3, 'sine', 0.15), 300);
  }, [playTone]);

  const playFeverHit = useCallback(() => {
    playToneImmediate(660, 0.1, 'sine', 0.1);
    setTimeout(() => playToneImmediate(880, 0.12, 'sine', 0.08), 60);
  }, [playToneImmediate]);

  const playFeverPerfect = useCallback(() => {
    playToneImmediate(880, 0.08, 'sine', 0.15);
    setTimeout(() => playToneImmediate(1320, 0.12, 'sine', 0.12), 50);
    setTimeout(() => playToneImmediate(1760, 0.15, 'sine', 0.1), 100);
  }, [playToneImmediate]);

  const playMultiplierChime = useCallback((multiplier) => {
    const baseFreq = 440 + (multiplier - 1) * 220;
    playToneImmediate(baseFreq, 0.1, 'sine', 0.15);
    setTimeout(() => playToneImmediate(baseFreq * 1.25, 0.1, 'sine', 0.15), 80);
    setTimeout(() => playToneImmediate(baseFreq * 1.5, 0.15, 'sine', 0.18), 160);
    if (multiplier >= 3) {
      setTimeout(() => playToneImmediate(baseFreq * 2, 0.2, 'sine', 0.2), 240);
    }
    if (multiplier >= 4) {
      setTimeout(() => playToneImmediate(baseFreq * 2.5, 0.25, 'triangle', 0.15), 320);
    }
  }, [playToneImmediate]);

  const playFeverEnd = useCallback(() => {
    playToneImmediate(440, 0.2, 'sawtooth', 0.1);
    setTimeout(() => playToneImmediate(330, 0.2, 'sawtooth', 0.08), 150);
    setTimeout(() => playToneImmediate(220, 0.4, 'sawtooth', 0.06), 300);
  }, [playToneImmediate]);

  const playLifeLost = useCallback(() => {
    playToneImmediate(440, 0.15, 'sine', 0.12);
    setTimeout(() => playToneImmediate(330, 0.15, 'sine', 0.1), 100);
    setTimeout(() => playToneImmediate(220, 0.3, 'sawtooth', 0.08), 200);
  }, [playToneImmediate]);

  const playBossDefeat = useCallback(() => {
    playToneImmediate(440, 0.1, 'sine', 0.15);
    setTimeout(() => playToneImmediate(660, 0.1, 'sine', 0.15), 80);
    setTimeout(() => playToneImmediate(880, 0.1, 'sine', 0.15), 160);
    setTimeout(() => playToneImmediate(1100, 0.15, 'sine', 0.18), 240);
    setTimeout(() => playToneImmediate(1320, 0.2, 'triangle', 0.15), 320);
  }, [playToneImmediate]);

  const playPowerUp = useCallback(() => {
    playToneImmediate(660, 0.08, 'sine', 0.12);
    setTimeout(() => playToneImmediate(990, 0.08, 'sine', 0.12), 50);
    setTimeout(() => playToneImmediate(1320, 0.12, 'sine', 0.1), 100);
  }, [playToneImmediate]);

  const playShieldBreak = useCallback(() => {
    playToneImmediate(800, 0.1, 'square', 0.1);
    setTimeout(() => playToneImmediate(400, 0.2, 'sawtooth', 0.08), 50);
    setTimeout(() => playToneImmediate(200, 0.3, 'sawtooth', 0.06), 100);
  }, [playToneImmediate]);

  // Journey hit, one tone per tier. PERFECT climbs with the perfect streak.
  const playHitTier = useCallback((tier, perfectStreak = 0) => {
    if (tier === 'perfect') {
      const f = 880 * 2 ** (Math.min(perfectStreak, HIT_PITCH_STREAK_CAP) / 12);
      playToneImmediate(f, 0.08, 'sine', 0.15);
      setTimeout(() => playToneImmediate(f * 1.5, 0.14, 'sine', 0.12), 50);
    } else if (tier === 'great') {
      playToneImmediate(660, 0.1, 'sine', 0.11);
      setTimeout(() => playToneImmediate(880, 0.1, 'sine', 0.08), 50);
    } else {
      playToneImmediate(523, 0.12, 'triangle', 0.1);
    }
  }, [playToneImmediate]);

  // A power-up put to use: a quick upward sweep, unlike the storing chime.
  const playPowerUpUse = useCallback(() => {
    playToneImmediate(392, 0.06, 'square', 0.06);
    setTimeout(() => playToneImmediate(784, 0.1, 'square', 0.06), 40);
    setTimeout(() => playToneImmediate(1568, 0.16, 'sine', 0.1), 80);
  }, [playToneImmediate]);

  // A boss got away: a low thud.
  const playBossEscape = useCallback(() => {
    playToneImmediate(90, 0.35, 'sine', 0.25);
    playToneImmediate(60, 0.3, 'triangle', 0.15);
  }, [playToneImmediate]);

  return {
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
  };
}
