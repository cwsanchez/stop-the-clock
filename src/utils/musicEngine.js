// Plays a background-music arrangement (musicArrangements.js: the 120 BPM
// 'groove' or the beatless 'ambient' pad) with Web Audio. A 25 ms interval
// schedules notes ~100 ms ahead on the AudioContext clock, so timing stays
// tight even when the main thread is busy. Every note has its own soft
// envelope, and the master gain fades on start / stop / duck, so nothing
// clicks.
import {
  MIN_TIER,
  MUSIC_FAST_FADE_SEC,
  clampTier,
} from './musicPattern';
import { getArrangement, DEFAULT_STYLE } from './musicArrangements';

export const SCHEDULER_INTERVAL_MS = 25;
export const LOOKAHEAD_SEC = 0.1;
// A note scheduled late (see lateGraceSec) starts this far ahead of now.
const LATE_START_SEC = 0.02;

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

function allLayers(arr) {
  return [...new Set(Object.values(arr.tierLayers).flat())];
}

// `getContext` returns the shared AudioContext (or null). It is only called
// when music is asked to play, which happens after a user gesture.
export function createMusicEngine(getContext) {
  // The graph playing (or fading out after a stop), and any graphs still
  // fading out after a switch to the other arrangement.
  let graph = null;
  const retiring = new Set();
  let tier = MIN_TIER;
  let playing = false;

  function build(arr) {
    const ctx = getContext();
    if (!ctx) return null;
    const now = ctx.currentTime;
    const g = {
      ctx,
      arr,
      master: null, // fades in / out, ducks
      bus: null, // low-pass for the tonal layers
      layerGains: {}, // layer name -> GainNode, faded on tier changes
      noiseBuffer: null,
      sources: new Set(),
      intervalId: null,
      teardownId: null,
      fresh: true, // the scheduler has not run yet
      nextStepTime: 0,
      step: 0,
      tier,
      prevTier: tier,
      tierFadeEnd: 0,
    };
    g.master = ctx.createGain();
    g.master.gain.setValueAtTime(0, now);
    g.master.connect(ctx.destination);

    if (typeof ctx.createBiquadFilter === 'function') {
      g.bus = ctx.createBiquadFilter();
      g.bus.type = 'lowpass';
      g.bus.frequency.setValueAtTime(arr.lowpassHz, now);
      g.bus.connect(g.master);
    } else {
      g.bus = g.master;
    }

    allLayers(arr).forEach((layer) => {
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(arr.tierLayers[tier].includes(layer) ? 1 : 0, now);
      // Hi-hats skip the low-pass so they stay crisp (they are very quiet).
      lg.connect(arr.unfiltered.includes(layer) ? g.master : g.bus);
      g.layerGains[layer] = lg;
    });

    g.noiseBuffer = createNoiseBuffer(ctx);
    return g;
  }

  function haltScheduler(g) {
    if (g.intervalId !== null) {
      clearInterval(g.intervalId);
      g.intervalId = null;
    }
  }

  function destroy(g) {
    haltScheduler(g);
    if (g.teardownId !== null) clearTimeout(g.teardownId);
    g.teardownId = null;
    g.sources.forEach((src) => safely(() => src.stop()));
    g.sources.clear();
    Object.values(g.layerGains).forEach((lg) => safely(() => lg.disconnect()));
    if (g.bus && g.bus !== g.master) safely(() => g.bus.disconnect());
    if (g.master) safely(() => g.master.disconnect());
    retiring.delete(g);
    if (graph === g) graph = null;
  }

  // Fades `g` out over `fadeSec` and frees it afterwards. A start() before
  // then picks it back up where it was.
  function fadeOut(g, fadeSec) {
    haltScheduler(g);
    if (g.teardownId !== null) clearTimeout(g.teardownId);
    rampTo(g.ctx, g.master.gain, 0, fadeSec);
    g.teardownId = setTimeout(() => destroy(g), fadeSec * 1000 + 50);
  }

  function playEvent(g, ev, time) {
    const { ctx } = g;
    let src;
    if (ev.kind === 'noise') {
      if (!g.noiseBuffer) return;
      src = ctx.createBufferSource();
      src.buffer = g.noiseBuffer;
    } else {
      src = ctx.createOscillator();
      src.type = ev.type;
      src.frequency.setValueAtTime(ev.frequency, time);
      if (ev.detune && src.detune) src.detune.setValueAtTime(ev.detune, time);
    }

    // Swell in over `attack`, hold for `hold` (pads), then fade out over
    // `duration`: exponentially (plucked notes) or linearly (crossfading pads).
    const env = ctx.createGain();
    const peakEnd = time + ev.attack + (ev.hold || 0);
    const end = peakEnd + ev.duration;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(ev.gain, time + ev.attack);
    if (ev.hold) env.gain.setValueAtTime(ev.gain, peakEnd);
    if (ev.release === 'linear') env.gain.linearRampToValueAtTime(0.0001, end);
    else env.gain.exponentialRampToValueAtTime(0.0001, end);

    if (ev.filter && typeof ctx.createBiquadFilter === 'function') {
      const filter = ctx.createBiquadFilter();
      filter.type = ev.filter.type;
      filter.frequency.setValueAtTime(ev.filter.frequency, time);
      src.connect(filter);
      filter.connect(env);
    } else {
      src.connect(env);
    }
    env.connect(g.layerGains[ev.layer]);

    g.sources.add(src);
    src.onended = () => {
      g.sources.delete(src);
      safely(() => env.disconnect());
    };
    src.start(time);
    src.stop(end + 0.02);
  }

  function scheduleStep(g, time) {
    // Layers leaving on a tier drop keep playing while they fade out.
    const t = time < g.tierFadeEnd ? Math.max(g.tier, g.prevTier) : g.tier;
    g.arr.getStepEvents(g.step, t).forEach((ev) => playEvent(g, ev, time));
  }

  function advance(g) {
    g.step = (g.step + 1) % g.arr.loopSteps;
    g.nextStepTime += g.arr.stepSec;
  }

  function tick(g) {
    safely(() => {
      const now = g.ctx.currentTime;
      // Steps missed while the main thread was busy: the groove skips them
      // (cramming notes in would break the beat); the ambient pad still
      // plays a recently missed one, a moment late, so no voice drops out.
      while (g.nextStepTime < now) {
        if (now - g.nextStepTime <= g.arr.lateGraceSec) scheduleStep(g, now + LATE_START_SEC);
        advance(g);
      }
      while (g.nextStepTime < now + LOOKAHEAD_SEC) {
        scheduleStep(g, g.nextStepTime);
        advance(g);
      }
    });
  }

  function setTier(g, next) {
    if (next === g.tier) return;
    g.prevTier = g.tier;
    g.tier = next;
    g.tierFadeEnd = g.ctx.currentTime + g.arr.fadeSec;
    Object.entries(g.layerGains).forEach(([layer, lg]) => {
      rampTo(g.ctx, lg.gain, g.arr.tierLayers[next].includes(layer) ? 1 : 0, g.arr.fadeSec);
    });
  }

  function start(style, ducked) {
    const arr = getArrangement(style);
    if (graph && graph.arr !== arr) {
      // Switching arrangement: the old one fades out on its own graph.
      retiring.add(graph);
      fadeOut(graph, Math.min(graph.arr.fadeSec, 0.3));
      graph = null;
    }
    if (!graph) graph = build(arr);
    if (!graph) return;
    const g = graph;
    if (g.teardownId !== null) {
      clearTimeout(g.teardownId);
      g.teardownId = null;
    }
    if (g.ctx.state === 'suspended' && typeof g.ctx.resume === 'function') {
      const p = g.ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
    setTier(g, tier);
    if (g.intervalId === null) {
      if (g.fresh) {
        g.fresh = false;
        g.nextStepTime = g.ctx.currentTime + 0.05;
        g.step = 0;
      }
      // Picked back up during a fade-out: carry on from the same place in
      // the loop instead of restarting it from the top.
      g.intervalId = setInterval(() => tick(g), SCHEDULER_INTERVAL_MS);
      tick(g);
    }
    rampTo(g.ctx, g.master.gain, ducked ? arr.duckGain : arr.gain, arr.fadeSec);
    playing = true;
  }

  function stop(fast) {
    playing = false;
    const g = graph;
    if (!g) return;
    // Already fading out: only a fast stop (tab hidden) cuts it shorter.
    if (g.teardownId !== null && !fast) return;
    fadeOut(g, fast ? MUSIC_FAST_FADE_SEC : g.arr.fadeSec);
  }

  return {
    // { playing, ducked, intensity, style } from getMusicState(); `fast`
    // makes a stop near-instant (tab hidden). Never throws.
    update({
      playing: shouldPlay = false, ducked = false, intensity = MIN_TIER, style = DEFAULT_STYLE, fast = false,
    } = {}) {
      safely(() => {
        if (!shouldPlay) {
          stop(fast);
          return;
        }
        tier = clampTier(intensity);
        start(style, ducked);
      });
    },

    // Stops at once and frees everything (unmount).
    dispose() {
      safely(() => {
        playing = false;
        [...retiring].forEach(destroy);
        if (graph) {
          safely(() => rampTo(graph.ctx, graph.master.gain, 0, MUSIC_FAST_FADE_SEC));
          destroy(graph);
        }
      });
    },

    isPlaying: () => playing,
  };
}
