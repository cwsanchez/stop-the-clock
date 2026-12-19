// Plays the musicPattern.js loop with Web Audio. A 25 ms interval schedules
// notes ~100 ms ahead on the AudioContext clock, so timing stays tight even
// when the main thread is busy. Every note has its own soft envelope, and
// the master gain fades on start / stop / duck, so nothing clicks.
import {
  STEP_SEC,
  LOOP_STEPS,
  TIER_LAYERS,
  MIN_TIER,
  MUSIC_MASTER_GAIN,
  MUSIC_DUCK_GAIN,
  MUSIC_FADE_SEC,
  MUSIC_FAST_FADE_SEC,
  MUSIC_LOWPASS_HZ,
  clampTier,
  getStepEvents,
} from './musicPattern';

export const SCHEDULER_INTERVAL_MS = 25;
export const LOOKAHEAD_SEC = 0.1;

function safely(fn) {
  try {
    fn();
  } catch (e) {
    // Audio may not be available; the game carries on without music.
  }
}

// Fades an AudioParam from where it is now to `value` over `sec`.
function rampTo(ctx, param, value, sec) {
  const now = ctx.currentTime;
  if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(now);
  param.setValueAtTime(typeof param.value === 'number' ? param.value : 0, now);
  if (typeof param.linearRampToValueAtTime === 'function') {
    param.linearRampToValueAtTime(value, now + sec);
  } else {
    param.setValueAtTime(value, now);
  }
}

function createNoiseBuffer(ctx) {
  if (typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') return null;
  const length = Math.floor((ctx.sampleRate || 44100) * 0.25);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate || 44100);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

// `getContext` returns the shared AudioContext (or null). It is only called
// when music is asked to play, which happens after a user gesture.
export function createMusicEngine(getContext) {
  let ctx = null;
  let master = null; // fades in / out, ducks
  let bus = null; // low-pass for the tonal layers
  let layerGains = {}; // layer name -> GainNode, faded on tier changes
  let noiseBuffer = null;
  let intervalId = null;
  let teardownId = null;
  let nextStepTime = 0;
  let step = 0;
  let tier = MIN_TIER;
  let prevTier = MIN_TIER;
  let tierFadeEnd = 0;
  let playing = false;
  const sources = new Set();

  function build() {
    ctx = getContext();
    if (!ctx) return false;
    const now = ctx.currentTime;
    master = ctx.createGain();
    master.gain.setValueAtTime(0, now);
    master.connect(ctx.destination);

    if (typeof ctx.createBiquadFilter === 'function') {
      bus = ctx.createBiquadFilter();
      bus.type = 'lowpass';
      bus.frequency.setValueAtTime(MUSIC_LOWPASS_HZ, now);
      bus.connect(master);
    } else {
      bus = master;
    }

    layerGains = {};
    TIER_LAYERS[3].forEach((layer) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(TIER_LAYERS[tier].includes(layer) ? 1 : 0, now);
      // Hi-hats skip the low-pass so they stay crisp (they are very quiet).
      g.connect(layer === 'hat' || layer === 'energy' ? master : bus);
      layerGains[layer] = g;
    });

    noiseBuffer = createNoiseBuffer(ctx);
    return true;
  }

  function teardown() {
    teardownId = null;
    sources.forEach((src) => safely(() => src.stop()));
    sources.clear();
    Object.values(layerGains).forEach((g) => safely(() => g.disconnect()));
    if (bus && bus !== master) safely(() => bus.disconnect());
    if (master) safely(() => master.disconnect());
    ctx = null;
    master = null;
    bus = null;
    layerGains = {};
    noiseBuffer = null;
  }

  function playEvent(ev, time) {
    let src;
    if (ev.kind === 'noise') {
      if (!noiseBuffer) return;
      src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
    } else {
      src = ctx.createOscillator();
      src.type = ev.type;
      src.frequency.setValueAtTime(ev.frequency, time);
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(ev.gain, time + ev.attack);
    env.gain.exponentialRampToValueAtTime(0.0001, time + ev.attack + ev.duration);

    if (ev.filter && typeof ctx.createBiquadFilter === 'function') {
      const filter = ctx.createBiquadFilter();
      filter.type = ev.filter.type;
      filter.frequency.setValueAtTime(ev.filter.frequency, time);
      src.connect(filter);
      filter.connect(env);
    } else {
      src.connect(env);
    }
    env.connect(layerGains[ev.layer]);

    sources.add(src);
    src.onended = () => {
      sources.delete(src);
      safely(() => env.disconnect());
    };
    src.start(time);
    src.stop(time + ev.attack + ev.duration + 0.02);
  }

  function tick() {
    safely(() => {
      if (!ctx) return;
      // Skip (don't cram in) steps missed while timers were throttled,
      // staying on the beat grid.
      while (nextStepTime < ctx.currentTime) {
        step = (step + 1) % LOOP_STEPS;
        nextStepTime += STEP_SEC;
      }
      while (nextStepTime < ctx.currentTime + LOOKAHEAD_SEC) {
        // Layers leaving on a tier drop keep playing while they fade out.
        const t = nextStepTime < tierFadeEnd ? Math.max(tier, prevTier) : tier;
        getStepEvents(step, t).forEach((ev) => playEvent(ev, nextStepTime));
        step = (step + 1) % LOOP_STEPS;
        nextStepTime += STEP_SEC;
      }
    });
  }

  function setTier(next) {
    if (next === tier) return;
    prevTier = tier;
    tier = next;
    if (!ctx) return;
    tierFadeEnd = ctx.currentTime + MUSIC_FADE_SEC;
    Object.entries(layerGains).forEach(([layer, g]) => {
      rampTo(ctx, g.gain, TIER_LAYERS[tier].includes(layer) ? 1 : 0, MUSIC_FADE_SEC);
    });
  }

  function start(level) {
    if (teardownId !== null) {
      clearTimeout(teardownId);
      teardownId = null;
    }
    if (!ctx && !build()) return;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
    if (intervalId === null) {
      nextStepTime = ctx.currentTime + 0.05;
      step = 0;
      intervalId = setInterval(tick, SCHEDULER_INTERVAL_MS);
      tick();
    }
    rampTo(ctx, master.gain, level, MUSIC_FADE_SEC);
    playing = true;
  }

  function stop(fadeSec) {
    playing = false;
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
    if (!ctx || teardownId !== null) return;
    rampTo(ctx, master.gain, 0, fadeSec);
    teardownId = setTimeout(teardown, fadeSec * 1000 + 50);
  }

  return {
    // { playing, ducked, intensity } from getMusicState(); `fast` makes a
    // stop near-instant (tab hidden). Never throws.
    update({ playing: shouldPlay = false, ducked = false, intensity = MIN_TIER, fast = false } = {}) {
      safely(() => {
        if (!shouldPlay) {
          stop(fast ? MUSIC_FAST_FADE_SEC : MUSIC_FADE_SEC);
          return;
        }
        setTier(clampTier(intensity));
        start(ducked ? MUSIC_DUCK_GAIN : MUSIC_MASTER_GAIN);
      });
    },

    // Stops at once and frees everything (unmount).
    dispose() {
      safely(() => {
        stop(MUSIC_FAST_FADE_SEC);
        if (teardownId !== null) {
          clearTimeout(teardownId);
          teardown();
        }
      });
    },

    isPlaying: () => playing,
  };
}
