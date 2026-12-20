// Milestone 6 Journey UI: the Veiled Clock's veil on the Journey clock,
// the boss card's twist line, Wave N on the objective bars, and the
// Pendulum / Veiled Clock arena motifs.
import { render, screen, act } from '@testing-library/react';
import { JourneyTimer, ObjectiveProgress } from './JourneyHud';
import { BossEncounter } from './BossVisuals';
import { drawBossArena, pendulumPose, getBossArena, ARENA_MAX_ALPHA, ARENA_CENTER_CLEAR } from './bossArenas';
import useTimerStore from '../../stores/useTimerStore';
import { MINI_BOSSES, getBossObjectiveDesc } from '../../stores/useJourneyStore';
import { BLIND_FINISH_LEAD_CS } from '../../game/classicMutators';

const boss = (id) => {
  const b = MINI_BOSSES.find((m) => m.id === id);
  return { ...b, requirement: b.baseRequirement, objectiveDesc: getBossObjectiveDesc(b, b.baseRequirement) };
};

function setClock(elapsedMs, running = true) {
  act(() => useTimerStore.setState({ elapsedMs, running }));
}

afterEach(() => {
  act(() => useTimerStore.setState({ elapsedMs: 0, running: false }));
});

describe('Veiled Clock veil on the Journey clock', () => {
  const cs = () => screen.getByTestId('journey-clock-cs');

  test(`hides the centiseconds for the ${BLIND_FINISH_LEAD_CS} cs before :00 and snaps back`, () => {
    render(<JourneyTimer multiplier={1} active veiled />);
    setClock(12_640); // :64 — still visible
    expect(cs()).toHaveAttribute('data-veil-hidden', 'false');
    setClock(12_650); // :65 — veiled
    expect(cs()).toHaveAttribute('data-veil-hidden', 'true');
    expect(cs()).toHaveStyle({ opacity: '0' });
    setClock(12_990); // :99 — veiled
    expect(cs()).toHaveAttribute('data-veil-hidden', 'true');
    setClock(13_000); // :00 — back
    expect(cs()).toHaveAttribute('data-veil-hidden', 'false');
    // The column keeps its text (and width) while hidden.
    setClock(12_700);
    expect(cs()).toHaveTextContent('70');
  });

  test('follows a .50 target (Phantom Lord up at the same time)', () => {
    render(<JourneyTimer multiplier={1} active veiled targetCs={50} />);
    setClock(12_300); // :30 — 20 cs before .50
    expect(cs()).toHaveAttribute('data-veil-hidden', 'true');
    setClock(12_800); // :80 — just after .50
    expect(cs()).toHaveAttribute('data-veil-hidden', 'false');
  });

  test('no veil without the Veiled Clock, when the clock is stopped, or once the run ends', () => {
    const { rerender } = render(<JourneyTimer multiplier={1} active />);
    setClock(12_800);
    expect(cs()).toHaveAttribute('data-veil-hidden', 'false');
    rerender(<JourneyTimer multiplier={1} active veiled />);
    expect(cs()).toHaveAttribute('data-veil-hidden', 'true');
    setClock(12_800, false);
    expect(cs()).toHaveAttribute('data-veil-hidden', 'false');
    setClock(12_800, true);
    rerender(<JourneyTimer multiplier={1} active={false} veiled />);
    expect(cs()).toHaveAttribute('data-veil-hidden', 'false');
  });
});

describe('boss card twist line', () => {
  test('Pendulum and Veiled Clock say what their twist is; other bosses have none', () => {
    const { rerender } = render(<BossEncounter boss={boss('veiled')} progress={1} defeated={false} deadline={0} />);
    expect(screen.getByTestId('boss-card')).toHaveTextContent('Land 3 hits through the veil!');
    expect(screen.getByTestId('boss-twist')).toHaveTextContent(/the veil hides the final centiseconds/i);
    rerender(<BossEncounter boss={boss('pendulum')} progress={2} defeated={false} deadline={0} />);
    expect(screen.getByTestId('boss-card')).toHaveTextContent('Land 4 hits on .50!');
    expect(screen.getByTestId('boss-card')).toHaveTextContent('2/4');
    expect(screen.getByTestId('boss-twist')).toHaveTextContent('.50');
    rerender(<BossEncounter boss={boss('sentinel')} progress={0} defeated={false} deadline={0} />);
    expect(screen.queryByTestId('boss-twist')).not.toBeInTheDocument();
  });
});

describe('objective bars show the current wave', () => {
  test('Wave 1 looks as before (no wave tag, Wave 1 targets)', () => {
    render(<ObjectiveProgress powerUpsCollected={2} totalHits={10} bossesDefeated={1} />);
    expect(screen.queryByTestId('objective-wave')).not.toBeInTheDocument();
    const bars = screen.getByTestId('objective-bars');
    expect(bars).toHaveTextContent('2/4');
    expect(bars).toHaveTextContent('10/40');
    expect(bars).toHaveTextContent('1/3');
  });

  test('Wave 2: a "Wave 2" tag and progress relative to Wave 2 targets', () => {
    render(<ObjectiveProgress powerUpsCollected={5} totalHits={55} bossesDefeated={3} wave={2} />);
    expect(screen.getByTestId('objective-wave')).toHaveTextContent('Wave 2');
    const bars = screen.getByTestId('objective-bars');
    expect(bars).toHaveAttribute('data-wave', '2');
    expect(bars).toHaveTextContent('1/6');
    expect(bars).toHaveTextContent('15/60');
    expect(bars).toHaveTextContent('0/5');
  });
});

function recordingCtx() {
  const styles = [];
  const ctx = {
    styles,
    beginPath: jest.fn(), arc: jest.fn(), moveTo: jest.fn(), lineTo: jest.fn(), stroke: jest.fn(),
    fillRect: jest.fn(), createRadialGradient: jest.fn(() => ({ addColorStop: jest.fn() })),
    lineWidth: 1, lineCap: 'butt',
  };
  ['strokeStyle', 'fillStyle'].forEach((key) => {
    let v = '';
    Object.defineProperty(ctx, key, { get: () => v, set: (n) => { v = n; styles.push(n); } });
  });
  return ctx;
}

const frame = (o = {}) => ({
  w: 400, h: 600, cx: 200, cy: 288, minDim: 400, t: 3, pulse: 0.5, phase: 0, beat: 10,
  weight: 1, mobile: false, chain: 0, drawStamp: jest.fn(), ...o,
});

describe('Pendulum arena: a swinging bob in rhythm', () => {
  test('reaches an extreme on each beat, alternating sides, and crosses the middle half-way', () => {
    const even = pendulumPose(frame({ beat: 10, phase: 0 }));
    const odd = pendulumPose(frame({ beat: 11, phase: 0 }));
    const mid = pendulumPose(frame({ beat: 10, phase: 0.5 }));
    expect(even.angle).toBeCloseTo(even.maxAngle, 5);
    expect(odd.angle).toBeCloseTo(-odd.maxAngle, 5);
    expect(Math.abs(mid.angle)).toBeLessThan(1e-9);
    // Continuous across the beat: the end of an even beat is the start of the odd one.
    expect(pendulumPose(frame({ beat: 10, phase: 0.9999 })).angle).toBeCloseTo(odd.angle, 3);
  });

  test('the bob stays inside the stage and well clear of the clock', () => {
    for (let p = 0; p < 1; p += 0.05) {
      [10, 11].forEach((beat) => {
        const f = frame({ beat, phase: p });
        const pose = pendulumPose(f);
        expect(pose.x).toBeGreaterThan(0);
        expect(pose.x).toBeLessThan(f.w);
        expect(pose.y).toBeLessThan(f.h);
        expect(Math.hypot(pose.x - f.cx, pose.y - f.cy)).toBeGreaterThan(f.minDim * ARENA_CENTER_CLEAR);
      });
    }
  });

  test('draws its track, end stops and bob (with afterimages) within the alpha ceiling', () => {
    const ctx = recordingCtx();
    const f = frame();
    expect(drawBossArena(ctx, 'pendulum', f)).toBe(true);
    expect(f.drawStamp).toHaveBeenCalledTimes(5);
    f.drawStamp.mock.calls.forEach(([, , r, a]) => {
      expect(r).toBeGreaterThan(0);
      expect(a).toBeLessThanOrEqual(ARENA_MAX_ALPHA);
    });
    expect(getBossArena('pendulum').primary).toEqual([96, 165, 250]);
  });
});

describe('Veiled Clock arena: drifting mist rings', () => {
  test('soft rings around (never over) the clock plus fog puffs', () => {
    const ctx = recordingCtx();
    const f = frame();
    expect(drawBossArena(ctx, 'veiled', f)).toBe(true);
    // 4 rings x (band + edge) on desktop.
    expect(ctx.stroke).toHaveBeenCalledTimes(8);
    ctx.arc.mock.calls.forEach(([, , r]) => expect(r).toBeGreaterThan(f.minDim * ARENA_CENTER_CLEAR));
    expect(f.drawStamp).toHaveBeenCalled();
    const mobile = frame({ mobile: true });
    drawBossArena(recordingCtx(), 'veiled', mobile);
    expect(mobile.drawStamp.mock.calls.length).toBeLessThan(f.drawStamp.mock.calls.length);
  });
});
