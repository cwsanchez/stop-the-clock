# ⚔️ Journey Mode — Developer Deep-Dive

Journey Mode is a gauntlet layered on top of the core timer mechanic. The player starts with **5 lives**, a nonstop timer, and three difficulty tiers. Mini-bosses spawn 15 seconds apart and must be beaten within a time limit; every boss defeated raises the **tempo**, which narrows the hit window. Floating power-up orbs drift across the screen, and three run objectives track your progress. The final score is efficiency-weighted, and the end screen shows it step by step.

Every run escalates and ends: a seeded "steady average player" (timing SD 20 ms) lasts a median of about **4 minutes on Normal** and **6 minutes on Easy**, and even a near-perfect player (SD 5 ms) about **10 minutes** (see [Tempo](#-tempo-escalation)).

A roguelite **perk draft** between bosses is planned for Milestone 5c and is not in the game yet; the hit window (`getJourneyTolerance`), lives (`STARTING_LIVES` / `journeyMiss()`) and power-up effects (`POWERUPS`, `activatePowerUp()`) are the hooks it would modify.

This document is the single source of truth for every Journey Mode constant, formula, and code path. All references point to the actual source files — search for the quoted strings or line ranges to jump straight into the code.

---

## Table of Contents

- [Difficulty Tiers](#-difficulty-tiers)
- [Lives System](#-lives-system)
- [Tempo Escalation](#-tempo-escalation)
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

Selected before the run starts. Determines how close to `:00` a hit must be at the start of the run (tempo 0); the window then narrows with every boss defeated.

| Difficulty | Starting tolerance | Human-readable | Narrows to | Score multiplier |
|---|---|---|---|---|
| 🌿 **Easy** | ±10 cs | ±0.1 s | ±2 cs, 0.5 cs per boss | ×1 |
| ⚔️ **Normal** (default) | ±5 cs | ±0.05 s | ±2 cs, 0.2 cs per boss | ×1.5 |
| 💀 **Insanity** | 0 cs | Exact `:00` only | (already exact; no tempo) | ×2 |

**Code ref:** `src/game/judge.js` → `TEMPO_TOLERANCE_CS`, `JOURNEY_TOLERANCE_CS` (its column 0), `DIFFICULTY_SCORE_MULTIPLIERS`

The difficulty picker UI lives in `src/components/JourneyMode/DifficultySelect.js`.

---

## ❤️ Lives System

| Property | Value |
|---|---|
| Starting lives | **5** |
| Max lives | **5** (no way to gain extra) |

**Life is lost when:**

1. **Hard miss** — player taps HIT (or a power-up / boss orb) outside the current hit window.
2. **Inactivity** — 5 seconds of game time pass without any hit (time paused doesn't count; switching tabs pauses the run).
3. **A boss escapes** — a mini-boss's time limit runs out before it is beaten, or an accepted special boss's 60 s run out before it is beaten.
4. **Reaper orbs slip away** — during the Soul Reaper, any number of reaper orbs expiring in the same tick cost one life.

Every one of these goes through `journeyMiss()`, so the shield blocks each of them the same way, and each shows the red life-lost flash, clock shake and sound (or the blue shield flash and sound). With reduced motion only the sound and the lives display change.

On life loss, the multiplier resets to 1×, `perfectStreak`, `consecutivePerfects`, and `hitsWithoutMiss` all reset to 0.

When lives reach **0**, the journey ends immediately via `endJourney()`.

**Shield exception:** If a 🛡️ Shield the player has used is still running, one hit that would cost a life is absorbed instead. The shield is consumed and no life is lost. The shield absorbs any of the four causes above.

**Code ref:** `src/stores/useJourneyStore.js` → `journeyMiss()`

```js
journeyMiss: () => {
  const state = get();
  if (isEffectOn(state, 'shield')) {
    // shield absorbed the hit
    set({ powerUpEndsAt: { ...state.powerUpEndsAt, shield: 0 } });
    return { shielded: true, livesRemaining: state.lives };
  }

  const newLives = lives - 1;
  set({ lives: newLives, currentMultiplier: 1, perfectStreak: 0, ... });
  return { shielded: false, livesRemaining: newLives };
}
```

---

## 🥁 Tempo Escalation

Every **mini-boss defeated** raises `tempoLevel` by one (a boss that escapes does not). Each level narrows the hit window, read from one table:

```js
// src/game/judge.js
export const TEMPO_TOLERANCE_CS = {
  easy: [10, 9.5, 9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5, 4.5, 4, 3.5, 3, 2.5, 2],
  normal: [5, 4.8, 4.6, 4.4, 4.2, 4, 3.8, 3.6, 3.4, 3.2, 3, 2.8, 2.6, 2.4, 2.2, 2],
  insanity: [0],
};
```

Past the last column the window keeps narrowing, more gently, so even a near-perfect player's run ends:

```js
export const POST_CAP_STEP_CS = 0.2;                               // per boss after the table
export const MIN_TOLERANCE_CS = { easy: 0.5, normal: 0.5, insanity: 0 }; // the floor
```

Normal goes 2 → 1.8 → … → 0.6 → 0.5 cs (level 23 is the floor, ±5 ms around the target centisecond); Easy reaches the same floor at level 24. Insanity is exact from the start. `getJourneyTolerance(difficulty, tempoLevel)` reads table + post-cap; `getMaxTempoLevel()` counts both, so the HUD's `Tempo N/max · ±window` and the rules panel's range stay truthful.

**Why a narrowing window** (rather than a faster clock or a moving target): it is one number in the pure judge, so it is deterministic and easy to simulate; it doesn't touch the shared timer, pause or display; and it makes a measurable difference to how often a given player misses. A moving target (e.g. `:37`) is not harder once learned, and a faster clock would change the clock every mode shares.

The values are fractional centiseconds: `classifyPress()` works in milliseconds (a tolerance of N cs is the range `[-10N, 10N + 10)` ms around the target), which judges whole-cs tolerances exactly as before. With whole steps Normal would only have four real levels; with 0.2 cs steps, every boss is a real step.

**Run length** (`src/stores/journeySim.test.js`: 41 seeded runs through the real store, a player pressing once a second with normally distributed timing error, clicking boss and power-up orbs, using stored power-ups at once, declining special bosses):

| Player timing SD | Normal median | Easy median |
|---|---|---|
| **5 ms (the "elite player")** | **581 s** (518–688) | **615 s** (557–737) |
| 5 ms, without the post-cap ramp (5a) | never ends (30 min cap) | never ends |
| 10 ms | 469 s | 501 s |
| 15 ms | 352 s | 417 s |
| **20 ms (the "steady average player")** | **246 s** (145–329) | **366 s** (312–421) |
| 25 ms | 147 s | 316 s |
| 30 ms | 83 s | 284 s |

The tests assert the steady Normal median is within 180–360 s, the elite Normal median within about 10 minutes (≤ 660 s), and that every run ends. (The steady numbers moved from 221 s / 362 s in 5a because power-ups are now stored and a 2× no longer cancels a running Shield.) Run `SIM_REPORT=1 CI=true npx react-scripts test src/stores/journeySim` to print the numbers.

---

## 🎯 Hitting the Timer

Every timed press goes through `journeyPress(ms, aim)`: the **HIT!** button (`aim` = null) and taps on power-up orbs and boss orbs (`aim` = `{ type: 'powerUp' | 'bossOrb', id }`). An orb tap is a HIT press aimed at the orb. The press is judged by `judgePress()` at the exact moment of input (`getElapsedNow()`), with the current tempo's window:

Each hit also gets a cosmetic **tier**, shown under the clock with its offset (`GREAT · 12ms early`) and its own sound: **PERFECT** is the target centisecond, **GREAT** is within `HIT_TIER_GREAT_FRACTION` (half) of the window's reach, **GOOD** is the rest of the window (`getHitTier()` in `src/game/judge.js`). Tiers never change the score. PERFECT's tone climbs a semitone per perfect in a row (capped at `HIT_PITCH_STREAK_CAP` = 8 in `useSound.js`).

| Outcome | Condition | Result |
|---|---|---|
| **Perfect** | in the target centisecond (`[0, 10)` ms from `:00`) | hit — points + multiplier bump; the aimed orb (if any) is taken |
| **Near hit** | inside the window (`[-10N, 10N + 10)` ms) | hit — points, no multiplier bump; the aimed orb is taken |
| **Hard miss** | otherwise | `journeyMiss()` — lose life or shield; the orb stays |
| **Ignored** | same `:00` window as the last judged press | nothing; but an aimed press still inside the window takes its orb if that window was a hit |

So "HIT then tap the orb" and "tap the orb as the hit" both work, and a second never counts twice.

**Code ref:** `src/stores/useJourneyStore.js` → `journeyPress()`, `takeAim()`; `src/game/judge.js` → `judgePress()`, `classifyPress()`; `src/components/JourneyMode/useJourneyGame.js` → `press()`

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

Where `pointMultiplier` is **2** while a used ⚡ 2× Points is running, otherwise **1** (×3 more during a special boss's bonus).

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
| Spawn interval | **8 – 12 seconds** (`POWERUP_SPAWN_MIN_MS` + up to `POWERUP_SPAWN_JITTER_MS`) |
| Max simultaneous targets | **2** |
| Expiry time | **6 seconds** after spawn |
| Spawn position | Random side (`left` / `right`), random Y between 20–70% |

**Code ref:** `src/stores/useJourneyStore.js` → `tick()` (spawns when `Date.now() >= nextPowerUpAt`), `spawnFloatingTarget()`

### Collection

Tapping an orb is a HIT press aimed at it (see [Hitting the Timer](#-hitting-the-timer)), judged with the current hit window:

- **On `:00`** → the power-up goes into the first free **slot** (it does not fire yet), the orb disappears, and the tap is that second's hit (points, multiplier, boss progress, Hits objective). With both slots full the orb is not collected and stays; the tap is still the hit.
- **Off `:00`** → a miss (life or shield); the orb stays until it expires.

Collecting no longer competes with hitting: before, the collect click was a separate ±0.1 s check that was not a hit.

**Code ref:** `src/stores/useJourneyStore.js` → `journeyPress()`, `takeAim()`

### Power-up Types

| ID | Name | Emoji | Duration | Effect |
|---|---|---|---|---|
| `doublePoints` | 2× Points | ⚡ | **10 s** | All hit points doubled |
| `shield` | Shield | 🛡️ | **15 s** | Absorbs one miss (life saved) |

### Inventory

There are **2** slots (`POWERUP_SLOTS`), shown as buttons in the HUD with the emoji and key hint. **Tap a slot or press 1 / 2** to use it (`activatePowerUp(slot)`); Space / Enter stay HIT. Using a slot is not a press: the judge never sees it, so it is never a hit or a miss and doesn't use up the second's window.

- 2× and Shield are **independent** effects (`powerUpEndsAt[id]`): using one never cancels the other.
- A 2× used while one is running restarts its 10 s (no stacking).
- A Shield can't be used while one is up; the slot stays filled.
- Slots can't be used while the run is frozen (paused / offer open), and effects don't run down then. Slots and effects are cleared when the run ends or resets.

Each collected orb (stored in a slot) increments `powerUpsCollected`, used by the Power-ups objective; using it does not.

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

The first boss appears at **t = 15 s** after the journey starts. After each boss is defeated or escapes, the next spawns **15 seconds** later.

### Time Limit

Every mini-boss must be beaten before its timer runs out (shown on the boss card as `⏱ Ns`):

```
timeLimit = requirement × (1 s for chain bosses | orbSpawnInterval for orb bosses) + BOSS_TIME_SLACK_MS (10 s)
```

Sentinel (3): 13 s · Bucky (4): 18 s · Stone Golem (6): 16 s · Chrono Dragon (8): 21.2 s, longer as the requirement ramps. If the timer runs out, the boss **escapes**: `tick()` reports `bossEscaped`, the run loses a life through `journeyMiss()` (the shield blocks it) with the life-lost flash and sound, an "escaped!" banner shows, and the next boss comes 15 s later. An escape does not raise the tempo. The deadline (`bossDeadline`) is a `Date.now()` time, so pausing moves it on.

**Code ref:** `src/stores/useJourneyStore.js` → `getBossTimeLimitMs()`, `BOSS_TIME_SLACK_MS`, `spawnBoss()`, `tick()`

### Mini-Boss Types

| Boss | Emoji | Objective | Base Req | Available From |
|---|---|---|---|---|
| **The Sentinel** | 👁️ | `chainHit` — 3 consecutive ANY successful hits (uses current mode tolerance) | **3** | 15 s |
| **Stone Golem** | 🗿 | `chainHit` — 6 consecutive ANY successful hits | **6** | 60 s |
| **Bucky** | 🦌 | `orbCollect` — Tap 4 spawning orbs on `:00` | **4** | 15 s |
| **Chrono Dragon** | 🐉 | `orbCollect` — Tap 8 spawning orbs on `:00` (spawn/fade 30% faster) | **8** | 60 s |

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
| `orbCollect` | `bossProgress` (orbs tapped on `:00`) | Resets on boss spawn; each orb taken increments by 1 |

### Orb-Click Bosses (Bucky & Chrono Dragon)

When an `orbCollect` boss is active, glowing orbs spawn at random positions on the play area. Tap an orb **on `:00`** to score one point of boss progress; the tap is also that second's hit. A tap off `:00` is a miss and the orb stays.

| Property | Bucky | Chrono Dragon |
|---|---|---|
| Spawn interval | **2 000 ms** | **1 400 ms** (30% faster) |
| Orb lifespan | **3 000 ms** | **2 100 ms** (30% faster) |

### Boss Defeat Rewards

When `progress >= requirement`:

| Reward | Value |
|---|---|
| Boss bonus | **+50** (`BOSS_DEFEAT_POINTS`; added to `journeyScore` and tracked in `bossBonus` for the breakdown) |
| Multiplier boost | `min(currentMultiplier + 1, 5)` |
| Tempo | `tempoLevel + 1` (up to the table's last column) |

`journeyPress()` returns the defeated boss synchronously, so the confetti and sound fire on the defeating input itself, whether that was HIT or an orb tap (`src/components/JourneyMode/JourneyBoss.test.js` checks it for consecutive bosses). The defeat animation then plays for **2 seconds**, after which the boss clears; the next spawn timer starts at the defeat.

**Code ref:** `src/stores/useJourneyStore.js` → `MINI_BOSSES`, `spawnBoss()`, `checkBossProgress()`, `takeAim()`, `defeatBoss()`

### Special Bosses

Each objective unlocks one specific special boss (queued). The boss is offered only after total playtime > 60 s AND > 30 s since the last special boss was defeated.

| Objective | Special Boss | Effect | Win condition |
|---|---|---|---|
| 6 Power-ups | **Phantom Lord** 👻 | Psychedelic background; the target is `.50`, not `:00` | **8** hits on `.50` (`PHANTOM_LORD_HITS`) |
| 60 Hits | **Lich King** 💀 | Scary distortion | **10** hits in a row; a miss resets (`LICH_KING_STREAK`) |
| 4 Mini-bosses | **Soul Reaper** ☠️ | Waves of 2–3 reaper orbs, 8 s each | destroy **6** orbs (`SOUL_REAPER_ORBS`); any click works |

Progress toward the goal shows under the ×3 banner. Winning ends the challenge early (the `.50` target goes back to `:00`, reaper orbs vanish) and celebrates, but the ×3 keeps running for its full 60 s, so winning never costs reward. **If the 60 s run out first, the special boss escapes and costs one life** (a Shield blocks it), with the same "escaped!" banner and thud as a mini-boss. The offer says so before you accept.

Reaper orbs that slip away cost **one life per tick** however many expired together; the shield blocks it, and it flashes and sounds like any life loss.

You can accept up to **3** per run. **Accept** = ×3 multiplier for 60 s, and a life lost if you don't beat it in time. **Decline** = continue normally, at no cost.

Special boss state is tracked in `useJourneyStore`: `completedObjectives`, `pendingSpecialBosses`, `specialBossOffer`, `currentSpecialBoss`, `lastSpecialBossDefeatedTime`, `specialBossMultiplierEndMs`, `specialBossesAccepted`.

**Code ref:** `src/stores/useJourneyStore.js` → `SPECIAL_BOSSES`, `checkObjectiveCompletion()`, `tryOfferSpecialBoss()`, `acceptSpecialBoss()`, `declineSpecialBoss()`, `advanceSpecialBoss()`, `clickReaperOrb()`, `removeExpiredReaperOrbs()`

---

## 🎯 Run Objectives

Three run-wide objectives replace the old soul system. Progress bars are shown at the bottom of the Journey UI.

| Objective | Target | Emoji |
|---|---|---|
| Collect power-ups | **6** | 🔮 |
| Land successful hits | **60** | 🎯 |
| Defeat mini-bosses | **4** | ⚔️ |

Each completed objective contributes **+50** to the final score calculation (max **+150** for all three, `OBJECTIVE_BONUS_MAX`). Partial progress contributes proportionally (`getObjectiveBonus()`).

The targets were 20 / 30. Hits 30 finished in ~30 s for anyone (a tutorial, not an objective); 60 is a minute of steady play and still unlocks the Lich King inside a typical run. Power-ups 20 needed 5+ minutes of perfect collection, so Phantom Lord was effectively unreachable; at 6 (about one orb in three over a run) it is reachable, and collecting no longer costs a hit.

**Code ref:** `src/stores/useJourneyStore.js` → `OBJECTIVES`, `getObjectiveBonus()`

---

## 🏆 Efficiency & Final Score

When all lives are lost (or the run is ended), `endJourney(elapsedMs)` calls `journeyScoreBreakdown()` (`src/game/judge.js`) and stores its result as `scoreBreakdown`; `finalScore` is its `final`:

```
rawScore        = journeyScore − bossBonus          (points from hits)
bossBonus       = bossesDefeated × 50
objectiveBonus  = (powerUpProgress% + hitsProgress% + bossProgress%) / 3 × 150
subtotal        = rawScore + bossBonus + objectiveBonus
efficiency      = max(totalHits / totalSeconds, 0.01)
afterEfficiency = subtotal × efficiency
final           = round2(afterEfficiency × difficultyMultiplier)   (1 / 1.5 / 2)
```

### Breakdown

The end screen shows exactly these rows (raw points, + boss bonus, + objective bonus, = subtotal, × efficiency, × difficulty), each a field of `scoreBreakdown`, so the player can see why the score is what it is. Tests check the rows add up to `finalScore` (`judge.test.js`, `useJourneyStore.test.js`, `JourneyBoss.test.js`).

| Term | Meaning |
|---|---|
| `rawScore` | Sum of all hit points (multiplier × 2× power-up × special ×3) |
| `bossBonus` | +50 per mini-boss defeated |
| `objectiveBonus` | Up to **150** bonus points for the 3 run objectives |
| `efficiency` | Hits per second — rewards fast, consistent play (floor 0.01) |
| `difficultyMultiplier` | 1 / 1.5 / 2 for Easy / Normal / Insanity |

### Leaderboard Submission

On submit, `bestStreak` is set to `bossesDefeated` (not the hit streak), so the leaderboard shows boss kills alongside the score.

**Code ref:** `src/stores/useJourneyStore.js` → `endJourney()`; `src/components/App/App.js` → `handleChallengeSuccess()`

---

## ⚙️ Game Loop Internals

The Journey game loop is the store's `tick(elapsedMs)`. `useJourneyGame.js` runs it from a **250 ms `setInterval`** while the game clock is running, and turns the events it returns into flashes and sounds; the seeded sim test calls the same `tick()` directly.

```
tick(elapsedMs):
├── Inactivity (>= 5000 ms since last hit AND last penalty) → journeyMiss()
├── Show multiplier decay on the HUD (the judge decides it at hit time)
├── Boss time limit (Date.now() >= bossDeadline) → 'bossEscaped' + journeyMiss()
├── Boss spawn (Date.now() >= bossSpawnTime, no current boss) → spawnBoss()
├── Orb boss: spawn orbs on its interval, drop expired ones
├── Floating targets: drop expired; spawn one when Date.now() >= nextPowerUpAt
├── Soul Reaper: expired orbs → at most one journeyMiss(); new wave when empty
├── Special boss time up, not beaten → 'bossEscaped' + journeyMiss(); ×3 expiry
└── tryOfferSpecialBoss()
returns { events: [{ type: 'lifeLost' | 'shieldBroken' | 'bossEscaped', … }], ended }
```

When `ended` is true (the last life went), the hook ends the run. When an offer is open after a tick, the hook freezes the run.

**Code ref:** `src/stores/useJourneyStore.js` → `tick()`; `src/components/JourneyMode/useJourneyGame.js` → the game-loop `useEffect`

### Pause

The run is **frozen** while the player has paused it (Pause button, **P**, or the tab was hidden) or the special-boss offer is open:

- the game clock stops (`useTimerStore.pauseClock()`), so hits, inactivity and life loss stop with it, and presses are ignored;
- `pausedAt` records when; on resume `settleWallClock()` moves every `Date.now()` timestamp (boss spawn, boss deadline, next power-up spawn, each running power-up's end, special-boss end, orb spawn/expiry times, last special-boss time) forward by the time spent frozen, so they have exactly as long left as before.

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
  lastJudgedWindow: null,    // window id of the last judged press
  lastJudgedHit: false,      // whether that press was a hit
  currentMultiplier: 1,
  perfectStreak: 0,
  totalHits: 0,
  journeyScore: 0,           // hit points + boss bonuses
  bossBonus: 0,              // the boss part of journeyScore
  scoreBreakdown: null,      // journeyScoreBreakdown() at the end
  currentBoss: null,         // includes requirement and timeLimitMs
  bossProgress: 0,
  bossesDefeated: 0,
  tempoLevel: 0,             // +1 per boss defeated
  bossSpawnTime: 0,
  bossDeadline: 0,           // Date.now() the current boss escapes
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
  nextPowerUpAt: 0,          // Date.now() the next power-up orb spawns
  powerUpSlots: [null, null], // power-up ids waiting to be used
  powerUpEndsAt: { doublePoints: 0, shield: 0 }, // Date.now() each effect ends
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
  specialBonusBoss: null,
  specialBossesAccepted: 0,
  specialBossProgress: 0,    // toward the special boss's goal
  forceHalfSecond: false,
  reaperOrbs: [],
  paused: false,
  pausedAt: null,
}
```

### Store Actions

| Action | Purpose |
|---|---|
| `setDifficulty(d)` | Set difficulty before starting |
| `startJourney(ms)` | Reset state, mark active, set first boss spawn (15 s) |
| `journeyPress(ms, aim)` | Judge a press (one per window), HIT or aimed at an orb, and apply it: points, multiplier/streak, boss / special-boss progress, orb taken, lives on a miss. Returns any boss defeated by this press |
| `takeAim(aim)` | Take the aimed boss orb, or store the aimed power-up orb in a free slot (called by `journeyPress` once the press is inside the window) |
| `activatePowerUp(slot)` | Use the power-up in a slot (not a press); refused while frozen, or for a Shield while one is up |
| `tick(ms)` | One game-loop step (see [Game Loop Internals](#️-game-loop-internals)) |
| `journeyMiss()` | Handle miss — shield check, life deduction |
| `endJourney(ms)` | Compute `scoreBreakdown` and `finalScore`, mark ended |
| `spawnBoss(elapsedMs)` | Pick mini-boss by survived time, apply difficulty ramp, set its deadline |
| `checkBossProgress()` | Evaluate boss objective progress for chainHit bosses; returns the boss if defeated |
| `defeatBoss()` | Apply boss rewards (+50, +1×, tempo +1), schedule next spawn (15 s) |
| `spawnBossOrb()` | Add a clickable boss orb for orbCollect bosses |
| `removeExpiredBossOrbs()` | GC expired boss orbs |
| `spawnFloatingTarget()` | Add a floating orb (if < 2 exist) |
| `removeExpiredTargets()` | GC expired floating targets |
| `checkObjectiveCompletion(id)` | Check if objective completed, queue special boss |
| `tryOfferSpecialBoss(totalSecs)` | Show special boss offer if timing conditions met |
| `acceptSpecialBoss()` | Accept offer → ×3 multiplier for 60 s + visual effects |
| `declineSpecialBoss()` | Decline offer → continue normally |
| `advanceSpecialBoss()` | One step toward the special boss's goal; defeats it at the goal |
| `clickReaperOrb(id)` | Destroy a reaper orb (counts toward the Soul Reaper's goal) |
| `removeExpiredReaperOrbs()` | Drop expired reaper orbs; at most one `journeyMiss()` |
| `resetJourney()` | Full state reset |

---

## 🔧 Tuning Cheat Sheet

Quick-reference for every constant you'd want to tweak:

| What | File | Location | Default |
|---|---|---|---|
| Starting lives | `useJourneyStore.js` | `STARTING_LIVES` | `5` |
| Default difficulty | `useJourneyStore.js` | `INITIAL_STATE.difficulty` | `'normal'` |
| Tolerance per tempo level | `src/game/judge.js` | `TEMPO_TOLERANCE_CS` | Easy `10 → 2` (−0.5/boss), Normal `5 → 2` (−0.2/boss), Insanity `0` |
| Post-cap narrowing | `src/game/judge.js` | `POST_CAP_STEP_CS` / `MIN_TOLERANCE_CS` | `−0.2` cs/boss down to `0.5` cs (Easy, Normal); Insanity `0` |
| Hit tiers (cosmetic) | `src/game/judge.js` | `HIT_TIERS` / `HIT_TIER_GREAT_FRACTION` | GREAT within `0.5` of the window |
| Power-up slots | `useJourneyStore.js` | `POWERUP_SLOTS` | `2` |
| Starting tolerance | `src/game/judge.js` | `JOURNEY_TOLERANCE_CS` (column 0 of the table) | `10` / `5` / `0` cs |
| Multiplier step | `src/game/judge.js` | `MULTIPLIER_STEP` | `+0.5` |
| Multiplier cap | `src/game/judge.js` | `MAX_MULTIPLIER` | `5` |
| Multiplier decay time | `src/game/judge.js` | `DECAY_AFTER_MS` | `1500` ms |
| Inactivity penalty time | `useJourneyStore.js` | `INACTIVITY_PENALTY_MS` | `5000` ms |
| Game loop tick rate | `useJourneyGame.js` | `setInterval` → `tick()` | `250` ms |
| Boss spawn delay | `useJourneyStore.js` | `BOSS_SPAWN_DELAY_MS` | `15 000` ms |
| Boss time limit slack | `useJourneyStore.js` | `BOSS_TIME_SLACK_MS` (`getBossTimeLimitMs()`) | `10 000` ms on top of the boss's work |
| Boss difficulty ramp | `useJourneyStore.js` | `spawnBoss()` | `+1 every 90 s after 150 s` |
| Sentinel base requirement | `useJourneyStore.js` | `MINI_BOSSES[0].baseRequirement` | `3` hits |
| Bucky base requirement | `useJourneyStore.js` | `MINI_BOSSES[1].baseRequirement` | `4` orbs |
| Stone Golem base requirement | `useJourneyStore.js` | `MINI_BOSSES[2].baseRequirement` | `6` hits |
| Chrono Dragon base requirement | `useJourneyStore.js` | `MINI_BOSSES[3].baseRequirement` | `8` orbs |
| Sentinel / Bucky unlock | `useJourneyStore.js` | `MINI_BOSSES[0-1].minTime` | `15` s |
| Stone Golem / Chrono Dragon unlock | `useJourneyStore.js` | `MINI_BOSSES[2-3].minTime` | `60` s |
| Boss defeat score bonus | `useJourneyStore.js` | `BOSS_DEFEAT_POINTS` | `+50` |
| Boss defeat mult bonus | `useJourneyStore.js` | `defeatBoss()` | `+1` (max 5) |
| Boss defeat anim duration | `useJourneyStore.js` | `defeatBoss()` setTimeout | `2000` ms |
| Objective: Power-ups | `useJourneyStore.js` | `OBJECTIVES[0].target` | `6` |
| Objective: Hits | `useJourneyStore.js` | `OBJECTIVES[1].target` | `60` |
| Objective: Bosses | `useJourneyStore.js` | `OBJECTIVES[2].target` | `4` |
| Max objective bonus | `useJourneyStore.js` | `OBJECTIVE_BONUS_MAX` | `150` pts |
| Target spawn interval | `useJourneyStore.js` | `POWERUP_SPAWN_MIN_MS` / `POWERUP_SPAWN_JITTER_MS` | `8 000 – 12 000` ms |
| Max floating targets | `useJourneyStore.js` | `spawnFloatingTarget()` | `2` |
| Target expiry | `useJourneyStore.js` | `spawnFloatingTarget()` | `6000` ms |
| Target collect window | — | the current hit window (a tap is a HIT press) | — |
| 2× Points duration | `useJourneyStore.js` | `POWERUPS[0].duration` | `10 000` ms |
| Shield duration | `useJourneyStore.js` | `POWERUPS[1].duration` | `15 000` ms |
| Special boss ×3 / duration | `useJourneyStore.js` | `SPECIAL_BOSS_POINT_FACTOR` / `SPECIAL_BOSS_DURATION_MS` | `3` / `60 000` ms |
| Lich King streak | `useJourneyStore.js` | `LICH_KING_STREAK` | `10` hits |
| Phantom Lord goal | `useJourneyStore.js` | `PHANTOM_LORD_HITS` | `8` hits on `.50` |
| Soul Reaper goal | `useJourneyStore.js` | `SOUL_REAPER_ORBS` | `6` orbs |
| Reaper orb lifespan | `useJourneyStore.js` | `REAPER_ORB_LIFESPAN_MS` | `8000` ms |
| Efficiency floor | `src/game/judge.js` | `MIN_EFFICIENCY` | `0.01` |

---

*The in-game rules panel (`JourneyRulesPanel.js`) reads these constants directly, and `src/components/RulesPanel/rulesPanels.test.js` checks that it does.*
