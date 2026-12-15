# ⚔️ Journey Mode — Developer Deep-Dive

Journey Mode is an endurance gauntlet layered on top of the core timer mechanic. The player starts with **5 lives**, a nonstop timer, and three difficulty tiers. Mini-bosses spawn every 15 seconds with progressive difficulty, floating power-up orbs drift across the screen, and three run objectives track your progress. The final score is efficiency-weighted.

This document is the single source of truth for every Journey Mode constant, formula, and code path. All references point to the actual source files — search for the quoted strings or line ranges to jump straight into the code.

---

## Table of Contents

- [Difficulty Tiers](#-difficulty-tiers)
- [Lives System](#-lives-system)
- [Hitting the Timer](#-hitting-the-timer)
- [Multiplier](#-multiplier)
- [Floating Targets (Power-ups)](#-floating-targets-power-ups)
- [Boss System](#-boss-system)
- [Run Objectives](#-run-objectives)
- [Efficiency & Final Score](#-efficiency--final-score)
- [Game Loop Internals](#-game-loop-internals)
- [State Shape (useJourneyStore)](#-state-shape-usejourneystore)
- [Tuning Cheat Sheet](#-tuning-cheat-sheet)

---

## 🎚️ Difficulty Tiers

Selected before the run starts. Determines how close to `:00` a hit must be.

| Difficulty | Tolerance (centiseconds) | Human-readable | Check | Score multiplier |
|---|---|---|---|---|
| 🌿 **Easy** | ±10 cs | ±0.1 s | `cs <= 10 \|\| cs >= 90` | ×1 |
| ⚔️ **Normal** (default) | ±5 cs | ±0.05 s | `cs <= 5 \|\| cs >= 95` | ×1.5 |
| 💀 **Insanity** | 0 cs | Exact `:00` only | `cs === 0` | ×2 |

**Code ref:** `src/game/judge.js` → `JOURNEY_TOLERANCE_CS`, `DIFFICULTY_SCORE_MULTIPLIERS`

The difficulty picker UI lives in `src/components/JourneyMode/DifficultySelect.js`.

---

## ❤️ Lives System

| Property | Value |
|---|---|
| Starting lives | **5** |
| Max lives | **5** (no way to gain extra) |

**Life is lost when:**

1. **Hard miss** — player taps HIT but centiseconds are outside tolerance.
2. **Inactivity** — 5 seconds of game time pass without any hit (time paused doesn't count; switching tabs pauses the run).

On life loss, the multiplier resets to 1×, `perfectStreak`, `consecutivePerfects`, and `hitsWithoutMiss` all reset to 0.

When lives reach **0**, the journey ends immediately via `endJourney()`.

**Shield exception:** If the 🛡️ Shield power-up is active, one hit that would cost a life is absorbed instead. The shield is consumed and no life is lost. The shield absorbs *both* hard misses and inactivity penalties.

**Code ref:** `src/stores/useJourneyStore.js` → `journeyMiss()`

```js
journeyMiss: () => {
  const { lives, shieldActive, activePowerUp, powerUpEndMs } = get();
  const shieldUp = shieldActive || (activePowerUp === 'shield' && now < powerUpEndMs);

  if (shieldUp) {
    // shield absorbed the hit
    set({ shieldActive: false, activePowerUp: null, powerUpEndMs: 0 });
    return { shielded: true, livesRemaining: lives };
  }

  const newLives = lives - 1;
  set({ lives: newLives, currentMultiplier: 1, perfectStreak: 0, ... });
  return { shielded: false, livesRemaining: newLives };
}
```

---

## 🎯 Hitting the Timer

When the player presses **HIT!**, the current `elapsedMs` is read from `useTimerStore` and converted to centiseconds:

```js
const cs = Math.floor(currentMs / 10) % 100;
```

Then the tolerance is checked:

| Outcome | Condition | Result |
|---|---|---|
| **Perfect** | `cs === 0` | `journeyPress(ms)` → hit — full points + multiplier bump |
| **Near hit** | `cs <= tolerance \|\| cs >= (100 - tolerance)` | `journeyPress(ms)` → hit — full points, no multiplier bump |
| **Hard miss** | Otherwise | `journeyMiss()` — lose life or shield |

**Code ref:** `src/components/JourneyMode/useJourneyGame.js` → `handleHit()`

---

## ⚡ Multiplier

| Property | Value |
|---|---|
| Starting value | **1×** |
| Perfect hit bump | **+0.5×** |
| Near hit bump | **0** (no change) |
| Maximum | **5×** |
| Boss defeat bonus | **+1×** (capped at 5×) |
| Decay | Resets to **1×** on a hit that comes **1.5 s** or more after the previous hit (decided at hit time in `src/game/judge.js`) |
| Miss reset | Resets to **1×** on any life loss |

Points per hit: `1 × currentMultiplier × pointMultiplier`

Where `pointMultiplier` is **2** when the ⚡ 2× Points power-up is active, otherwise **1**.

**Code ref:** `src/game/judge.js` → `judgePress()`, applied by `journeyPress()` in `src/stores/useJourneyStore.js`

```js
const points = 1 * state.currentMultiplier * pointMult;
let newMultiplier = state.currentMultiplier;
if (isPerfect) {
  newMultiplier = Math.min(state.currentMultiplier + 0.5, 5);
}
```

---

## 🔮 Floating Targets (Power-ups)

Glowing orbs drift on the left or right edge of the screen. Tap one to attempt collection.

### Spawn Rules

| Property | Value |
|---|---|
| Spawn interval | **8 – 12 seconds** (`8000 + Math.random() * 4000` ms) |
| Max simultaneous targets | **2** |
| Expiry time | **6 seconds** after spawn |
| Spawn position | Random side (`left` / `right`), random Y between 20–70% |

**Code ref:** `src/components/JourneyMode/useJourneyGame.js` → target spawn `useEffect`; `src/stores/useJourneyStore.js` → `spawnFloatingTarget()`

### Collection

When the player taps a floating orb, the current centiseconds are checked with a **fixed ±0.1 s tolerance** (regardless of difficulty):

```js
const cs = Math.floor(elapsedMs / 10) % 100;
const success = cs <= 10 || cs >= 90;
```

- **Success** → power-up activates, orb disappears.
- **Failure** → orb disappears, no power-up.

**Code ref:** `src/stores/useJourneyStore.js` → `collectTarget()`

### Power-up Types

| ID | Name | Emoji | Duration | Effect |
|---|---|---|---|---|
| `doublePoints` | 2× Points | ⚡ | **10 s** | All hit points doubled |
| `shield` | Shield | 🛡️ | **15 s** | Absorbs one miss (life saved) |

Only **one** power-up can be active at a time. Collecting a new one replaces the current one. Each successful collection also increments the `powerUpsCollected` counter used by run objectives.

**Code ref:** `src/stores/useJourneyStore.js` → `POWERUPS` array (top of file)

```js
const POWERUPS = [
  { id: 'doublePoints', name: '2× Points', emoji: '⚡', duration: 10000, color: '#fbbf24' },
  { id: 'shield',       name: 'Shield',    emoji: '🛡️', duration: 15000, color: '#3b82f6' },
];
```

---

## 👁️ Boss System

### Spawn Timing

Bosses spawn every **15 seconds**. The first boss appears at **t = 15 s** after the journey starts. After each boss is defeated, the next spawns **15 seconds** later.

### Mini-Boss Types

| Boss | Emoji | Objective | Base Req | Available From |
|---|---|---|---|---|
| **The Sentinel** | 👁️ | `chainHit` — 3 consecutive ANY successful hits (uses current mode tolerance) | **3** | 15 s |
| **Stone Golem** | 🗿 | `chainHit` — 6 consecutive ANY successful hits | **6** | 60 s |
| **Bucky** | 🦌 | `orbCollect` — Click 4 spawning orbs | **4** | 15 s |
| **Chrono Dragon** | 🐉 | `orbCollect` — Click 8 spawning orbs (spawn/fade 30% faster) | **8** | 60 s |

Sentinel & Bucky available from t=15s. Stone Golem & Chrono Dragon unlock at t=60s. Requirements ramp +1 every 90s after 150s.

### Phase-based Unlocking

| Time Window | Available Bosses |
|---|---|
| **15 – 60 s** | Sentinel, Bucky |
| **60 – 150 s** | All 4 bosses |
| **150 s+** | All 4 bosses, requirements ramp |

### Progressive Difficulty Ramp

After the run reaches **150 s**, boss requirements increase by +1, then +1 more every 90 s:

```
ramp = survivedSeconds >= 150 ? Math.floor((survivedSeconds - 150) / 90) + 1 : 0
requirement = baseRequirement + ramp
```

Example for Sentinel (base 3): 0–149 s → 3, 150–239 s → 4, 240–329 s → 5, …

### Objective Mechanics

| Objective | Tracked by | Reset behaviour |
|---|---|---|
| `chainHit` | `hitsWithoutMiss` | Resets to 0 on any miss; resets on boss spawn |
| `orbCollect` | `bossProgress` (orb clicks) | Resets on boss spawn; each clicked orb increments by 1 |

### Orb-Click Bosses (Bucky & Chrono Dragon)

When an `orbCollect` boss is active, glowing orbs spawn at random positions on the play area. Click an orb to score one point of boss progress.

| Property | Bucky | Chrono Dragon |
|---|---|---|
| Spawn interval | **2 000 ms** | **1 400 ms** (30% faster) |
| Orb lifespan | **3 000 ms** | **2 100 ms** (30% faster) |

### Boss Defeat Rewards

When `progress >= requirement`:

| Reward | Value |
|---|---|
| Journey score bonus | **+50** |
| Multiplier boost | `min(currentMultiplier + 1, 5)` |

The boss defeat animation plays for **2 seconds** (confetti + spin-away), after which the boss clears and the next spawn timer starts.

**Code ref:** `src/stores/useJourneyStore.js` → `MINI_BOSSES`, `spawnBoss()`, `checkBossProgress()`, `clickBossOrb()`, `defeatBoss()`

### Special Bosses

Each objective unlocks one specific special boss (queued). The boss is offered only after total playtime > 60 s AND > 30 s since the last special boss was defeated.

| Objective | Special Boss | Effect |
|---|---|---|
| 20 Power-ups | **Phantom Lord** 👻 | Psychedelic background, hit .5 marks |
| 30 Hits | **Lich King** 💀 | Scary distortion, 10 hits in a row |
| 4 Mini-bosses | **Soul Reaper** ☠️ | Floating reaper orbs to destroy or lose life |

You can accept up to **3** per run. **Accept** = ×3 multiplier for 60 s (big risk/reward). **Decline** = continue normally.

Special boss state is tracked in `useJourneyStore`: `completedObjectives`, `pendingSpecialBosses`, `specialBossOffer`, `currentSpecialBoss`, `lastSpecialBossDefeatedTime`, `specialBossMultiplierEndMs`, `specialBossesAccepted`.

**Code ref:** `src/stores/useJourneyStore.js` → `SPECIAL_BOSSES`, `checkObjectiveCompletion()`, `tryOfferSpecialBoss()`, `acceptSpecialBoss()`, `declineSpecialBoss()`

---

## 🎯 Run Objectives

Three run-wide objectives replace the old soul system. Progress bars are shown at the bottom of the Journey UI.

| Objective | Target | Emoji |
|---|---|---|
| Collect power-ups | **20** | 🔮 |
| Land successful hits | **30** | 🎯 |
| Defeat mini-bosses | **4** | ⚔️ |

Each completed objective contributes **+50** to the final score calculation (max **+150** for all three). Partial progress contributes proportionally.

**Code ref:** `src/stores/useJourneyStore.js` → `OBJECTIVES`

---

## 🏆 Efficiency & Final Score

When all lives are lost (or the journey ends), `endJourney(elapsedMs)` computes:

```
totalSeconds    = max((elapsedMs - journeyStartMs) / 1000, 0.1)
efficiency      = totalHits / totalSeconds
objectiveBonus  = (powerUpProgress% + hitsProgress% + bossProgress%) / 3 × 150
finalScore      = round((journeyScore + objectiveBonus) × max(efficiency, 0.01) × difficultyMultiplier × 100) / 100
                  (journeyScore already includes +50 per defeated boss; difficultyMultiplier is 1 / 1.5 / 2)
```

### Breakdown

| Term | Meaning |
|---|---|
| `journeyScore` | Sum of all hit points (including power-up multiplied hits) |
| `difficultyMultiplier` | 1 / 1.5 / 2 for Easy / Normal / Insanity (the boss +50 is already in `journeyScore`) |
| `objectiveBonus` | Up to **150** bonus points for completing the 3 run objectives |
| `efficiency` | Hits per second — rewards fast, consistent play |
| `max(efficiency, 0.01)` | Floor to prevent zero-score edge case |

### Leaderboard Submission

On submit, `bestStreak` is set to `bossesDefeated` (not the hit streak), so the leaderboard shows boss kills alongside the score.

**Code ref:** `src/stores/useJourneyStore.js` → `endJourney()`; `src/components/App/App.js` → `handleChallengeSuccess()`

---

## ⚙️ Game Loop Internals

The Journey game loop runs as a **250 ms `setInterval`** in `useJourneyGame.js`. It does nothing while the game clock is stopped (paused):

```
Every 250 ms:
├── Read useTimerStore.elapsedMs & useJourneyStore state
├── Check inactivity (>= 5000 ms since last hit AND last penalty)
│   ├── journeyMiss() → shield absorb or lose life
│   └── If lives <= 0 → endJourney()
├── Show multiplier decay on the HUD (>= 1500 ms since last hit; the judge decides it at hit time)
│   └── Reset multiplier to 1×
├── Check boss spawn (Date.now() >= bossSpawnTime, no current boss)
│   └── spawnBoss(elapsedMs) — picks boss by survived time, ramps requirement
├── Remove expired floating targets
└── Check power-up expiry (Date.now() >= powerUpEndMs)
    └── Clear activePowerUp
```

**Floating target spawning** runs in a separate `useEffect` with recursive `setTimeout`:

```
Schedule next spawn in 8000 + random(4000) ms
└── spawnFloatingTarget() if journeyActive
    └── Schedule next spawn (recursive)
```

**Code ref:** `src/components/JourneyMode/useJourneyGame.js` → two `useEffect` hooks (game loop interval, target spawn timeout)

### Pause

The run is **frozen** while the player has paused it (Pause button, **P**, or the tab was hidden) or the special-boss offer is open:

- the game clock stops (`useTimerStore.pauseClock()`), so hits, inactivity and life loss stop with it, and presses are ignored;
- `pausedAt` records when; on resume `settleWallClock()` moves every `Date.now()` timestamp (boss spawn, power-up end, special-boss end, orb spawn/expiry times, last special-boss time) forward by the time spent frozen, so they have exactly as long left as before;
- the power-up spawn countdown is stopped and resumed with the time it had left.

A hidden tab leaves the run paused until the player presses Resume or P. **End Run** pauses, asks for confirmation, then ends the run through the same path as losing the last life (`endJourney()`), so the end screen, local best and Submit treat it like any other finished run. Not frozen: the 2 s boss-defeat animation.

**Code ref:** `src/components/JourneyMode/useJourneyPause.js`; `src/stores/useJourneyStore.js` → `holdWallClock()`, `settleWallClock()`, `releaseWallClock()`

---

## 🗃️ State Shape (useJourneyStore)

Full initial state from `src/stores/useJourneyStore.js`:

```js
{
  lives: 5,
  difficulty: 'normal',
  journeyActive: false,
  journeyEnded: false,
  journeyStartMs: 0,
  lastHitElapsedMs: 0,
  currentMultiplier: 1,
  perfectStreak: 0,
  totalHits: 0,
  journeyScore: 0,
  currentBoss: null,
  bossProgress: 0,
  bossesDefeated: 0,
  bossSpawnTime: 0,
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
  activePowerUp: null,
  powerUpEndMs: 0,
  shieldActive: false,
  difficultySelected: false,
  finalScore: 0,
  efficiency: 0,
  totalSeconds: 0,
  lastInactivityPenaltyMs: 0,
  // Special boss system
  completedObjectives: {},
  pendingSpecialBosses: [],
  specialBossOffer: null,
  currentSpecialBoss: null,
  lastSpecialBossDefeatedTime: 0,
  specialBossMultiplierEndMs: 0,
  specialBossesAccepted: 0,
}
```

### Store Actions

| Action | Purpose |
|---|---|
| `setDifficulty(d)` | Set difficulty before starting |
| `startJourney(ms)` | Reset state, mark active, set first boss spawn (15 s) |
| `journeyPress(ms)` | Judge a HIT press (one per window) and apply it: points, multiplier/streak, boss progress, lives on a miss |
| `journeyMiss()` | Handle miss — shield check, life deduction |
| `endJourney(ms)` | Compute final score with objective bonuses, mark ended |
| `spawnBoss(elapsedMs)` | Pick mini-boss by survived time, apply difficulty ramp |
| `checkBossProgress()` | Evaluate boss objective progress for chainHit bosses; returns the boss if defeated |
| `defeatBoss()` | Apply boss rewards, schedule next spawn (15 s) |
| `spawnBossOrb()` | Add a clickable boss orb for orbCollect bosses |
| `clickBossOrb(id)` | Handle boss orb click, increment progress |
| `removeExpiredBossOrbs()` | GC expired boss orbs |
| `spawnFloatingTarget()` | Add a floating orb (if < 2 exist) |
| `collectTarget(id, ms)` | Attempt power-up collection, increment counters |
| `removeExpiredTargets()` | GC expired floating targets |
| `checkObjectiveCompletion(id)` | Check if objective completed, queue special boss |
| `tryOfferSpecialBoss(totalSecs)` | Show special boss offer if timing conditions met |
| `acceptSpecialBoss()` | Accept offer → ×3 multiplier for 60 s + visual effects |
| `declineSpecialBoss()` | Decline offer → continue normally |
| `resetJourney()` | Full state reset |

---

## 🔧 Tuning Cheat Sheet

Quick-reference for every constant you'd want to tweak:

| What | File | Location | Default |
|---|---|---|---|
| Starting lives | `useJourneyStore.js` | `STARTING_LIVES` | `5` |
| Default difficulty | `useJourneyStore.js` | `INITIAL_STATE.difficulty` | `'normal'` |
| Easy tolerance | `src/game/judge.js` | `JOURNEY_TOLERANCE_CS.easy` | `10` cs |
| Normal tolerance | `src/game/judge.js` | `JOURNEY_TOLERANCE_CS.normal` | `5` cs |
| Insanity tolerance | `src/game/judge.js` | `JOURNEY_TOLERANCE_CS.insanity` | `0` cs |
| Multiplier step | `src/game/judge.js` | `MULTIPLIER_STEP` | `+0.5` |
| Multiplier cap | `src/game/judge.js` | `MAX_MULTIPLIER` | `5` |
| Multiplier decay time | `src/game/judge.js` | `DECAY_AFTER_MS` | `1500` ms |
| Inactivity penalty time | `useJourneyStore.js` | `INACTIVITY_PENALTY_MS` | `5000` ms |
| Game loop tick rate | `useJourneyGame.js` | `setInterval` | `250` ms |
| Boss spawn delay | `useJourneyStore.js` | `BOSS_SPAWN_DELAY_MS` | `15 000` ms |
| Boss difficulty ramp | `useJourneyStore.js` | `spawnBoss()` | `+1 every 90 s after 150 s` |
| Sentinel base requirement | `useJourneyStore.js` | `MINI_BOSSES[0].baseRequirement` | `3` hits |
| Bucky base requirement | `useJourneyStore.js` | `MINI_BOSSES[1].baseRequirement` | `4` orbs |
| Stone Golem base requirement | `useJourneyStore.js` | `MINI_BOSSES[2].baseRequirement` | `6` hits |
| Chrono Dragon base requirement | `useJourneyStore.js` | `MINI_BOSSES[3].baseRequirement` | `8` orbs |
| Sentinel / Bucky unlock | `useJourneyStore.js` | `MINI_BOSSES[0-1].minTime` | `15` s |
| Stone Golem / Chrono Dragon unlock | `useJourneyStore.js` | `MINI_BOSSES[2-3].minTime` | `60` s |
| Boss defeat score bonus | `useJourneyStore.js` | `defeatBoss()` | `+50` |
| Boss defeat mult bonus | `useJourneyStore.js` | `defeatBoss()` | `+1` (max 5) |
| Boss defeat anim duration | `useJourneyStore.js` | `defeatBoss()` setTimeout | `2000` ms |
| Objective: Power-ups | `useJourneyStore.js` | `OBJECTIVES[0].target` | `20` |
| Objective: Hits | `useJourneyStore.js` | `OBJECTIVES[1].target` | `30` |
| Objective: Bosses | `useJourneyStore.js` | `OBJECTIVES[2].target` | `4` |
| Max objective bonus | `useJourneyStore.js` | `endJourney()` | `150` pts |
| Target spawn interval | `useJourneyGame.js` | Target spawn `useEffect` | `8 000 – 12 000` ms |
| Max floating targets | `useJourneyStore.js` | `spawnFloatingTarget()` | `2` |
| Target expiry | `useJourneyStore.js` | `spawnFloatingTarget()` | `6000` ms |
| Target collect tolerance | `useJourneyStore.js` | `POWERUP_COLLECT_TOLERANCE_CS` | `10` cs (`cs <= 10 \|\| cs >= 90`) |
| 2× Points duration | `useJourneyStore.js` | `POWERUPS[0].duration` | `10 000` ms |
| Shield duration | `useJourneyStore.js` | `POWERUPS[1].duration` | `15 000` ms |
| Special boss ×3 / duration | `useJourneyStore.js` | `SPECIAL_BOSS_POINT_FACTOR` / `SPECIAL_BOSS_DURATION_MS` | `3` / `60 000` ms |
| Lich King streak | `useJourneyStore.js` | `LICH_KING_STREAK` | `10` hits |
| Efficiency floor | `src/game/judge.js` | `journeyFinalScore()` | `0.01` |
| Boss bonus | `useJourneyStore.js` | `defeatBoss()` | `+50` per boss (counted once) |

---

*The in-game rules panel (`JourneyRulesPanel.js`) reads these constants directly, and `src/components/RulesPanel/rulesPanels.test.js` checks that it does.*
