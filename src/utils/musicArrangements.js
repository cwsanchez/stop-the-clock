// The two background-music arrangements the engine can play, as plain
// data: 'groove' (the adaptive 120 BPM loop, Fever and Journey) and
// 'ambient' (a slow, beatless pad, Classic and Weenie Hut Jr). Pure.
import {
  STEP_SEC,
  LOOP_STEPS,
  TIER_LAYERS,
  MUSIC_MASTER_GAIN,
  MUSIC_DUCK_GAIN,
  MUSIC_FADE_SEC,
  MUSIC_LOWPASS_HZ,
  getStepEvents,
} from './musicPattern';
import {
  AMBIENT_STEP_SEC,
  AMBIENT_LOOP_STEPS,
  AMBIENT_TIER_LAYERS,
  AMBIENT_MASTER_GAIN,
  AMBIENT_WAIT_GAIN,
  AMBIENT_FADE_SEC,
  AMBIENT_LOWPASS_HZ,
  AMBIENT_LATE_GRACE_SEC,
  getAmbientStepEvents,
} from './musicAmbient';

export const MUSIC_STYLES = ['groove', 'ambient'];
export const DEFAULT_STYLE = 'groove';

// stepSec / loopSteps: the scheduling grid. tierLayers: layers per tier.
// gain / duckGain: master level playing / ducked. fadeSec: fades and tier
// crossfades. unfiltered: layers that skip the low-pass. lateGraceSec: how
// late a missed step may still play (0 = skip it and stay on the beat).
export const ARRANGEMENTS = Object.freeze({
  groove: Object.freeze({
    style: 'groove',
    stepSec: STEP_SEC,
    loopSteps: LOOP_STEPS,
    tierLayers: TIER_LAYERS,
    gain: MUSIC_MASTER_GAIN,
    duckGain: MUSIC_DUCK_GAIN,
    fadeSec: MUSIC_FADE_SEC,
    lowpassHz: MUSIC_LOWPASS_HZ,
    unfiltered: ['hat', 'energy'],
    lateGraceSec: 0,
    getStepEvents,
  }),
  ambient: Object.freeze({
    style: 'ambient',
    stepSec: AMBIENT_STEP_SEC,
    loopSteps: AMBIENT_LOOP_STEPS,
    tierLayers: AMBIENT_TIER_LAYERS,
    gain: AMBIENT_MASTER_GAIN,
    duckGain: AMBIENT_WAIT_GAIN,
    fadeSec: AMBIENT_FADE_SEC,
    lowpassHz: AMBIENT_LOWPASS_HZ,
    unfiltered: [],
    lateGraceSec: AMBIENT_LATE_GRACE_SEC,
    getStepEvents: getAmbientStepEvents,
  }),
});

export function getArrangement(style) {
  return ARRANGEMENTS[style] || ARRANGEMENTS[DEFAULT_STYLE];
}
