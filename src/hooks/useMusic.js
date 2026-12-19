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
// The Music toggle (musicMuted) is separate from the SFX mute (muted).
export default function useMusic() {
  const musicMuted = useSettingsStore((s) => s.musicMuted);
  const phase = useTimerStore((s) => s.phase);
  const mode = useGameStore((s) => s.mode);
  const score = useGameStore((s) => s.score);
  const feverRunActive = useGameStore((s) => s.feverRunActive);
  const currentMultiplier = useGameStore((s) => s.currentMultiplier);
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

  const { playing, ducked, intensity } = getMusicState({
    musicMuted,
    hidden,
    mode,
    phase,
    score,
    feverRunActive,
    currentMultiplier,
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
    if (!playing && !engineRef.current) return; // never played: nothing to stop
    if (!engineRef.current) engineRef.current = createMusicEngine(getAudioContext);
    engineRef.current.update({ playing, ducked, intensity, fast: hidden });
  }, [playing, ducked, intensity, hidden]);
}
