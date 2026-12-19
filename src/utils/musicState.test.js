import { getMusicState, SILENT, CHAIN_LINGER_MS } from './musicState';

const journey = (over = {}) => ({ journeyActive: true, journeyEnded: false, ...over });
const playing = (state) => state.playing;

describe('getMusicState', () => {
  test('idle / menus are silent in every mode', () => {
    expect(getMusicState({ mode: 'fever', phase: 'idle' })).toEqual(SILENT);
    expect(getMusicState({ mode: 'journey', journey: { journeyActive: false } })).toEqual(SILENT);
    // Classic / Weenie idle is silent too; it only lingers (see below).
    expect(playing(getMusicState())).toBe(false);
    expect(playing(getMusicState({ mode: 'weenie', phase: 'idle' }))).toBe(false);
  });

  test('Classic / Weenie: running plays the ambient bed, success keeps it on (softer), a miss stops', () => {
    expect(getMusicState({ mode: 'classic', phase: 'running' })).toEqual({
      playing: true, ducked: false, intensity: 1, style: 'ambient', lingerMs: 0,
    });
    expect(getMusicState({ mode: 'weenie', phase: 'stopped-success', score: 1 })).toEqual({
      playing: true, ducked: true, intensity: 1, style: 'ambient', lingerMs: 0,
    });
    const miss = getMusicState({ mode: 'classic', phase: 'stopped-fail', score: 12 });
    expect(miss.playing).toBe(false);
    expect(miss.lingerMs).toBe(0); // fades out at once
  });

  test('Classic / Weenie idle lingers, so a Chain\'s brief idle gap never stops the bed', () => {
    ['classic', 'weenie'].forEach((mode) => {
      const idle = getMusicState({ mode, phase: 'idle', score: 4 });
      expect(idle).toMatchObject({ playing: false, style: 'ambient', intensity: 2 });
      expect(idle.lingerMs).toBe(CHAIN_LINGER_MS);
    });
    // App's Chain goes idle for ~50 ms; the linger covers it with room to spare.
    expect(CHAIN_LINGER_MS).toBeGreaterThanOrEqual(200);
    expect(CHAIN_LINGER_MS).toBeLessThanOrEqual(1000);
  });

  test('Classic / Weenie intensity follows the streak', () => {
    const at = (score) => getMusicState({ mode: 'classic', phase: 'running', score }).intensity;
    expect([at(0), at(2), at(3), at(9), at(10), at(40)]).toEqual([1, 1, 2, 2, 3, 3]);
  });

  test('Fever and Journey keep the groove', () => {
    expect(getMusicState({ mode: 'fever', phase: 'running', feverRunActive: true }).style).toBe('groove');
    expect(getMusicState({ mode: 'journey', journey: journey() }).style).toBe('groove');
    expect(getMusicState({ mode: 'journey', journey: journey({ paused: true }) }).lingerMs).toBe(0);
  });

  test('Fever plays only during a run; intensity follows the multiplier', () => {
    const at = (m) => getMusicState({ mode: 'fever', phase: 'running', feverRunActive: true, currentMultiplier: m }).intensity;
    expect([at(1), at(2), at(3), at(4), at(5)]).toEqual([1, 2, 2, 3, 3]);
    // Run over (feverEnded): silent, even if the timer phase lingers.
    expect(getMusicState({ mode: 'fever', phase: 'running', feverRunActive: false })).toEqual(SILENT);
  });

  test('Journey: tiers from boss pressure, tempo and PERFECT chains', () => {
    const at = (over) => getMusicState({ mode: 'journey', journey: journey(over) }).intensity;
    expect(at({})).toBe(1);
    expect(at({ tempoLevel: 1 })).toBe(2);
    expect(at({ perfectStreak: 3 })).toBe(2);
    expect(at({ currentBoss: { id: 'x' } })).toBe(3);
    expect(at({ currentSpecialBoss: { id: 'y' } })).toBe(3);
  });

  test('Journey ducks while paused, drafting a perk or offered a special boss', () => {
    const ducked = (over) => getMusicState({ mode: 'journey', journey: journey(over) });
    expect(ducked({ paused: true })).toEqual({
      playing: true, ducked: true, intensity: 1, style: 'groove', lingerMs: 0,
    });
    expect(ducked({ perkDraft: ['a', 'b'] }).ducked).toBe(true);
    expect(ducked({ specialBossOffer: { id: 'z' } }).ducked).toBe(true);
    expect(ducked({}).ducked).toBe(false);
  });

  test('Journey run ended is silent', () => {
    expect(getMusicState({ mode: 'journey', journey: { journeyActive: false, journeyEnded: true } })).toEqual(SILENT);
  });

  test('a Journey run left behind does not play in another mode', () => {
    expect(playing(getMusicState({ mode: 'classic', phase: 'idle', journey: journey() }))).toBe(false);
  });

  test('Music toggle off or a hidden tab always silences, with no linger', () => {
    const run = { mode: 'classic', phase: 'running' };
    expect(getMusicState({ ...run, musicMuted: true })).toEqual(SILENT);
    expect(getMusicState({ ...run, hidden: true })).toEqual(SILENT);
    expect(getMusicState({ mode: 'weenie', phase: 'idle', hidden: true })).toEqual(SILENT);
  });
});
