import React from 'react';
import { render, act } from '@testing-library/react';
import useSound, { __resetAudioContextForTests } from './useSound';
import useBeatPulse from './useBeatPulse';
import useSettingsStore from '../stores/useSettingsStore';
import { timerClock } from '../stores/useTimerStore';
import { getPentatonicFrequency, ORB_POP_SPEC } from '../utils/harmonicAudio';

function createMockAudioContext({ withFilter = true, state = 'running' } = {}) {
  const oscillators = [];
  const gains = [];
  const filters = [];

  const ctx = {
    currentTime: 0,
    state,
    destination: { kind: 'destination' },
    resume: jest.fn(() => Promise.resolve()),
    createOscillator: jest.fn(() => {
      const osc = {
        type: 'sine',
        frequency: {
          setValueAtTime: jest.fn(),
          exponentialRampToValueAtTime: jest.fn(),
        },
        connect: jest.fn(),
        start: jest.fn(),
        stop: jest.fn(),
      };
      oscillators.push(osc);
      return osc;
    }),
    createGain: jest.fn(() => {
      const g = {
        gain: {
          setValueAtTime: jest.fn(),
          linearRampToValueAtTime: jest.fn(),
          exponentialRampToValueAtTime: jest.fn(),
        },
        connect: jest.fn(),
      };
      gains.push(g);
      return g;
    }),
  };

  if (withFilter) {
    ctx.createBiquadFilter = jest.fn(() => {
      const f = {
        type: 'lowpass',
        frequency: {
          setValueAtTime: jest.fn(),
          exponentialRampToValueAtTime: jest.fn(),
        },
        connect: jest.fn(),
      };
      filters.push(f);
      return f;
    });
  }

  return { ctx, oscillators, gains, filters };
}

function SoundHarness({ onReady }) {
  const api = useSound();
  onReady(api);
  return null;
}

function BeatPulseHarness(props) {
  useBeatPulse(props);
  return null;
}

describe('useSound Web Audio escalation & safety', () => {
  const originalAudioContext = window.AudioContext;
  const originalWebkitAudioContext = window.webkitAudioContext;

  beforeEach(() => {
    __resetAudioContextForTests();
    useSettingsStore.setState({ muted: false });
  });

  afterEach(() => {
    __resetAudioContextForTests();
    window.AudioContext = originalAudioContext;
    window.webkitAudioContext = originalWebkitAudioContext;
    useSettingsStore.setState({ muted: false });
    jest.restoreAllMocks();
  });

  test('playSuccess climbs pentatonic pitch, supports 0-arg calls, and adds chord swell at milestones', () => {
    const mock = createMockAudioContext();
    window.AudioContext = jest.fn(() => mock.ctx);

    let sound;
    render(<SoundHarness onReady={(api) => { sound = api; }} />);

    // 0-arg call still works cleanly (defaults to streak 1 = root)
    sound.playSuccess();
    expect(mock.oscillators).toHaveLength(2);
    expect(mock.oscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(
      getPentatonicFrequency(1),
      expect.any(Number),
    );

    // Streak 4 climbs pitch cleanly (3 voices: fundamental + 5th + shimmer)
    mock.oscillators.length = 0;
    sound.playSuccess(4);
    expect(mock.oscillators).toHaveLength(3);
    expect(mock.oscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(
      getPentatonicFrequency(4),
      expect.any(Number),
    );

    // Milestone streak 5 layers warm 4-note chord swell on top of chime (3 + 4 = 7)
    mock.oscillators.length = 0;
    sound.playSuccess(5);
    expect(mock.oscillators).toHaveLength(7);

    // Major milestone streak 10 layers 5-note chord swell (3 + 5 = 8)
    mock.oscillators.length = 0;
    sound.playSuccess(10);
    expect(mock.oscillators).toHaveLength(8);
  });

  test('playFeverPerfect and playNewBest bloom into warm harmonic chord swells', () => {
    const mock = createMockAudioContext();
    window.AudioContext = jest.fn(() => mock.ctx);

    let sound;
    render(<SoundHarness onReady={(api) => { sound = api; }} />);

    // Single perfect -> chime stack only (3 voices)
    sound.playFeverPerfect(1);
    expect(mock.oscillators).toHaveLength(3);

    // PERFECT chain (>= 2) -> chime stack + chord swell (3 + 3 = 6)
    mock.oscillators.length = 0;
    sound.playFeverPerfect(2);
    expect(mock.oscillators).toHaveLength(6);

    // NEW BEST -> 5-note layered chord bloom
    mock.oscillators.length = 0;
    sound.playNewBest();
    expect(mock.oscillators).toHaveLength(5);
  });

  test('playFail plays a smooth low-pass descending power-down and degrades gracefully without createBiquadFilter', () => {
    const mock = createMockAudioContext({ withFilter: true });
    window.AudioContext = jest.fn(() => mock.ctx);

    let sound;
    const { unmount } = render(<SoundHarness onReady={(api) => { sound = api; }} />);
    sound.playFail();

    expect(mock.oscillators).toHaveLength(1);
    expect(mock.filters).toHaveLength(1);
    expect(mock.filters[0].type).toBe('lowpass');
    expect(mock.filters[0].frequency.exponentialRampToValueAtTime).toHaveBeenCalled();
    expect(mock.oscillators[0].frequency.exponentialRampToValueAtTime).toHaveBeenCalled();
    expect(mock.oscillators[0].connect).toHaveBeenCalledWith(mock.filters[0]);
    unmount();

    // Without createBiquadFilter, still connects oscillator -> gain without throwing
    __resetAudioContextForTests();
    const minimal = createMockAudioContext({ withFilter: false });
    window.AudioContext = jest.fn(() => minimal.ctx);
    render(<SoundHarness onReady={(api) => { sound = api; }} />);
    expect(() => sound.playFail()).not.toThrow();
    expect(minimal.oscillators).toHaveLength(1);
    expect(minimal.oscillators[0].connect).toHaveBeenCalledWith(minimal.gains[0]);
  });

  test('playOrbPop is one short, quick pitch-drop pop', () => {
    const mock = createMockAudioContext();
    window.AudioContext = jest.fn(() => mock.ctx);

    let sound;
    render(<SoundHarness onReady={(api) => { sound = api; }} />);
    sound.playOrbPop();

    expect(mock.oscillators).toHaveLength(1);
    const [osc] = mock.oscillators;
    expect(osc.frequency.setValueAtTime).toHaveBeenCalledWith(ORB_POP_SPEC.startFreq, 0);
    expect(osc.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(ORB_POP_SPEC.endFreq, ORB_POP_SPEC.duration);
    expect(ORB_POP_SPEC.endFreq).toBeLessThan(ORB_POP_SPEC.startFreq);
    expect(ORB_POP_SPEC.duration).toBeLessThanOrEqual(0.12);
    expect(osc.stop).toHaveBeenCalledWith(ORB_POP_SPEC.duration + 0.02);
  });

  test('playBeatPulse gates below tier 2 / streak 2 and escalates layers at tiers 2, 3, and 4', () => {
    const mock = createMockAudioContext();
    window.AudioContext = jest.fn(() => mock.ctx);

    let sound;
    render(<SoundHarness onReady={(api) => { sound = api; }} />);

    sound.playBeatPulse(0, 0);
    sound.playBeatPulse(1, 1);
    expect(mock.oscillators).toHaveLength(0);

    sound.playBeatPulse(2, 3);
    expect(mock.oscillators).toHaveLength(1); // soft sub-pulse only

    mock.oscillators.length = 0;
    sound.playBeatPulse(3, 6);
    expect(mock.oscillators).toHaveLength(2); // sub-pulse + tonic harmonic tick

    mock.oscillators.length = 0;
    sound.playBeatPulse(4, 10);
    expect(mock.oscillators).toHaveLength(3); // sub-pulse + tonic & fifth ticks
  });

  test('respects mute toggle across every sound and handles missing or suspended AudioContext safely', () => {
    const mock = createMockAudioContext({ state: 'suspended' });
    window.AudioContext = jest.fn(() => mock.ctx);

    let sound;
    const { unmount } = render(<SoundHarness onReady={(api) => { sound = api; }} />);

    // Muted: nothing plays and AudioContext is never even touched
    useSettingsStore.setState({ muted: true });
    sound.playSuccess(5);
    sound.playFail();
    sound.playNewBest();
    sound.playFeverPerfect(3);
    sound.playBeatPulse(4, 12);
    sound.playHitTier('perfect', 4);
    sound.playOrbPop();
    expect(window.AudioContext).not.toHaveBeenCalled();

    // Unmuted with suspended AudioContext: resumes safely
    useSettingsStore.setState({ muted: false });
    sound.playSuccess(2);
    expect(mock.ctx.resume).toHaveBeenCalled();
    unmount();

    // No AudioContext / webkitAudioContext at all: completely fail-safe
    __resetAudioContextForTests();
    delete window.AudioContext;
    delete window.webkitAudioContext;
    render(<SoundHarness onReady={(api) => { sound = api; }} />);
    expect(() => {
      sound.playSuccess(5);
      sound.playFail();
      sound.playNewBest();
      sound.playBeatPulse(4, 10);
      sound.playHitTier('perfect', 3);
    }).not.toThrow();
  });
});

describe('useBeatPulse hook', () => {
  afterEach(() => {
    timerClock.startTime = null;
    timerClock.baseElapsed = 0;
    useSettingsStore.setState({ muted: false });
    jest.restoreAllMocks();
  });

  test('fires on :00 boundary while running with streak >= 2 and stops immediately when stopped, paused, or muted', () => {
    let now = 1000;
    jest.spyOn(performance, 'now').mockImplementation(() => now);
    timerClock.startTime = 1000;
    timerClock.baseElapsed = 800; // phase = 0.8

    let rafCb = null;
    const rafSpy = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCb = cb;
      return 11;
    });
    const cancelSpy = jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    const playBeatPulse = jest.fn();

    const { rerender, unmount } = render(
      <BeatPulseHarness running streak={3} flowTier={2} playBeatPulse={playBeatPulse} />,
    );
    expect(rafSpy).toHaveBeenCalled();

    // Crossing :00 (elapsed 800 -> 1050, phase 0.8 -> 0.05) triggers beat pulse
    now = 1250;
    act(() => { rafCb(16); });
    expect(playBeatPulse).toHaveBeenCalledTimes(1);
    expect(playBeatPulse).toHaveBeenCalledWith(2, 3);

    // While muted, crossing :00 does not play
    useSettingsStore.setState({ muted: true });
    now = 2050; // elapsed 1850 (phase 0.85)
    act(() => { rafCb(32); });
    now = 2250; // elapsed 2050 (phase 0.05)
    act(() => { rafCb(48); });
    expect(playBeatPulse).toHaveBeenCalledTimes(1);

    // Pausing immediately cancels RAF
    useSettingsStore.setState({ muted: false });
    cancelSpy.mockClear();
    rerender(<BeatPulseHarness running paused streak={3} flowTier={2} playBeatPulse={playBeatPulse} />);
    expect(cancelSpy).toHaveBeenCalledWith(11);

    // Stopping (running = false) cancels RAF cleanly
    rerender(<BeatPulseHarness running={false} streak={3} flowTier={2} playBeatPulse={playBeatPulse} />);
    unmount();
  });
});
