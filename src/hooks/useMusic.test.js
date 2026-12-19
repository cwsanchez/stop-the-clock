import React from 'react';
import { render, act, fireEvent, screen } from '@testing-library/react';
import useMusic from './useMusic';
import { __resetAudioContextForTests } from './useSound';
import { createMusicEngine, SCHEDULER_INTERVAL_MS } from '../utils/musicEngine';
import { MUSIC_MASTER_GAIN, MUSIC_DUCK_GAIN, MUSIC_FADE_SEC } from '../utils/musicPattern';
import MusicToggle from '../components/MusicToggle/MusicToggle';
import useSettingsStore, { SETTINGS_KEY } from '../stores/useSettingsStore';
import useTimerStore from '../stores/useTimerStore';
import useGameStore from '../stores/useGameStore';
import useJourneyStore from '../stores/useJourneyStore';

function param() {
  return {
    value: 0,
    setValueAtTime: jest.fn(),
    linearRampToValueAtTime: jest.fn(),
    exponentialRampToValueAtTime: jest.fn(),
    cancelScheduledValues: jest.fn(),
  };
}

function node(extra = {}) {
  return { connect: jest.fn(), disconnect: jest.fn(), ...extra };
}

function createMockAudioContext({ state = 'running' } = {}) {
  const sources = [];
  const gains = [];
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    state,
    destination: { kind: 'destination' },
    resume: jest.fn(() => Promise.resolve()),
    createGain: jest.fn(() => {
      const g = node({ gain: param() });
      gains.push(g);
      return g;
    }),
    createOscillator: jest.fn(() => {
      const o = node({ type: 'sine', frequency: param(), start: jest.fn(), stop: jest.fn() });
      sources.push(o);
      return o;
    }),
    createBiquadFilter: jest.fn(() => node({ type: 'lowpass', frequency: param() })),
    createBuffer: jest.fn((ch, length) => ({ getChannelData: () => new Float32Array(length) })),
    createBufferSource: jest.fn(() => {
      const b = node({ buffer: null, start: jest.fn(), stop: jest.fn() });
      sources.push(b);
      return b;
    }),
  };
  return { ctx, sources, gains };
}

// The master gain is the first gain the engine makes.
const lastRamp = (g) => {
  const calls = g.gain.linearRampToValueAtTime.mock.calls;
  return calls[calls.length - 1][0];
};

describe('musicEngine', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('starts the scheduler, fades in, ducks and fades out cleanly', () => {
    const { ctx, sources, gains } = createMockAudioContext();
    const engine = createMusicEngine(() => ctx);

    engine.update({ playing: true, intensity: 1 });
    const master = gains[0];
    expect(master.connect).toHaveBeenCalledWith(ctx.destination);
    expect(lastRamp(master)).toBe(MUSIC_MASTER_GAIN);
    expect(sources.length).toBeGreaterThan(0); // first notes scheduled ahead
    expect(engine.isPlaying()).toBe(true);

    engine.update({ playing: true, ducked: true, intensity: 1 });
    expect(lastRamp(master)).toBe(MUSIC_DUCK_GAIN);

    engine.update({ playing: false });
    expect(lastRamp(master)).toBe(0);
    expect(engine.isPlaying()).toBe(false);
    const scheduled = sources.length;
    ctx.currentTime = 5;
    act(() => { jest.advanceTimersByTime(MUSIC_FADE_SEC * 1000 + 100); });
    expect(sources.length).toBe(scheduled); // interval cleared: no new notes
    expect(master.disconnect).toHaveBeenCalled();
    sources.forEach((s) => expect(s.stop).toHaveBeenCalled());
  });

  test('keeps scheduling ahead on the audio clock while playing', () => {
    const { ctx, sources } = createMockAudioContext();
    const engine = createMusicEngine(() => ctx);
    engine.update({ playing: true, intensity: 1 });
    const before = sources.length;
    ctx.currentTime = 0.5; // a beat later
    act(() => { jest.advanceTimersByTime(SCHEDULER_INTERVAL_MS); });
    expect(sources.length).toBeGreaterThan(before);
    engine.dispose();
  });

  test('a higher tier fades extra layers in', () => {
    const { ctx, sources, gains } = createMockAudioContext();
    const engine = createMusicEngine(() => ctx);
    engine.update({ playing: true, intensity: 1 });
    const layerRampsBefore = gains.slice(1, 6).map((g) => g.gain.linearRampToValueAtTime.mock.calls.length);
    engine.update({ playing: true, intensity: 3 });
    const layerRampsAfter = gains.slice(1, 6).map((g) => g.gain.linearRampToValueAtTime.mock.calls.length);
    expect(layerRampsAfter).not.toEqual(layerRampsBefore);
    ctx.currentTime = 0.9; // the next step is an off-beat 16th
    const before = sources.length;
    act(() => { jest.advanceTimersByTime(SCHEDULER_INTERVAL_MS); });
    // Noise layers (hat / energy) now play.
    expect(sources.slice(before).some((s) => 'buffer' in s)).toBe(true);
    engine.dispose();
  });

  test('restarting during a fade-out reuses the graph', () => {
    const { ctx } = createMockAudioContext();
    const getContext = jest.fn(() => ctx);
    const engine = createMusicEngine(getContext);
    engine.update({ playing: true });
    engine.update({ playing: false });
    engine.update({ playing: true });
    expect(getContext).toHaveBeenCalledTimes(1);
    expect(engine.isPlaying()).toBe(true);
    engine.dispose();
  });

  test('a suspended context is resumed without throwing', () => {
    const { ctx } = createMockAudioContext({ state: 'suspended' });
    ctx.resume = jest.fn(() => Promise.reject(new Error('no gesture')));
    const engine = createMusicEngine(() => ctx);
    expect(() => engine.update({ playing: true })).not.toThrow();
    expect(ctx.resume).toHaveBeenCalled();
    engine.dispose();
  });

  test('no AudioContext (or a broken one) never throws', () => {
    const engine = createMusicEngine(() => null);
    expect(() => {
      engine.update({ playing: true, intensity: 3 });
      engine.update({ playing: false });
      engine.dispose();
    }).not.toThrow();
    expect(engine.isPlaying()).toBe(false);

    const broken = createMusicEngine(() => ({ currentTime: 0, createGain: () => { throw new Error('nope'); } }));
    expect(() => broken.update({ playing: true })).not.toThrow();
  });
});

function MusicHarness() {
  useMusic();
  return null;
}

describe('useMusic', () => {
  const originalAudioContext = window.AudioContext;
  let mock;
  let AudioCtor;
  let visibility;

  const setVisibility = (state) => {
    visibility = state;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  };
  const master = () => mock.gains[0];

  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
    __resetAudioContextForTests();
    mock = createMockAudioContext();
    AudioCtor = jest.fn(() => mock.ctx);
    window.AudioContext = AudioCtor;
    visibility = 'visible';
    jest.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    useSettingsStore.setState({ musicMuted: false, muted: false });
    useGameStore.getState().setMode('classic');
    useTimerStore.setState({ phase: 'idle', running: false });
    useJourneyStore.setState({ journeyActive: false, journeyEnded: false, paused: false, perkDraft: null });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    window.AudioContext = originalAudioContext;
    __resetAudioContextForTests();
  });

  test('no AudioContext is made until a run starts', () => {
    render(<MusicHarness />);
    expect(AudioCtor).not.toHaveBeenCalled();
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
    expect(AudioCtor).toHaveBeenCalledTimes(1);
    expect(lastRamp(master())).toBe(MUSIC_MASTER_GAIN);
  });

  test('Classic: success ducks, a miss fades out', () => {
    render(<MusicHarness />);
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
    act(() => { useTimerStore.setState({ phase: 'stopped-success', running: false }); });
    expect(lastRamp(master())).toBe(MUSIC_DUCK_GAIN);
    act(() => { useTimerStore.setState({ phase: 'stopped-fail' }); });
    expect(lastRamp(master())).toBe(0);
  });

  test('Journey pause and perk draft duck; run end stops', () => {
    render(<MusicHarness />);
    act(() => {
      useGameStore.getState().setMode('journey');
      useJourneyStore.setState({ journeyActive: true });
    });
    expect(lastRamp(master())).toBe(MUSIC_MASTER_GAIN);
    act(() => { useJourneyStore.setState({ paused: true }); });
    expect(lastRamp(master())).toBe(MUSIC_DUCK_GAIN);
    act(() => { useJourneyStore.setState({ paused: false, perkDraft: ['a'] }); });
    expect(lastRamp(master())).toBe(MUSIC_DUCK_GAIN);
    act(() => { useJourneyStore.setState({ perkDraft: null }); });
    expect(lastRamp(master())).toBe(MUSIC_MASTER_GAIN);
    act(() => { useJourneyStore.setState({ journeyActive: false, journeyEnded: true }); });
    expect(lastRamp(master())).toBe(0);
  });

  test('a hidden tab silences at once; visible again resumes the run', () => {
    render(<MusicHarness />);
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
    setVisibility('hidden');
    expect(lastRamp(master())).toBe(0);
    const ramps = master().gain.linearRampToValueAtTime.mock.calls;
    expect(ramps[ramps.length - 1][1]).toBeLessThan(0.1); // fast fade
    setVisibility('visible');
    expect(lastRamp(master())).toBe(MUSIC_MASTER_GAIN);
  });

  test('the Music toggle stops and resumes music and persists', () => {
    render(<><MusicHarness /><MusicToggle /></>);
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
    fireEvent.click(screen.getByRole('button', { name: 'Turn music off' }));
    expect(lastRamp(master())).toBe(0);
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY))).toEqual({ musicMuted: true });
    // SFX mute is untouched.
    expect(useSettingsStore.getState().muted).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Turn music on' }));
    expect(lastRamp(master())).toBe(MUSIC_MASTER_GAIN);
  });

  test('SFX mute does not stop the music', () => {
    render(<MusicHarness />);
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
    const rampCount = master().gain.linearRampToValueAtTime.mock.calls.length;
    act(() => { useSettingsStore.getState().setMuted(true); });
    expect(master().gain.linearRampToValueAtTime.mock.calls.length).toBe(rampCount);
  });

  test('unmount stops the music and removes the listener', () => {
    const removeSpy = jest.spyOn(document, 'removeEventListener');
    const { unmount } = render(<MusicHarness />);
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
    unmount();
    expect(removeSpy).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    expect(master().disconnect).toHaveBeenCalled();
  });

  test('without Web Audio a run still starts without throwing', () => {
    delete window.AudioContext;
    render(<MusicHarness />);
    expect(() => {
      act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
      act(() => { useTimerStore.setState({ phase: 'stopped-fail' }); });
    }).not.toThrow();
  });
});
