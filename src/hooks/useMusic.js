import { useEffect, useRef, useState } from 'react';
import useTimerStore from '../stores/useTimerStore';
import useGameStore from '../stores/useGameStore';
import useJourneyStore from '../stores/useJourneyStore';
import useSettingsStore from '../stores/useSettingsStore';
import { getAudioContext } from './useSound';
import { createMusicEngine } from '../utils/musicEngine';
import { getMusicState } from '../utils/musicState';

function isHidden() {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

// Background music for the whole app (mount once, in App). Silent until a
// run starts, so the AudioContext is only touched after a user gesture.
// Fever / Journey get the 120 BPM groove; Classic / Weenie a beatless
// ambient pad that carries on across stops and chains (see musicState.js).
// The master mute (muted) silences both SFX and music; the separate Music
// toggle (musicMuted) mutes music only while preserving preference across
// master mute/unmute.
export default function useMusic() {
  const muted = useSettingsStore((s) => s.muted);
  const musicMuted = useSettingsStore((s) => s.musicMuted);
  const phase = useTimerStore((s) => s.phase);
  const mode = useGameStore((s) => s.mode);
  const score = useGameStore((s) => s.score);
  const feverRunActive = useGameStore((s) => s.feverRunActive);
  const currentMultiplier = useGameStore((s) => s.currentMultiplier);
  const feverOverdriveActive = useGameStore((s) => s.feverOverdriveActive);
  const journeyActive = useJourneyStore((s) => s.journeyActive);
  const journeyEnded = useJourneyStore((s) => s.journeyEnded);
  const paused = useJourneyStore((s) => s.paused);
  const perkDraft = useJourneyStore((s) => s.perkDraft);
  const specialBossOffer = useJourneyStore((s) => s.specialBossOffer);
  const currentBoss = useJourneyStore((s) => s.currentBoss);
  const currentSpecialBoss = useJourneyStore((s) => s.currentSpecialBoss);
  const tempoLevel = useJourneyStore((s) => s.tempoLevel);
  const perfectStreak = useJourneyStore((s) => s.perfectStreak);
  const [hidden, setHidden] = useState(isHidden);
  const engineRef = useRef(null);

  useEffect(() => {
    const onVisibility = () => setHidden(isHidden());
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (engineRef.current) engineRef.current.dispose();
      engineRef.current = null;
    };
  }, []);

  const {
    playing, ducked, intensity, style, lingerMs,
  } = getMusicState({
    muted,
    musicMuted,
    hidden,
    mode,
    phase,
    score,
    feverRunActive,
    currentMultiplier,
    feverOverdriveActive,
    journey: {
      journeyActive,
      journeyEnded,
      paused,
      perkDraft,
      specialBossOffer,
      currentBoss,
      currentSpecialBoss,
      tempoLevel,
      perfectStreak,
    },
  });

  useEffect(() => {
    if (!playing && !engineRef.current) return undefined; // never played: nothing to stop
    if (!engineRef.current) engineRef.current = createMusicEngine(getAudioContext);
    const engine = engineRef.current;
    const apply = () => engine.update({
      playing, ducked, intensity, style, fast: hidden,
    });
    // A stop that may be a Chain's brief idle gap waits `lingerMs`: if the
    // clock runs again first, this effect re-runs, the timer is cleared and
    // the music carries on untouched.
    if (!playing && lingerMs > 0 && engine.isPlaying()) {
      const id = setTimeout(apply, lingerMs);
      return () => clearTimeout(id);
    }
    apply();
    return undefined;
  }, [playing, ducked, intensity, style, lingerMs, hidden]);
}
