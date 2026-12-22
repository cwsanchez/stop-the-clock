import { create } from 'zustand';
import {
  judgePress, getJourneyTolerance, getMaxTempoLevel, journeyScoreBreakdown, shouldDecay,
  DEFAULT_JOURNEY_DIFFICULTY,
} from '../game/judge';
import {
  normalizeJourneyDifficulty, readJourneyDifficulty, writeJourneyDifficulty,
} from '../lib/journeyDifficulty';
import {
  applyPerkPick, drawPerkDraft, perfectChainPoints, perkBossTimeBonusMs, perkCount, perkPowerUpDurationMs, perkToleranceCs,
} from '../game/perks';
import { createDailyRngs, DAILY_DIFFICULTY } from '../game/daily';

// Journey tuning. The rules panel and in-game text read these, so the
// numbers players see are the numbers the game uses.
export const STARTING_LIVES = 5;
export const INACTIVITY_PENALTY_MS = 5000; // no hit for this long costs a life
export const INACTIVITY_WARMUP_MS = 8000; // first inactivity check waits this long after run start
export const FIRST_BOSS_DELAY_MS = 3500; // first mini-boss after the run starts
export const BOSS_SPAWN_DELAY_MS = 4500; // gap after a mini-boss is defeated or escapes
export const BOSS_RAMP_START_SECS = 75; // +1 requirement starting here
export const BOSS_RAMP_STEP_SECS = 50; // then +1 every this many seconds
export const SPECIAL_BOSS_MIN_PLAYTIME_SECS = 25;
export const SPECIAL_BOSS_COOLDOWN_SECS = 12;
export const POWERUP_SPAWN_MIN_MS = 5000; // a power-up orb every 5–8 s
export const POWERUP_SPAWN_JITTER_MS = 3000;

// Every random draw in a run goes through rand(stream). In a Daily Challenge
// run each stream ('bosses', 'powerUps', 'orbs', 'perks') is a seeded PRNG
// (src/game/daily.js), so every player gets the same draws; otherwise it is
// Math.random, exactly as before.
let dailyRngs = null;
const rand = (stream) => (dailyRngs ? dailyRngs[stream]() : Math.random());

const nextPowerUpDelay = () => POWERUP_SPAWN_MIN_MS + Math.floor(rand('powerUps') * POWERUP_SPAWN_JITTER_MS);
export const SPECIAL_BOSS_POINT_FACTOR = 3;
export const BOSS_DEFEAT_POINTS = 50; // flat bonus per mini-boss defeated
export const OBJECTIVE_BONUS_MAX = 150; // all three objectives complete
export const SPECIAL_BOSS_DURATION_MS = 60000;
export const LICH_KING_STREAK = 10; // hits in a row that beat the Lich King
export const PHANTOM_LORD_HITS = 8; // hits on .50 that beat the Phantom Lord
export const SOUL_REAPER_ORBS = 6; // reaper orbs destroyed to beat the Soul Reaper
export const REAPER_ORB_LIFESPAN_MS = 8000;
// Pendulum and Veiled Clock (M6): hits on the .50 mark / hits through the
// veil that beat them (any hits during the fight, not necessarily in a row).
export const PENDULUM_HITS = 4;
export const VEILED_CLOCK_HITS = 3;
export const HALF_SECOND_TARGET_CS = 50;
// Every mini-boss must be beaten in time, or it escapes and costs a life
// (a shield blocks it). The limit is the boss's work plus this much slack:
// one second per hit for chain bosses, one orb spawn per orb for orb bosses.
export const BOSS_TIME_SLACK_MS = 10000;

const MINI_BOSSES = [
  {
    id: 'sentinel', name: 'The Sentinel', emoji: '👁️',
    color: '#a855f7', bgColor: 'rgba(168,85,247,0.1)', borderColor: 'rgba(168,85,247,0.3)',
    objective: 'chainHit', baseRequirement: 3, minTime: 0,
  },
  {
    id: 'bucky', name: 'Bucky', emoji: '🦌',
    color: '#10b981', bgColor: 'rgba(16,185,129,0.1)', borderColor: 'rgba(16,185,129,0.3)',
    objective: 'orbCollect', baseRequirement: 4, minTime: 0,
    orbSpawnInterval: 2000, orbLifespan: 3000,
  },
  {
    id: 'golem', name: 'Stone Golem', emoji: '🗿',
    color: '#f59e0b', bgColor: 'rgba(245,158,11,0.1)', borderColor: 'rgba(245,158,11,0.3)',
    objective: 'chainHit', baseRequirement: 6, minTime: 35,
  },
  {
    id: 'dragon', name: 'Chrono Dragon', emoji: '🐉',
    color: '#ef4444', bgColor: 'rgba(239,68,68,0.1)', borderColor: 'rgba(239,68,68,0.3)',
    objective: 'orbCollect', baseRequirement: 8, minTime: 35,
    orbSpawnInterval: 1400, orbLifespan: 2100,
  },
  // M6. Pendulum swings the target to the .50 mark for the whole fight (the
  // same mechanism as the Phantom Lord: forceHalfSecond). It joins the pool
  // after 20 s survived, so the first boss or two are always :00 bosses and
  // a new player meets the half-second twist only once the rhythm is set.
  {
    id: 'pendulum', name: 'Pendulum', emoji: '🕰️',
    color: '#60a5fa', bgColor: 'rgba(96,165,250,0.1)', borderColor: 'rgba(96,165,250,0.3)',
    objective: 'halfSecondHit', baseRequirement: PENDULUM_HITS, minTime: 20,
    twist: 'The target swings to .50',
  },
  // M6. Veiled Clock hides the centiseconds for the 35 cs before the target
  // (Blind Finish, src/game/classicMutators.js) until it is beaten. It is the
  // hardest read, so it joins the pool last, after 45 s survived (once
  // Golem / Dragon are in at 35 s). With these unlock times the seeded
  // steady-player sim keeps its 3–6 min Normal median (journeySim.test.js).
  {
    id: 'veiled', name: 'Veiled Clock', emoji: '🌁',
    color: '#a5b4fc', bgColor: 'rgba(165,180,252,0.1)', borderColor: 'rgba(165,180,252,0.3)',
    objective: 'blindHit', baseRequirement: VEILED_CLOCK_HITS, minTime: 45,
    twist: 'The veil hides the final centiseconds',
  },
];

// Each objective unlocks a special boss within roughly the first minute of
// steady play: a handful of orbs, a few dozen hits, a few bosses.
// `target` is Wave 1's; see getObjectiveTarget for later waves.
const OBJECTIVES = [
  { id: 'powerUps', label: 'Power-ups', target: 4, emoji: '🔮', color: '#a855f7' },
  { id: 'hits', label: 'Hits', target: 40, emoji: '🎯', color: '#3b82f6' },
  { id: 'bosses', label: 'Bosses', target: 3, emoji: '⚔️', color: '#f59e0b' },
];

// Objective waves (M6). Once all three objectives of a wave are done, the
// objectives roll into the next wave, endlessly, and each objective completed
// again queues its special boss offer again. Wave N's target is
//   round(target × (1 + OBJECTIVE_WAVE_GROWTH × (N − 1)))
// i.e. +50% of Wave 1 per wave: power-ups 4, 6, 8, 10…; hits 40, 60, 80,
// 100…; bosses 3, 5, 6, 8… — roughly one wave per 60–90 s of steady play.
// Progress is cumulative per objective: Wave N counts from the sum of the
// earlier waves' targets, so work done past a target (while the other
// objectives catch up) carries over into the next wave.
export const OBJECTIVE_WAVE_GROWTH = 0.5;

export function getObjectiveTarget(objective, wave = 1) {
  const n = Math.max(1, Math.floor(wave) || 1);
  return Math.round(objective.target * (1 + OBJECTIVE_WAVE_GROWTH * (n - 1)));
}

// The objective's running total at which `wave` starts (the sum of the
// earlier waves' targets).
export function getObjectiveWaveStart(objective, wave = 1) {
  let sum = 0;
  for (let k = 1; k < Math.max(1, Math.floor(wave) || 1); k++) sum += getObjectiveTarget(objective, k);
  return sum;
}

// { current, target, complete } for an objective in `wave`, from its run
// total `value`. `current` is clamped to [0, target].
export function getObjectiveWaveProgress(objective, value, wave = 1) {
  const target = getObjectiveTarget(objective, wave);
  const current = Math.min(Math.max((value || 0) - getObjectiveWaveStart(objective, wave), 0), target);
  return { current, target, complete: current >= target };
}

const SPECIAL_BOSSES = {
  powerUps: {
    id: 'phantomLord', name: 'Phantom Lord', emoji: '👻',
    description: `Psychedelic background — land ${PHANTOM_LORD_HITS} hits on the .50 mark`,
    color: '#e879f9', effect: 'psychedelic', goal: PHANTOM_LORD_HITS, goalLabel: 'hits on .50',
  },
  hits: {
    id: 'lichKing', name: 'Lich King', emoji: '💀',
    description: `Scary distortion — ${LICH_KING_STREAK} hits in a row`,
    color: '#6ee7b7', effect: 'distortion', goal: LICH_KING_STREAK, goalLabel: 'hits in a row',
  },
  bosses: {
    id: 'soulReaper', name: 'Soul Reaper', emoji: '☠️',
    description: `Destroy ${SOUL_REAPER_ORBS} reaper orbs — any that slip away cost a life`,
    color: '#f87171', effect: 'reaperOrbs', goal: SOUL_REAPER_ORBS, goalLabel: 'orbs destroyed',
  },
};

const POWERUPS = [
  { id: 'doublePoints', name: '2× Points', emoji: '⚡', duration: 10000, color: '#fbbf24' },
  { id: 'shield', name: 'Shield', emoji: '🛡️', duration: 15000, color: '#3b82f6' },
];

// Collected power-ups wait in this many slots until the player uses them.
export const POWERUP_SLOTS = 2;
const EMPTY_SLOTS = Array(POWERUP_SLOTS).fill(null);
const NO_EFFECTS = Object.fromEntries(POWERUPS.map((p) => [p.id, 0]));

// Whether a used power-up's effect is running at Date.now() `now`. While
// the run is frozen, time stands still at the moment it froze.
export function isEffectOn(state, powerUpId, now = Date.now()) {
  return (state.pausedAt ?? now) < (state.powerUpEndsAt[powerUpId] || 0);
}

export function getBossTimeLimitMs(boss, requirement) {
  const perStep = boss.objective === 'orbCollect' ? (boss.orbSpawnInterval || 2000) : 1000;
  return requirement * perStep + BOSS_TIME_SLACK_MS;
}

// Each objective is worth an equal share of OBJECTIVE_BONUS_MAX, in
// proportion to how far it got (capped at done).
export function getObjectiveBonus(progress) {
  const share = OBJECTIVES.reduce((sum, o) => sum + Math.min((progress[o.id] || 0) / o.target, 1), 0);
  return (share / OBJECTIVES.length) * OBJECTIVE_BONUS_MAX;
}

export function getBossObjectiveDesc(boss, requirement) {
  switch (boss.objective) {
    case 'chainHit': return `Chain ${requirement} hits!`;
    case 'orbCollect': return `Click ${requirement} orbs!`;
    case 'halfSecondHit': return `Land ${requirement} hits on .50!`;
    case 'blindHit': return `Land ${requirement} hits through the veil!`;
    default: return '';
  }
}

// A mini-boss still in the fight (not in its 2 s defeat animation).
function fightingBoss(state) {
  return state.currentBoss && !state.bossDefeatedAnimation ? state.currentBoss : null;
}

// Pendulum is up: the target is .50 until it is beaten or escapes.
export function isPendulumActive(state) {
  return fightingBoss(state)?.objective === 'halfSecondHit';
}

// Veiled Clock is up: the Journey clock hides its centiseconds for the
// 35 cs before the target (isBlindFinishHidden).
export function isVeilActive(state) {
  return fightingBoss(state)?.objective === 'blindHit';
}

// Whether presses are judged against .50 instead of :00: while the Phantom
// Lord (special boss) or Pendulum (mini-boss) is up. `forceHalfSecond` in
// the store always equals this; it is recomputed whenever either boss
// arrives or leaves, so beating or losing one of them while the other is
// still up keeps the target on .50, and it drops back to :00 only when
// neither is left.
export function computeForceHalfSecond(state) {
  return state.currentSpecialBoss?.id === 'phantomLord' || isPendulumActive(state);
}

const INITIAL_STATE = {
  lives: STARTING_LIVES,
  difficulty: DEFAULT_JOURNEY_DIFFICULTY, // replaced by the saved choice (journeyDifficulty.js)
  journeyActive: false,
  journeyEnded: false,
  journeyStartMs: 0,
  lastHitElapsedMs: 0,
  lastJudgedWindow: null, // window id of the last judged HIT press
  lastJudgedHit: false, // whether that press was a hit
  currentMultiplier: 1,
  perfectStreak: 0,
  totalHits: 0,
  journeyScore: 0, // everything scored so far: hit points + boss bonuses
  bossBonus: 0, // the part of journeyScore that came from boss defeats
  scoreBreakdown: null, // journeyScoreBreakdown() at the end of the run
  currentBoss: null,
  bossProgress: 0,
  bossesDefeated: 0,
  tempoLevel: 0, // +1 per normal boss defeated (see TEMPO_TOLERANCE_CS)
  bossSpawnTime: 0,
  bossDeadline: 0, // Date.now() by which the current boss must be beaten
  bossDefeatedAnimation: false,
  consecutivePerfects: 0,
  hitsWithoutMiss: 0,
  bossHits: 0,
  bossPowerUpsCollected: 0,
  bossOrbs: [],
  bossOrbIdCounter: 0,
  lastBossOrbSpawnTime: 0,
  powerUpsCollected: 0,
  floatingTargets: [],
  targetIdCounter: 0,
  nextPowerUpAt: 0, // Date.now() when the next power-up orb appears
  powerUpSlots: EMPTY_SLOTS, // power-up ids waiting to be used, or null
  powerUpEndsAt: NO_EFFECTS, // power-up id -> Date.now() its effect ends (0 = off)
  difficultySelected: false,
  finalScore: 0,
  efficiency: 0,
  totalSeconds: 0,
  lastInactivityPenaltyMs: 0,
  completedObjectives: {}, // objectives done in the current wave
  objectiveWave: 1, // current objective wave (see getObjectiveTarget)
  pendingSpecialBosses: [],
  specialBossOffer: null,
  currentSpecialBoss: null,
  lastSpecialBossDefeatedTime: 0,
  specialBossMultiplierEndMs: 0,
  specialBonusBoss: null, // the special boss whose ×3 is running (outlives an early win)
  specialBossesAccepted: 0,
  forceHalfSecond: false,
  specialBossProgress: 0, // toward the special boss's `goal`
  reaperOrbs: [],
  reaperOrbIdCounter: 0,
  paused: false, // the player paused (button, P key, or the tab was hidden)
  pausedAt: null, // Date.now() when the run froze, while it is frozen
  // Perks (src/game/perks.js)
  perks: {}, // perk id -> times picked this run
  perkDraft: null, // perk ids on offer after a beaten special boss, while open
  steadyHandHits: 0, // hits left with Steady Hand's wider window
  tempoHolds: 0, // boss defeats left that don't raise the tempo (Slow Creep)
  secondChanceUsed: false, // Second Chance already spared a life this boss
  // Daily Challenge (src/game/daily.js): the run description while a daily
  // run is on or just ended, else null; and, once it ends, what
  // recordDailyScore() returned ({ best, attempts, isNewBest, previousBest }).
  daily: null,
  dailyResult: null,
  // Pre-run personal best for non-daily runs (used for end-screen best delta).
  previousBest: 0,
};

const useJourneyStore = create((set, get) => ({
  ...INITIAL_STATE,
  difficulty: readJourneyDifficulty(),

  // An unknown key (e.g. 'weenieJr', removed in 5e) falls back to the default.
  // The choice is saved so it survives reloads.
  setDifficulty: (difficulty) => {
    const next = normalizeJourneyDifficulty(difficulty);
    writeJourneyDifficulty(next);
    set({ difficulty: next });
  },

  // `daily` (getDailyRun()) makes this a Daily Challenge run: its
  // difficulty, and seeded draws instead of Math.random.
  startJourney: (elapsedMs, { daily = null, previousBest = 0 } = {}) => {
    dailyRngs = daily ? createDailyRngs(daily.seed) : null;
    set({
      ...INITIAL_STATE,
      difficulty: daily ? (daily.mutators?.difficulty || DAILY_DIFFICULTY) : get().difficulty,
      daily,
      previousBest: daily ? 0 : (Number(previousBest) > 0 ? Number(previousBest) : 0),
      difficultySelected: true,
      journeyActive: true,
      journeyStartMs: elapsedMs,
      lastHitElapsedMs: elapsedMs,
      lastInactivityPenaltyMs: elapsedMs,
      bossSpawnTime: Date.now() + FIRST_BOSS_DELAY_MS,
      nextPowerUpAt: Date.now() + nextPowerUpDelay(),
    });
  },

  // Judges a press at game-clock time `pressMs` and applies it. Every press
  // goes through here: the HIT button (`aim` = null), and clicks on boss orbs
  // (`{ type: 'bossOrb', id }`) and power-up orbs (`{ type: 'powerUp', id }`).
  //
  // An aimed press (orb click) can take its orb at any clock time and is
  // never a miss:
  // - If it lands inside the hit window (and that window hasn't been judged
  //   yet), it is also judged as that second's hit.
  // - If the window was already judged, or the press is outside the window,
  //   it still takes the orb with outcome 'ignored' (no hit, no miss, and
  //   window bookkeeping is left untouched for the next HIT press).
  // - If it can't take its orb (slots full, boss already beaten), it is not
  //   judged at all: outcome 'ignored', even on :00.
  //
  // Returns the judgement plus what happened:
  //   'ignored'  not judged as a hit or miss (same window, or off-window orb)
  //   'miss'     also { shielded, livesRemaining } from journeyMiss()
  //   'hit'      a hit
  // and, for every outcome, { bossDefeated, specialBossDefeated } (the boss
  // objects, or null), decided synchronously on this press, `took` (true
  // when the aimed orb was taken) and `powerUp` (the power-up it stored).
  journeyPress: (pressMs, aim = null) => {
    const state = get();
    const now = Date.now();
    const doubleActive = isEffectOn(state, 'doublePoints', now);
    const specialActive = now < state.specialBossMultiplierEndMs;
    const phantomActive = state.currentSpecialBoss?.id === 'phantomLord' && state.forceHalfSecond;
    const toleranceCs = perkToleranceCs(getJourneyTolerance(state.difficulty, state.tempoLevel), state);
    // Phantom Lord and Pendulum both move the target to .50 (forceHalfSecond).
    const targetCs = state.forceHalfSecond ? HALF_SECOND_TARGET_CS : 0;
    const none = { bossDefeated: null, specialBossDefeated: null, took: false, powerUp: null };

    // An orb press that can't take its orb (all slots full, or the boss
    // already beaten) is not a press: the orb stays on screen, and judging
    // it would make it a HIT button that never misses.
    if (aim && !get().canTakeAim(aim)) return { outcome: 'ignored', ...none };

    const result = judgePress({
      pressMs,
      lastHitMs: state.lastHitElapsedMs,
      lastWindowId: state.lastJudgedWindow,
      multiplier: state.currentMultiplier,
      perfectStreak: state.perfectStreak,
      toleranceCs,
      targetCs,
      pointFactor: (doubleActive ? 2 : 1) * (specialActive ? SPECIAL_BOSS_POINT_FACTOR : 1),
    });

    if (result.outcome === 'ignored') {
      if (aim) return { ...result, ...none, ...get().takeAim(aim) };
      return { ...result, ...none };
    }

    // Pendulum's grace: a HIT press that would have hit :00 (habit) is not
    // judged at all while Pendulum alone holds the target on .50: no hit, no
    // Pendulum progress, no miss, and the .50 window stays open. With the
    // Phantom Lord up, its stricter rule applies (a :00 press is a miss).
    if (result.outcome === 'miss' && !aim && targetCs === HALF_SECOND_TARGET_CS && !phantomActive
      && isPendulumActive(state)) {
      const atZero = judgePress({
        pressMs,
        lastHitMs: state.lastHitElapsedMs,
        lastWindowId: null,
        multiplier: state.currentMultiplier,
        perfectStreak: state.perfectStreak,
        toleranceCs,
        targetCs: 0,
        pointFactor: 1,
      });
      if (atZero.outcome === 'hit') {
        return {
          ...result,
          outcome: 'ignored',
          offTarget: true,
          windowId: state.lastJudgedWindow,
          multiplier: state.currentMultiplier,
          perfectStreak: state.perfectStreak,
          ...none,
        };
      }
    }

    if (result.outcome === 'miss') {
      if (aim) {
        const aimed = get().takeAim(aim);
        return {
          ...result,
          outcome: 'ignored',
          windowId: state.lastJudgedWindow,
          multiplier: get().currentMultiplier,
          perfectStreak: state.perfectStreak,
          ...none,
          ...aimed,
        };
      }
      set({ lastJudgedWindow: result.windowId, lastJudgedHit: false });
      // Second Chance: the first missed press of each mini-boss fight is
      // free (checked before the Shield, which stays up). Reported like a
      // Shield block: no life lost, multiplier kept.
      if (perkCount(state.perks, 'secondChance') && state.currentBoss && !state.bossDefeatedAnimation
        && !state.secondChanceUsed) {
        set({ secondChanceUsed: true });
        return { ...result, ...none, shielded: true, livesRemaining: state.lives };
      }
      return { ...result, ...none, ...get().journeyMiss() };
    }

    const { isPerfect } = result;
    set({
      journeyScore: state.journeyScore + result.points + perfectChainPoints(state.perks, result.perfectStreak),
      steadyHandHits: Math.max(state.steadyHandHits - 1, 0),
      totalHits: state.totalHits + 1,
      currentMultiplier: result.multiplier,
      perfectStreak: result.perfectStreak,
      lastHitElapsedMs: pressMs,
      lastJudgedWindow: result.windowId,
      lastJudgedHit: true,
      lastInactivityPenaltyMs: pressMs,
      consecutivePerfects: isPerfect ? state.consecutivePerfects + 1 : 0,
      hitsWithoutMiss: state.hitsWithoutMiss + 1,
      bossHits: state.bossHits + 1,
    });

    let bossDefeated = state.currentBoss ? get().checkBossProgress({ targetCs }) : null;
    let aimed = { took: false, powerUp: null };
    if (aim) {
      aimed = get().takeAim(aim);
      bossDefeated = bossDefeated || aimed.bossDefeated;
    }

    // Lich King counts every hit (a miss resets it, in journeyMiss); Phantom
    // Lord counts hits while the target is .50.
    let specialBossDefeated = null;
    const special = state.currentSpecialBoss;
    // One hit is one step for each boss it counts for: with the Phantom Lord
    // and Pendulum both up, a .50 hit advances each of them once (never one
    // of them twice).
    if (special?.id === 'lichKing' || (special?.id === 'phantomLord' && phantomActive)) {
      specialBossDefeated = get().advanceSpecialBoss();
    }

    get().checkObjectiveCompletion('hits');

    return { ...result, bossDefeated, specialBossDefeated, took: aimed.took, powerUp: aimed.powerUp };
  },

  // Whether an aimed press (orb click) would take its orb right now.
  canTakeAim: (aim) => {
    const s = get();
    if (aim.type === 'bossOrb') {
      return Boolean(s.currentBoss && !s.bossDefeatedAnimation && s.bossOrbs.some((o) => o.id === aim.id));
    }
    if (aim.type === 'powerUp') {
      return s.powerUpSlots.includes(null) && s.floatingTargets.some((t) => t.id === aim.id);
    }
    return false;
  },

  // Applies an aimed press (orb click). Returns { took, bossDefeated, powerUp }.
  takeAim: (aim) => {
    const missed = { took: false, bossDefeated: null, powerUp: null };
    if (!get().canTakeAim(aim)) return missed;
    if (aim.type === 'bossOrb') {
      const { bossOrbs, bossProgress, currentBoss } = get();
      const newProgress = bossProgress + 1;
      set({ bossOrbs: bossOrbs.filter((o) => o.id !== aim.id), bossProgress: newProgress });
      const bossDefeated = newProgress >= currentBoss.requirement ? get().defeatBoss() : null;
      return { ...missed, took: true, bossDefeated };
    }
    if (aim.type === 'powerUp') {
      // Stored in the first free slot. With all slots full the orb stays put.
      const { floatingTargets, powerUpsCollected, bossPowerUpsCollected, powerUpSlots } = get();
      const target = floatingTargets.find((t) => t.id === aim.id);
      const slot = powerUpSlots.indexOf(null);
      set({
        floatingTargets: floatingTargets.filter((t) => t.id !== aim.id),
        powerUpSlots: powerUpSlots.map((id, i) => (i === slot ? target.powerUp.id : id)),
        powerUpsCollected: powerUpsCollected + 1,
        bossPowerUpsCollected: bossPowerUpsCollected + 1,
      });
      get().checkObjectiveCompletion('powerUps');
      return { ...missed, took: true, powerUp: target.powerUp };
    }
    return missed;
  },

  // Uses the power-up in `slot` on purpose (a tap on the slot, or key 1/2).
  // Not a press: the judge never sees it. Its effect starts now; a 2× used
  // while one runs restarts the 10 s, and a Shield can't be used while one
  // is up (the slot stays filled). Nothing happens while the run is frozen.
  // Returns the power-up used, or null.
  activatePowerUp: (slot) => {
    const state = get();
    const id = state.powerUpSlots[slot];
    if (!state.journeyActive || state.pausedAt !== null || !id) return null;
    const now = Date.now();
    if (id === 'shield' && isEffectOn(state, 'shield', now)) return null;
    const powerUp = POWERUPS.find((p) => p.id === id);
    set({
      powerUpSlots: state.powerUpSlots.map((s, i) => (i === slot ? null : s)),
      powerUpEndsAt: { ...state.powerUpEndsAt, [id]: now + perkPowerUpDurationMs(powerUp, state.perks) },
    });
    return powerUp;
  },

  journeyMiss: () => {
    const state = get();
    const { lives, currentSpecialBoss } = state;

    if (isEffectOn(state, 'shield')) {
      set({ powerUpEndsAt: { ...state.powerUpEndsAt, shield: 0 } });
      return { shielded: true, livesRemaining: lives };
    }

    const newLives = lives - 1;
    set({
      lives: newLives,
      currentMultiplier: 1,
      perfectStreak: 0,
      consecutivePerfects: 0,
      hitsWithoutMiss: 0,
      ...(currentSpecialBoss?.id === 'lichKing' ? { specialBossProgress: 0 } : {}),
    });
    return { shielded: false, livesRemaining: newLives };
  },

  endJourney: (elapsedMs) => {
    const { journeyScore, bossBonus, totalHits, journeyStartMs, bossesDefeated, powerUpsCollected, difficulty } = get();
    const totalMs = elapsedMs - journeyStartMs;
    const totalSecs = Math.max(totalMs / 1000, 0.1);
    const efficiency = totalHits / totalSecs;

    // journeyScore holds hit points plus each boss's flat bonus; the
    // breakdown shows them apart.
    const scoreBreakdown = journeyScoreBreakdown({
      rawScore: journeyScore - bossBonus,
      bossBonus,
      objectiveBonus: getObjectiveBonus({ powerUps: powerUpsCollected, hits: totalHits, bosses: bossesDefeated }),
      efficiency,
      difficulty,
    });

    set({
      journeyActive: false,
      journeyEnded: true,
      powerUpSlots: EMPTY_SLOTS,
      powerUpEndsAt: NO_EFFECTS,
      perks: {},
      perkDraft: null,
      steadyHandHits: 0,
      tempoHolds: 0,
      totalSeconds: totalSecs,
      finalScore: scoreBreakdown.final,
      scoreBreakdown,
      efficiency,
    });
  },

  spawnBoss: (currentElapsedMs) => {
    const { journeyStartMs } = get();
    const survivedSecs = Math.max((currentElapsedMs - journeyStartMs) / 1000, 0);

    const available = MINI_BOSSES.filter(b => survivedSecs >= b.minTime);
    if (available.length === 0) return; // No bosses available yet
    
    const boss = available[Math.floor(rand('bosses') * available.length)];

    const ramp = survivedSecs >= BOSS_RAMP_START_SECS
      ? Math.floor((survivedSecs - BOSS_RAMP_START_SECS) / BOSS_RAMP_STEP_SECS) + 1
      : 0;
    const requirement = boss.baseRequirement + ramp;

    const timeLimitMs = getBossTimeLimitMs(boss, requirement) + perkBossTimeBonusMs(get().perks);
    set({
      currentBoss: {
        ...boss,
        requirement,
        timeLimitMs,
        objectiveDesc: getBossObjectiveDesc(boss, requirement),
      },
      bossDeadline: Date.now() + timeLimitMs,
      bossProgress: 0,
      bossHits: 0,
      bossPowerUpsCollected: 0,
      consecutivePerfects: 0,
      hitsWithoutMiss: 0,
      bossOrbs: [],
      lastBossOrbSpawnTime: 0,
      secondChanceUsed: false,
    });
    get().syncHalfSecond();
  },

  // Re-derives forceHalfSecond (see computeForceHalfSecond) after a boss
  // arrives or leaves.
  syncHalfSecond: () => {
    const next = computeForceHalfSecond(get());
    if (next !== get().forceHalfSecond) set({ forceHalfSecond: next });
  },

  // Updates a hit boss's progress after a hit (judged against `targetCs`).
  // Chain bosses count hits in a row; Pendulum counts hits judged on .50
  // and Veiled Clock any hits during the fight. Returns the defeated boss if
  // this hit defeated it, otherwise null.
  checkBossProgress: ({ targetCs = 0 } = {}) => {
    const { currentBoss, hitsWithoutMiss, bossDefeatedAnimation, bossProgress } = get();
    if (!currentBoss || bossDefeatedAnimation) return null;

    if (currentBoss.objective === 'orbCollect') return null;
    // A hit judged on :00 is never a Pendulum hit.
    if (currentBoss.objective === 'halfSecondHit' && targetCs !== HALF_SECOND_TARGET_CS) return null;

    const progress = currentBoss.objective === 'chainHit' ? hitsWithoutMiss : bossProgress + 1;
    set({ bossProgress: progress });

    if (progress >= currentBoss.requirement) {
      return get().defeatBoss();
    }
    return null;
  },

  // Defeats the current boss once: +BOSS_DEFEAT_POINTS, +1 multiplier, the tempo
  // rises one level (the hit window narrows; Slow Creep may hold it). No
  // perk draft: only an accepted special boss, beaten, earns one (see
  // defeatSpecialBoss). Hits during the 2 s defeat animation can't defeat
  // it again. Returns the boss, or null if there was nothing to defeat.
  defeatBoss: () => {
    const {
      currentBoss, bossesDefeated, currentMultiplier, journeyScore, bossBonus, bossDefeatedAnimation, tempoLevel, difficulty,
      tempoHolds,
    } = get();
    if (!currentBoss || bossDefeatedAnimation) return null;

    const bonusMultiplier = Math.min(currentMultiplier + 1, 5);

    set({
      tempoLevel: tempoHolds > 0 ? tempoLevel : Math.min(tempoLevel + 1, getMaxTempoLevel(difficulty)),
      tempoHolds: Math.max(tempoHolds - 1, 0),
      bossDefeatedAnimation: true,
      currentMultiplier: bonusMultiplier,
      journeyScore: journeyScore + BOSS_DEFEAT_POINTS,
      bossBonus: bossBonus + BOSS_DEFEAT_POINTS,
      bossesDefeated: bossesDefeated + 1,
      bossDeadline: 0,
      bossSpawnTime: Date.now() + BOSS_SPAWN_DELAY_MS,
    });

    // Pendulum's .50 ends with the defeat (unless the Phantom Lord holds it).
    get().syncHalfSecond();

    setTimeout(() => {
      set({ currentBoss: null, bossProgress: 0, bossDefeatedAnimation: false, bossOrbs: [] });
      get().syncHalfSecond();
    }, 2000);

    get().checkObjectiveCompletion('bosses');
    return currentBoss;
  },

  // Offers PERK_DRAFT_SIZE perks the run can still take (fewer if fewer are
  // left; nothing if none are). Only one special boss runs at a time and no
  // offer opens while a draft is open, so drafts never overlap; a call while
  // one is open changes nothing. The UI freezes the run while `perkDraft` is
  // set.
  openPerkDraft: () => {
    const { perkDraft, perks } = get();
    if (perkDraft) return;
    const draft = drawPerkDraft(perks, () => rand('perks'));
    if (draft.length > 0) set({ perkDraft: draft });
  },

  // Takes perk `id` from the open draft. Returns true if it was taken.
  pickPerk: (id) => {
    const state = get();
    if (!state.perkDraft || !state.perkDraft.includes(id)) return false;
    set({ ...applyPerkPick(state, id), perkDraft: null });
    return true;
  },

  spawnFloatingTarget: () => {
    const { floatingTargets, targetIdCounter } = get();
    if (floatingTargets.length >= 2) return;

    const powerUp = POWERUPS[Math.floor(rand('powerUps') * POWERUPS.length)];
    const side = rand('powerUps') < 0.5 ? 'left' : 'right';
    const y = 20 + rand('powerUps') * 50;

    set({
      floatingTargets: [
        ...floatingTargets,
        { id: targetIdCounter, powerUp, side, y, spawnTime: Date.now(), expiresAt: Date.now() + 6000 },
      ],
      targetIdCounter: targetIdCounter + 1,
    });
  },

  removeExpiredTargets: () => {
    const now = Date.now();
    const { floatingTargets } = get();
    const filtered = floatingTargets.filter(t => now < t.expiresAt);
    if (filtered.length !== floatingTargets.length) {
      set({ floatingTargets: filtered });
    }
  },

  spawnBossOrb: () => {
    const { currentBoss, bossOrbs, bossOrbIdCounter } = get();
    if (!currentBoss || currentBoss.objective !== 'orbCollect') return;

    const lifespan = currentBoss.orbLifespan || 3000;
    const x = 10 + rand('orbs') * 80;
    const y = 20 + rand('orbs') * 50;

    set({
      bossOrbs: [
        ...bossOrbs,
        { id: bossOrbIdCounter, x, y, spawnTime: Date.now(), expiresAt: Date.now() + lifespan },
      ],
      bossOrbIdCounter: bossOrbIdCounter + 1,
      lastBossOrbSpawnTime: Date.now(),
    });
  },

  removeExpiredBossOrbs: () => {
    const now = Date.now();
    const { bossOrbs } = get();
    const filtered = bossOrbs.filter(o => now < o.expiresAt);
    if (filtered.length !== bossOrbs.length) {
      set({ bossOrbs: filtered });
    }
  },

  // Marks `objectiveId` done for the current wave once its wave target is
  // reached, and queues its special boss offer (not twice: an offer already
  // waiting in the queue isn't added again). When all three are done the
  // objectives roll into the next wave; progress past a target carries over,
  // so the new wave may complete objectives straight away.
  checkObjectiveCompletion: (objectiveId) => {
    const state = get();
    if (state.completedObjectives[objectiveId]) return;

    const metric = { powerUps: state.powerUpsCollected, hits: state.totalHits, bosses: state.bossesDefeated };
    const objective = OBJECTIVES.find(o => o.id === objectiveId);
    if (!objective || !getObjectiveWaveProgress(objective, metric[objectiveId], state.objectiveWave).complete) return;

    const completedObjectives = { ...state.completedObjectives, [objectiveId]: true };
    set({
      completedObjectives,
      pendingSpecialBosses: state.pendingSpecialBosses.includes(objectiveId)
        ? state.pendingSpecialBosses
        : [...state.pendingSpecialBosses, objectiveId],
    });

    if (OBJECTIVES.every((o) => completedObjectives[o.id])) {
      set({ objectiveWave: state.objectiveWave + 1, completedObjectives: {} });
      OBJECTIVES.forEach((o) => get().checkObjectiveCompletion(o.id));
    }
  },

  tryOfferSpecialBoss: (totalPlaytimeSecs) => {
    const state = get();
    // Never while a perk draft is open: the draft comes first, the offer after.
    if (state.specialBossOffer || state.currentSpecialBoss || state.perkDraft) return;
    if (state.pendingSpecialBosses.length === 0) return;
    // No cap on how many a run can take (M6): objective waves keep queueing
    // offers; the cooldown, the minimum playtime and one-at-a-time pace them.
    if (totalPlaytimeSecs <= SPECIAL_BOSS_MIN_PLAYTIME_SECS) return;

    const sinceLast = state.lastSpecialBossDefeatedTime > 0
      ? (Date.now() - state.lastSpecialBossDefeatedTime) / 1000
      : Infinity;
    if (sinceLast <= SPECIAL_BOSS_COOLDOWN_SECS) return;

    const nextId = state.pendingSpecialBosses[0];
    set({ specialBossOffer: { ...SPECIAL_BOSSES[nextId], objectiveId: nextId } });
  },

  acceptSpecialBoss: () => {
    const state = get();
    if (!state.specialBossOffer) return;

    const extra = { specialBossProgress: 0 };

    set({
      currentSpecialBoss: state.specialBossOffer,
      specialBossOffer: null,
      pendingSpecialBosses: state.pendingSpecialBosses.slice(1),
      specialBossMultiplierEndMs: Date.now() + SPECIAL_BOSS_DURATION_MS,
      specialBonusBoss: state.specialBossOffer,
      specialBossesAccepted: state.specialBossesAccepted + 1,
      ...extra,
    });
    get().syncHalfSecond();

    if (state.specialBossOffer.id === 'soulReaper') {
      get().spawnReaperOrbs();
    }
  },

  declineSpecialBoss: () => {
    const state = get();
    set({
      specialBossOffer: null,
      pendingSpecialBosses: state.pendingSpecialBosses.slice(1),
    });
  },

  // One step toward the current special boss's goal. Returns the boss if
  // that step beat it, otherwise null.
  advanceSpecialBoss: () => {
    const { currentSpecialBoss, specialBossProgress } = get();
    if (!currentSpecialBoss) return null;
    const progress = specialBossProgress + 1;
    set({ specialBossProgress: progress });
    if (progress < currentSpecialBoss.goal) return null;
    get().defeatSpecialBoss();
    return currentSpecialBoss;
  },

  // Ends the special boss's challenge early (a win). The ×3 it granted keeps
  // running until its original end time, so winning never costs reward.
  // Beating an accepted special boss is the only thing that opens a perk
  // draft.
  defeatSpecialBoss: () => {
    const state = get();
    if (!state.currentSpecialBoss) return;
    set({
      currentSpecialBoss: null,
      lastSpecialBossDefeatedTime: Date.now(),
      specialBossProgress: 0,
      reaperOrbs: [],
    });
    // Back to :00 unless Pendulum still holds .50.
    get().syncHalfSecond();
    get().openPerkDraft();
  },

  spawnReaperOrbs: () => {
    const { reaperOrbIdCounter } = get();
    const count = 2 + Math.floor(rand('orbs') * 2);
    const now = Date.now();
    const orbs = [];
    for (let i = 0; i < count; i++) {
      orbs.push({
        id: reaperOrbIdCounter + i,
        x: 15 + rand('orbs') * 70,
        y: 20 + rand('orbs') * 50,
        spawnTime: now,
        expiresAt: now + REAPER_ORB_LIFESPAN_MS,
      });
    }
    set({ reaperOrbs: orbs, reaperOrbIdCounter: reaperOrbIdCounter + count });
  },

  // Destroys a reaper orb (any click; no timing). Returns the Soul Reaper
  // if that was the orb that beat it, otherwise null.
  clickReaperOrb: (orbId) => {
    const { reaperOrbs, currentSpecialBoss } = get();
    if (currentSpecialBoss?.id !== 'soulReaper' || !reaperOrbs.some((o) => o.id === orbId)) return null;
    set({ reaperOrbs: reaperOrbs.filter((o) => o.id !== orbId) });
    return get().advanceSpecialBoss();
  },

  // Reaper orbs that slip away cost one life per tick however many expired
  // together, and the shield blocks it like any other life loss.
  // Returns { expired, shielded, livesLost, livesRemaining }.
  removeExpiredReaperOrbs: () => {
    const now = Date.now();
    const { reaperOrbs, lives } = get();
    const expired = reaperOrbs.filter((o) => now >= o.expiresAt);
    if (expired.length === 0) {
      return { expired: 0, shielded: 0, livesLost: 0, livesRemaining: lives };
    }
    set({ reaperOrbs: reaperOrbs.filter((o) => now < o.expiresAt) });
    const result = get().journeyMiss();
    return {
      expired: expired.length,
      shielded: result.shielded ? 1 : 0,
      livesLost: result.shielded ? 0 : 1,
      livesRemaining: result.livesRemaining,
    };
  },

  // One step of the game loop (the hook runs it every 250 ms while the clock
  // is running). `elapsedMs` is the game clock; boss, orb and power-up timers
  // use Date.now(). Returns what the player should see or hear:
  //   events  a list of { type } in order: 'lifeLost', 'shieldBroken',
  //           'bossEscaped' (with `boss`, a mini-boss or an unbeaten special
  //           boss whose time ran out; a lifeLost/shieldBroken follows)
  //   ended   true if the last life went: the caller ends the run
  tick: (elapsedMs) => {
    const events = [];
    const lostLife = (result) => {
      events.push({ type: result.shielded ? 'shieldBroken' : 'lifeLost' });
      return !result.shielded && result.livesRemaining <= 0;
    };
    const now = Date.now();
    let s = get();
    if (!s.journeyActive) return { events, ended: false };

    const msSinceLastHit = elapsedMs - s.lastHitElapsedMs;
    const msSinceLastPenalty = elapsedMs - s.lastInactivityPenaltyMs;
    const inWarmUp = (elapsedMs - s.journeyStartMs) < INACTIVITY_WARMUP_MS;

    if (!inWarmUp && msSinceLastHit >= INACTIVITY_PENALTY_MS && msSinceLastPenalty >= INACTIVITY_PENALTY_MS) {
      const result = s.journeyMiss();
      // lastHitElapsedMs is left alone: it is the real last hit, which the
      // judge uses for multiplier decay.
      set({ lastInactivityPenaltyMs: elapsedMs });
      events.push({
        type: result.shielded ? 'shieldBroken' : 'lifeLost',
        reason: 'inactivity',
      });
      if (!result.shielded && result.livesRemaining <= 0) return { events, ended: true };
    }

    s = get();
    // Display only: the judge decides decay at the next hit; this just
    // stops the HUD showing a multiplier that hit will not keep.
    if (shouldDecay(msSinceLastHit) && s.currentMultiplier > 1) {
      set({ currentMultiplier: 1, perfectStreak: 0 });
    }

    if (s.currentBoss && !s.bossDefeatedAnimation && s.bossDeadline > 0 && now >= s.bossDeadline) {
      // Out of time: the boss escapes and takes a life (or the shield).
      events.push({ type: 'bossEscaped', boss: s.currentBoss });
      set({
        currentBoss: null,
        bossProgress: 0,
        bossOrbs: [],
        bossDeadline: 0,
        bossSpawnTime: now + BOSS_SPAWN_DELAY_MS,
      });
      get().syncHalfSecond();
      if (lostLife(get().journeyMiss())) return { events, ended: true };
      s = get();
    }

    if (!s.currentBoss && !s.bossDefeatedAnimation && s.bossSpawnTime > 0 && now >= s.bossSpawnTime) {
      s.spawnBoss(elapsedMs);
    }

    s = get();
    if (s.currentBoss && s.currentBoss.objective === 'orbCollect' && !s.bossDefeatedAnimation) {
      const interval = s.currentBoss.orbSpawnInterval || 2000;
      if (now - s.lastBossOrbSpawnTime >= interval) s.spawnBossOrb();
      get().removeExpiredBossOrbs();
    }

    s.removeExpiredTargets();
    if (s.nextPowerUpAt > 0 && now >= s.nextPowerUpAt) {
      get().spawnFloatingTarget();
      set({ nextPowerUpAt: now + nextPowerUpDelay() });
    }

    s = get();
    if (s.currentSpecialBoss?.id === 'soulReaper') {
      const loss = s.removeExpiredReaperOrbs();
      if (loss.shielded > 0) events.push({ type: 'shieldBroken' });
      if (loss.livesLost > 0) {
        events.push({ type: 'lifeLost' });
        if (loss.livesRemaining <= 0) return { events, ended: true };
      }
      const after = get();
      if (after.reaperOrbs.length === 0 && after.currentSpecialBoss?.id === 'soulReaper') {
        after.spawnReaperOrbs();
      }
    }

    s = get();
    if (s.currentSpecialBoss && now >= s.specialBossMultiplierEndMs) {
      // Time's up and it was not beaten: it escapes and takes a life (or
      // the shield), like a mini-boss. Accepting has a price; declining
      // is free.
      events.push({ type: 'bossEscaped', boss: s.currentSpecialBoss });
      set({
        currentSpecialBoss: null,
        specialBossMultiplierEndMs: 0,
        specialBonusBoss: null,
        lastSpecialBossDefeatedTime: now,
        specialBossProgress: 0,
        reaperOrbs: [],
      });
      get().syncHalfSecond();
      if (lostLife(get().journeyMiss())) return { events, ended: true };
    } else if (!s.currentSpecialBoss && s.specialBonusBoss && now >= s.specialBossMultiplierEndMs) {
      // The ×3 from a special boss beaten early has now run out.
      set({ specialBonusBoss: null, specialBossMultiplierEndMs: 0 });
    }

    s = get();
    s.tryOfferSpecialBoss((elapsedMs - s.journeyStartMs) / 1000);
    return { events, ended: false };
  },

  // While the run is frozen (paused, or the special-boss offer is open),
  // `pausedAt` holds when that began. Boss spawns, orbs, power-ups and
  // special bosses are timed with Date.now(), so settling moves each of
  // those timestamps forward by the time spent frozen: nothing runs down
  // during a pause. Settle before setting new timestamps mid-pause.
  holdWallClock: () => {
    if (get().pausedAt === null) set({ pausedAt: Date.now() });
  },

  settleWallClock: () => {
    const state = get();
    if (state.pausedAt === null) return;
    const now = Date.now();
    const d = now - state.pausedAt;
    const later = (t) => (t > 0 ? t + d : t);
    const shiftOrbs = (list) => list.map((o) => ({ ...o, spawnTime: o.spawnTime + d, expiresAt: o.expiresAt + d }));
    set({
      pausedAt: now,
      bossSpawnTime: later(state.bossSpawnTime),
      bossDeadline: later(state.bossDeadline),
      nextPowerUpAt: later(state.nextPowerUpAt),
      lastBossOrbSpawnTime: later(state.lastBossOrbSpawnTime),
      powerUpEndsAt: Object.fromEntries(Object.entries(state.powerUpEndsAt).map(([id, t]) => [id, later(t)])),
      specialBossMultiplierEndMs: later(state.specialBossMultiplierEndMs),
      lastSpecialBossDefeatedTime: later(state.lastSpecialBossDefeatedTime),
      floatingTargets: shiftOrbs(state.floatingTargets),
      bossOrbs: shiftOrbs(state.bossOrbs),
      reaperOrbs: shiftOrbs(state.reaperOrbs),
    });
  },

  releaseWallClock: () => {
    get().settleWallClock();
    set({ pausedAt: null });
  },

  resetJourney: () => {
    dailyRngs = null;
    // Back to the player's saved difficulty (a Daily run uses its own).
    set({ ...INITIAL_STATE, difficulty: readJourneyDifficulty() });
  },
}));

export { MINI_BOSSES, OBJECTIVES, POWERUPS, SPECIAL_BOSSES };
export default useJourneyStore;
