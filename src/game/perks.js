// Journey perks: small run modifiers drafted after each accepted special
// boss the player beats (pick 1 of 3; kept for the rest of the run). Pure: no React, stores or timers. The
// store calls these helpers; the rules panel, README and draft cards read
// the constants and descriptions below, so the numbers players see are the
// numbers the game uses.
import { getMaxTempoLevel } from './judge';

export const PERK_DRAFT_SIZE = 3;

export const STEADY_HAND_BONUS_CS = 1; // hit window ± this much wider…
export const STEADY_HAND_HITS = 20; // …for this many hits (per pick)
export const STEADY_HAND_MAX_STACKS = 3;
export const LONG_SHIELD_BONUS_MS = 5000;
export const LONG_DOUBLE_BONUS_MS = 5000;
export const PERFECT_CHAIN_EVERY = 5; // every 5th PERFECT in a row…
export const PERFECT_CHAIN_POINTS = 10; // …earns this many flat points
export const SLOW_CREEP_BOSSES = 1; // the next boss defeat doesn't raise the tempo
export const HEART_PRICE_TEMPO = 1; // +1 life costs this many tempo levels
export const EXTRA_TIME_MS = 5000; // more time to beat each mini-boss

const ms = (n) => `${n / 1000}s`;

export const PERKS = [
  {
    id: 'steadyHand', name: 'Steady Hand', emoji: '🎯', maxStacks: STEADY_HAND_MAX_STACKS,
    description: `Hit window ${STEADY_HAND_BONUS_CS} cs (${STEADY_HAND_BONUS_CS * 10} ms) wider each side for your next ${STEADY_HAND_HITS} hits`,
  },
  {
    id: 'extraPocket', name: 'Extra Pocket', emoji: '🎒', maxStacks: 1,
    description: 'One more power-up slot (use it with key 3)',
  },
  {
    id: 'longShield', name: 'Long Shield', emoji: '🛡️', maxStacks: 1,
    description: `Shield lasts ${ms(LONG_SHIELD_BONUS_MS)} longer`,
  },
  {
    id: 'longDouble', name: 'Long Double', emoji: '⚡', maxStacks: 1,
    description: `2× Points lasts ${ms(LONG_DOUBLE_BONUS_MS)} longer`,
  },
  {
    id: 'perfectChain', name: 'Perfect Chain', emoji: '🔗', maxStacks: 1,
    description: `+${PERFECT_CHAIN_POINTS} points for every ${PERFECT_CHAIN_EVERY} PERFECTs in a row`,
  },
  {
    id: 'secondChance', name: 'Second Chance', emoji: '💫', maxStacks: 1,
    description: 'Your first missed press in each mini-boss fight costs no life',
  },
  {
    id: 'slowCreep', name: 'Slow Creep', emoji: '🐢', maxStacks: 1,
    description: SLOW_CREEP_BOSSES === 1
      ? 'Your next boss defeat doesn\'t raise the tempo'
      : `Your next ${SLOW_CREEP_BOSSES} boss defeats don't raise the tempo`,
  },
  {
    id: 'heartAtPrice', name: 'Heart at a Price', emoji: '💔', maxStacks: 1,
    description: `+1 life now, but the tempo rises ${HEART_PRICE_TEMPO} level (narrower window)`,
  },
  {
    id: 'extraTime', name: 'Extra Time', emoji: '⏳', maxStacks: 1,
    description: `${ms(EXTRA_TIME_MS)} more to beat each mini-boss`,
  },
];

export const getPerk = (id) => PERKS.find((p) => p.id === id);

// How many times the run owns `id` (0 = not owned). `owned` is { id: count }.
export const perkCount = (owned, id) => owned[id] || 0;

// Up to `size` distinct perk ids the player can still take (owned perks
// only while they are below their maxStacks), in random order from `rand`
// (a Math.random-like function, so tests can seed it). Fewer than `size`
// when fewer are left; [] when none are.
export function drawPerkDraft(owned, rand = Math.random, size = PERK_DRAFT_SIZE) {
  const pool = PERKS.filter((p) => perkCount(owned, p.id) < p.maxStacks).map((p) => p.id);
  const picked = [];
  while (picked.length < size && pool.length > 0) {
    picked.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  }
  return picked;
}

// The state changes for picking `id`: the perk is owned (once more), plus
// any effect that happens at once. Ongoing effects are read where they
// apply (journeyPress, journeyMiss, activatePowerUp, spawnBoss, defeatBoss).
export function applyPerkPick(state, id) {
  const patch = { perks: { ...state.perks, [id]: perkCount(state.perks, id) + 1 } };
  switch (id) {
    case 'steadyHand':
      patch.steadyHandHits = state.steadyHandHits + STEADY_HAND_HITS;
      break;
    case 'extraPocket':
      patch.powerUpSlots = [...state.powerUpSlots, null];
      break;
    case 'slowCreep':
      patch.tempoHolds = state.tempoHolds + SLOW_CREEP_BOSSES;
      break;
    case 'heartAtPrice':
      patch.lives = state.lives + 1;
      patch.tempoLevel = Math.min(state.tempoLevel + HEART_PRICE_TEMPO, getMaxTempoLevel(state.difficulty));
      break;
    default:
  }
  return patch;
}

// Hit window (cs) after perks, from the tempo's window `baseCs`.
export function perkToleranceCs(baseCs, state) {
  return state.steadyHandHits > 0 ? baseCs + STEADY_HAND_BONUS_CS : baseCs;
}

// How long a used power-up runs, after perks.
export function perkPowerUpDurationMs(powerUp, owned) {
  if (powerUp.id === 'shield' && perkCount(owned, 'longShield')) return powerUp.duration + LONG_SHIELD_BONUS_MS;
  if (powerUp.id === 'doublePoints' && perkCount(owned, 'longDouble')) return powerUp.duration + LONG_DOUBLE_BONUS_MS;
  return powerUp.duration;
}

// Flat Perfect Chain points earned by a hit that left the perfect streak
// at `perfectStreak` (0 for a non-perfect hit).
export function perfectChainPoints(owned, perfectStreak) {
  if (!perkCount(owned, 'perfectChain') || perfectStreak === 0) return 0;
  return perfectStreak % PERFECT_CHAIN_EVERY === 0 ? PERFECT_CHAIN_POINTS : 0;
}

export function perkBossTimeBonusMs(owned) {
  return perkCount(owned, 'extraTime') ? EXTRA_TIME_MS : 0;
}
