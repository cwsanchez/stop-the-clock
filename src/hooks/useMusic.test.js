import React from 'react';
import { render, act, fireEvent, screen } from '@testing-library/react';
import useMusic from './useMusic';
import { __resetAudioContextForTests } from './useSound';
import { createMusicEngine, SCHEDULER_INTERVAL_MS } from '../utils/musicEngine';
import { MUSIC_MASTER_GAIN, MUSIC_DUCK_GAIN, MUSIC_FADE_SEC } from '../utils/musicPattern';
import {
  AMBIENT_MASTER_GAIN, AMBIENT_WAIT_GAIN, AMBIENT_FADE_SEC, AMBIENT_STEP_SEC, AMBIENT_LOOP_STEPS,
} from '../utils/musicAmbient';
import { CHAIN_LINGER_MS } from '../utils/musicState';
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

  const triangles = (sources) => sources.filter((src) => src.type === 'triangle');
  const startTime = (src) => src.start.mock.calls[0][0];

  test('picked back up during a fade-out, it carries on in the loop instead of restarting from the top', () => {
    const { ctx, sources } = createMockAudioContext();
    const engine = createMusicEngine(() => ctx);
    engine.update({ playing: true, intensity: 1 });
    expect(triangles(sources)).toHaveLength(3); // the bar-1 pad chord
    ctx.currentTime = 0.9;
    act(() => { jest.advanceTimersByTime(SCHEDULER_INTERVAL_MS); });
    engine.update({ playing: false });
    ctx.currentTime = 1.0;
    const before = sources.length;
    engine.update({ playing: true, intensity: 1 });
    // Restarting from step 0 would strike the pad chord again right now.
    expect(triangles(sources.slice(before))).toHaveLength(0);
    expect(sources.length).toBeGreaterThanOrEqual(before);
    engine.dispose();
  });

  test('ambient: a step missed by a busy main thread still plays a moment late; the groove skips it', () => {
    const ambient = createMockAudioContext();
    const a = createMusicEngine(() => ambient.ctx);
    a.update({ playing: true, intensity: 1, style: 'ambient' });
    const before = ambient.sources.length;
    ambient.ctx.currentTime = 1.6; // the 1.55 s pad entry was missed
    act(() => { jest.advanceTimersByTime(SCHEDULER_INTERVAL_MS); });
    const late = triangles(ambient.sources.slice(before));
    expect(late).toHaveLength(1);
    expect(startTime(late[0])).toBeGreaterThanOrEqual(1.6);
    a.dispose();

    const groove = createMockAudioContext();
    const g = createMusicEngine(() => groove.ctx);
    g.update({ playing: true, intensity: 1 });
    const gBefore = groove.sources.length;
    groove.ctx.currentTime = 2.2; // the bar-2 pad at 2.05 s was missed
    act(() => { jest.advanceTimersByTime(SCHEDULER_INTERVAL_MS); });
    expect(triangles(groove.sources.slice(gBefore))).toHaveLength(0);
    g.dispose();
  });

  test('ambient fades in and out slowly; a hidden tab still cuts it fast', () => {
    const { ctx, gains } = createMockAudioContext();
    const engine = createMusicEngine(() => ctx);
    engine.update({ playing: true, style: 'ambient' });
    const ramp = () => gains[0].gain.linearRampToValueAtTime.mock.calls.slice(-1)[0];
    expect(ramp()).toEqual([AMBIENT_MASTER_GAIN, AMBIENT_FADE_SEC]);
    engine.update({ playing: true, ducked: true, style: 'ambient' });
    expect(ramp()[0]).toBe(AMBIENT_WAIT_GAIN);
    engine.update({ playing: false });
    expect(ramp()).toEqual([0, AMBIENT_FADE_SEC]);
    engine.update({ playing: false, fast: true });
    expect(ramp()[0]).toBe(0);
    expect(ramp()[1]).toBeLessThan(0.1);
    act(() => { jest.advanceTimersByTime(200); });
    expect(gains[0].disconnect).toHaveBeenCalled();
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
    expect(lastRamp(master())).toBe(AMBIENT_MASTER_GAIN);
  });

  test('Classic: the ambient bed stays on (a little softer) after a success, a miss fades it out', () => {
    render(<MusicHarness />);
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
    act(() => { useTimerStore.setState({ phase: 'stopped-success', running: false }); });
    expect(lastRamp(master())).toBe(AMBIENT_WAIT_GAIN);
    act(() => { useTimerStore.setState({ phase: 'stopped-fail' }); });
    expect(lastRamp(master())).toBe(0);
  });

  // App's handleChain: resetTimer() (phase 'idle') and startTimer() 50 ms later.
  const chain = () => {
    act(() => { useTimerStore.setState({ phase: 'idle', running: false }); });
    act(() => { jest.advanceTimersByTime(50); });
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
  };
  const masterRampsTo = (value) => master().gain.linearRampToValueAtTime.mock.calls.filter(([v]) => v === value).length;

  test.each(['classic', 'weenie'])('%s: a Chain carries the bed straight through, never stopping or restarting it', (mode) => {
    act(() => { useGameStore.getState().setMode(mode); });
    render(<MusicHarness />);
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
    for (let i = 1; i <= 12; i += 1) {
      act(() => { useGameStore.setState({ score: i }); useTimerStore.setState({ phase: 'stopped-success', running: false }); });
      mock.ctx.currentTime += 1;
      act(() => { jest.advanceTimersByTime(1000); });
      chain();
      mock.ctx.currentTime += 1;
      act(() => { jest.advanceTimersByTime(1000); });
    }
    expect(masterRampsTo(0)).toBe(0); // never faded out
    expect(master().disconnect).not.toHaveBeenCalled();
    expect(AudioCtor).toHaveBeenCalledTimes(1);
    // One graph throughout: the master made once, connected once.
    expect(mock.gains.filter((g) => g.connect.mock.calls.some(([d]) => d === mock.ctx.destination))).toHaveLength(1);
    expect(lastRamp(master())).toBe(AMBIENT_MASTER_GAIN);
  });

  test('Weenie: waiting on Chain keeps the bed clearly audible and playing, well past 45 s', () => {
    act(() => { useGameStore.getState().setMode('weenie'); });
    render(<MusicHarness />);
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
    mock.ctx.currentTime = 8;
    act(() => { jest.advanceTimersByTime(8000); });
    act(() => { useGameStore.setState({ score: 3 }); useTimerStore.setState({ phase: 'stopped-success', running: false }); });
    const before = mock.sources.length;
    // 60 s on the Chain screen, the audio clock moving with the timers.
    for (let t = 0; t < 60; t += 0.5) {
      mock.ctx.currentTime += 0.5;
      act(() => { jest.advanceTimersByTime(500); });
    }
    const loops = (60 / AMBIENT_STEP_SEC) / AMBIENT_LOOP_STEPS;
    expect(loops).toBeGreaterThan(1.5);
    expect(mock.sources.length - before).toBeGreaterThan(20); // still scheduling
    expect(lastRamp(master())).toBe(AMBIENT_WAIT_GAIN);
    expect(AMBIENT_WAIT_GAIN).toBeGreaterThan(MUSIC_DUCK_GAIN);
    expect(masterRampsTo(0)).toBe(0);
  });

  test('Reset (idle that stays idle) fades the bed out once the Chain linger passes', () => {
    render(<MusicHarness />);
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
    act(() => { useTimerStore.setState({ phase: 'stopped-success', running: false }); });
    act(() => { useTimerStore.setState({ phase: 'idle' }); });
    expect(masterRampsTo(0)).toBe(0);
    act(() => { jest.advanceTimersByTime(CHAIN_LINGER_MS); });
    expect(lastRamp(master())).toBe(0);
    act(() => { jest.advanceTimersByTime(AMBIENT_FADE_SEC * 1000 + 100); });
    expect(master().disconnect).toHaveBeenCalled();
  });

  test('muting or hiding the tab during the Chain linger stops at once', () => {
    render(<MusicHarness />);
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
    act(() => { useTimerStore.setState({ phase: 'idle', running: false }); });
    act(() => { useSettingsStore.setState({ musicMuted: true }); });
    expect(lastRamp(master())).toBe(0);
  });

  test('a Weenie countdown stays silent; the bed fades in when the clock starts', () => {
    act(() => { useGameStore.getState().setMode('weenie'); });
    render(<MusicHarness />);
    // The countdown is App-local state; the clock phase stays 'idle'.
    act(() => { jest.advanceTimersByTime(3000); });
    expect(AudioCtor).not.toHaveBeenCalled();
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
    expect(lastRamp(master())).toBe(AMBIENT_MASTER_GAIN);
  });

  test('leaving Classic for Fever switches from the ambient bed to the groove', () => {
    render(<MusicHarness />);
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
    const ambientMaster = master();
    act(() => { useGameStore.getState().setMode('fever'); });
    expect(lastRamp(ambientMaster)).toBe(0); // leaving the mode fades it out
    act(() => { useGameStore.setState({ feverRunActive: true }); });
    const masters = mock.gains.filter((g) => g.connect.mock.calls.some(([d]) => d === mock.ctx.destination));
    expect(masters).toHaveLength(2);
    expect(lastRamp(masters[1])).toBe(MUSIC_MASTER_GAIN);
    act(() => { jest.advanceTimersByTime(AMBIENT_FADE_SEC * 1000 + 100); });
    expect(ambientMaster.disconnect).toHaveBeenCalled();
    expect(masters[1].disconnect).not.toHaveBeenCalled();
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
    expect(lastRamp(master())).toBe(AMBIENT_MASTER_GAIN);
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
    expect(lastRamp(master())).toBe(AMBIENT_MASTER_GAIN);
  });

  test('master mute stops music and master unmute restores previous music preference', () => {
    render(<><MusicHarness /><MusicToggle /></>);
    act(() => { useTimerStore.setState({ phase: 'running', running: true }); });
    expect(lastRamp(master())).toBe(AMBIENT_MASTER_GAIN);

    // Master mute silences music without overwriting musicMuted.
    act(() => { useSettingsStore.getState().setMuted(true); });
    expect(lastRamp(master())).toBe(0);
    expect(useSettingsStore.getState().musicMuted).toBe(false);
    expect(screen.getByTestId('music-muted-strike')).toBeInTheDocument();

    // Master unmute restores music because musicMuted was false.
    act(() => { useSettingsStore.getState().setMuted(false); });
    expect(lastRamp(master())).toBe(AMBIENT_MASTER_GAIN);
    expect(screen.queryByTestId('music-muted-strike')).not.toBeInTheDocument();

    // If user turns music off, then master-mutes and unmutes, music stays off.
    act(() => { useSettingsStore.getState().setMusicMuted(true); });
    expect(lastRamp(master())).toBe(0);
    act(() => { useSettingsStore.getState().setMuted(true); });
    act(() => { useSettingsStore.getState().setMuted(false); });
    expect(useSettingsStore.getState().musicMuted).toBe(true);
    expect(lastRamp(master())).toBe(0);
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
