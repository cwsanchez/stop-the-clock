# ⚔️ Journey Mode — Developer Deep-Dive

Journey Mode is a gauntlet layered on top of the core timer mechanic. The player starts with **5 lives**, a nonstop timer, and three difficulty tiers. The first mini-boss spawns 3.5 seconds in, and subsequent mini-bosses spawn 4.5 seconds after each defeat or escape; every boss must be beaten within a time limit, and every boss defeated raises the **tempo**, which narrows the hit window. Floating power-up orbs drift across the screen, beating an accepted special boss offers a **perk draft** (pick 1 of 3 run modifiers), and three run objectives track your progress. The final score is efficiency-weighted, and the end screen shows it step by step.

Every run escalates and ends: a seeded "steady average player" (timing SD 20 ms, accepting special bosses and drafting perks at random) lasts a median of about **3 minutes on Normal (183 s)** and **3½ minutes on Easy (218 s)**, and even a near-perfect player (SD 5 ms) about **7½ minutes (445 s)** (see [Tempo](#-tempo-escalation)).

This document is the single source of truth for every Journey Mode constant, formula, and code path. All references point to the actual source files — search for the quoted strings or line ranges to jump straight into the code.

---

## Table of Contents

- [Difficulty Tiers](#-difficulty-tiers)
- [Lives System](#-lives-system)
- [Tempo Escalation](#-tempo-escalation)
- [Hitting the Timer](#-hitting-the-timer)
- [Multiplier](#-multiplier)
- [Floating Targets (Power-ups)](#-floating-targets-power-ups)
- [Perk Draft](#-perk-draft)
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

**Code ref:** `src/game/judge.js` → `JOURNEY_DIFFICULTIES` (keys + labels, easiest first; the picker, rules panel and end screen read it), `TEMPO_TOLERANCE_CS`, `JOURNEY_TOLERANCE_CS` (its column 0), `DIFFICULTY_SCORE_MULTIPLIERS`

The chosen difficulty lives only in the store for the session; it is not saved. `setDifficulty()` turns an unknown key into the default, Normal (5d briefly had a `weenieJr` difficulty below Easy; 5e removed it because it played like Easy).

The difficulty picker UI lives in `src/components/JourneyMode/DifficultySelect.js`.

---

## ❤️ Lives System

| Property | Value |
|---|---|
| Starting lives | **5** |
| Max lives | **5**, plus one per Heart at a Price perk (the only way to gain a life) |

**Life is lost when:**

1. **Hard miss** — player taps HIT outside the current hit window.
2. **Inactivity** — 5 seconds of game time pass without any hit (`INACTIVITY_PENALTY_MS = 5000`), after an **8-second warm-up grace** at the start of every run (`INACTIVITY_WARMUP_MS = 8000`, so no inactivity loss occurs before 8 s of run time; time paused doesn't count and switching tabs pauses the run). When triggered, Journey shows an explicit short status notice (`No hit for 5s — lost a life` or `No hit for 5s — shield broken`).
3. **A boss escapes** — a mini-boss's time limit runs out before it is beaten, or an accepted special boss's 60 s run out before it is beaten.
4. **Reaper orbs slip away** — during the Soul Reaper, any number of reaper orbs expiring in the same tick cost one life.

Every one of these goes through `journeyMiss()`, so the shield blocks each of them the same way, and each shows the red life-lost flash, clock shake and sound (or the blue shield flash and sound). With reduced motion only the sound and the lives display change.

On life loss, the multiplier resets to 1×, `perfectStreak`, `consecutivePerfects`, and `hitsWithoutMiss` all reset to 0.

When lives reach **0**, the journey ends immediately via `endJourney()`.

**Shield exception:** If a 🛡️ Shield the player has used is still running, one hit that would cost a life is absorbed instead. The shield is consumed and no life is lost. The shield absorbs any of the four causes above.

**Second Chance exception (perk):** the first missed *press* in each mini-boss fight costs nothing (checked in `journeyPress()` before the Shield, which stays up). It is reported like a Shield block (blue flash and sound). It does not cover inactivity, escapes or reaper orbs, nor misses during the 2 s defeat animation.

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

Every **mini-boss defeated** raises `tempoLevel` by one (a boss that escapes does not). Two perks touch it: **Slow Creep** holds it for the next defeat (`tempoHolds`), and **Heart at a Price** raises it one level when picked. **Steady Hand** widens the window on top of the tempo's (`perkToleranceCs()`) for a number of hits; the HUD's tempo readout shows the tempo's own window. Each level narrows the hit window, read from one table:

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

**Run length** (`src/stores/journeySim.test.js`: 41 seeded runs through the real store, a player pressing once a second with normally distributed timing error, clicking boss and power-up orbs, using stored power-ups at once (all slots), accepting every special boss and playing it (aiming at .50 under the Phantom Lord or Pendulum, tapping reaper orbs), and taking a seeded random card from every perk draft):

| Player timing SD | Normal median (with perks) | Easy median (with perks) |
|---|---|---|
| **5 ms (the "elite player")** | **445 s** (328–746), 31 bosses | **465 s** (313–772), 31 bosses |
| **20 ms (the "steady average player")** | **183 s** (116–256), 16 bosses | **218 s** (165–293), 18 bosses |

(5 ms without the 5b post-cap ramp never ended: the 30-minute cap.) The tests assert the steady Normal median is within 180–360 s, the elite Normal median within about 10 minutes (≤ 660 s), and that every run ends. Perks come only from beaten special bosses. Until M6 a run accepted at most 3, so the sim player drafted a median of 3 (183 s); objective waves now keep offering them, so it drafts a median of 8 on Normal (11, every perk, for the elite player). Pendulum and Veiled Clock are short fights, which on their own would shorten runs (more tempo steps per minute); the extra perks offset that, and the unlock times (20 s / 45 s) were checked with the sim: over 160 seeds the steady Normal median is 188 s (pre-M6: 181 s). (When every boss, mini-bosses included, opened a draft, the steady Normal median was 217 s with 11 picks.) Run `SIM_REPORT=1 CI=true npx react-scripts test src/stores/journeySim` to print the numbers.

---

## 🎯 Hitting the Timer

Every press goes through `journeyPress(ms, aim)`: the **HIT!** button (`aim` = null) and taps on power-up orbs and boss orbs (`aim` = `{ type: 'powerUp' | 'bossOrb', id }`). Power-up and boss orbs can be tapped **anytime** (never a miss); if the tap happens to land inside the current hit window, it is also judged as that second's hit. The press is judged by `judgePress()` at the exact moment of input (`getElapsedNow()`), with the current tempo's window:

Each hit also gets a cosmetic **tier**, shown under the clock with its offset (`GREAT · 12ms early`) and its own sound: **PERFECT** is the target centisecond, **GREAT** is within `HIT_TIER_GREAT_FRACTION` (half) of the window's reach, **GOOD** is the rest of the window (`getHitTier()` in `src/game/judge.js`). Tiers never change the score. PERFECT's tone climbs a semitone per perfect in a row (capped at `HIT_PITCH_STREAK_CAP` = 8 in `useSound.js`).

| Outcome | Condition | Result |
|---|---|---|
| **Perfect** | in the target centisecond (`[0, 10)` ms from `:00`) | hit — points + multiplier bump; the aimed orb (if any) is taken |
| **Near hit** | inside the window (`[-10N, 10N + 10)` ms) | hit — points, no multiplier bump; the aimed orb is taken |
| **Hard miss** | plain HIT outside the window | `journeyMiss()` — lose life or shield |
| **Ignored** | same `:00` window as the last judged press, or an orb tap outside the window | no hit, no miss, not recorded in accuracy stats; an aimed press still takes its orb (and off-window orb taps leave window bookkeeping untouched for the next HIT) |

So "HIT then tap the orb", "tap the orb anytime", and "tap the orb on `:00` as the hit" all work, and a second never counts twice.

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
| Spawn interval | **5 – 8 seconds** (`POWERUP_SPAWN_MIN_MS` + up to `POWERUP_SPAWN_JITTER_MS`) |
| Max simultaneous targets | **2** |
| Expiry time | **6 seconds** after spawn |
| Spawn position | Random side (`left` / `right`), random Y between 20–70%. Drawn below the HUD and never past the bottom of the window or card, label included (`useOrbTop()` / `clampOrbAnchor()` in `orbBounds.js`; the stored Y and the seeded draws are unchanged) |
| Size | 88 px tap area, 70 px orb (~90% under 400 px wide); boss orbs 84 / 64 px, reaper orbs 84 / 66 px |

**Code ref:** `src/stores/useJourneyStore.js` → `tick()` (spawns when `Date.now() >= nextPowerUpAt`), `spawnFloatingTarget()`

### Collection

Tapping a power-up orb goes through `journeyPress(ms, { type: 'powerUp', id })` and collects it **anytime** (never a miss):

- **On `:00`** → the power-up goes into the first free **slot** (it does not fire yet), the orb disappears, and the tap is also that second's hit (points, multiplier, boss progress, Hits objective). With all slots full the orb is not collected and stays; the tap is still the hit.
- **Off `:00`** → the power-up still goes into the first free **slot** and the orb disappears (no hit, no miss, no life lost, not recorded in accuracy stats). With all slots full the orb stays put and nothing else happens.

Collecting no longer competes with hitting: before, the collect click was a separate ±0.1 s check that was not a hit.

**Code ref:** `src/stores/useJourneyStore.js` → `journeyPress()`, `takeAim()`

### Power-up Types

| ID | Name | Emoji | Duration | Effect |
|---|---|---|---|---|
| `doublePoints` | 2× Points | ⚡ | **10 s** | All hit points doubled |
| `shield` | Shield | 🛡️ | **15 s** | Absorbs one miss (life saved) |

### Inventory

There are **2** slots (`POWERUP_SLOTS`; **3** with the Extra Pocket perk, which appends one to `powerUpSlots`), shown as buttons in the HUD with the emoji and key hint. **Tap a slot or press 1 / 2 (/ 3)** to use it (`activatePowerUp(slot)`); Space / Enter stay HIT. Using a slot is not a press: the judge never sees it, so it is never a hit or a miss and doesn't use up the second's window.

- 2× and Shield are **independent** effects (`powerUpEndsAt[id]`): using one never cancels the other.
- A 2× used while one is running restarts its 10 s (no stacking).
- A Shield can't be used while one is up; the slot stays filled.
- Long Shield / Long Double add `LONG_SHIELD_BONUS_MS` / `LONG_DOUBLE_BONUS_MS` to the duration when the slot is used (`perkPowerUpDurationMs()`).
- Slots can't be used while the run is frozen (paused / offer or perk draft open), and effects don't run down then. Slots and effects are cleared when the run ends or resets.

Each collected orb (stored in a slot) increments `powerUpsCollected`, used by the Power-ups objective; using it does not.

**Code ref:** `src/stores/useJourneyStore.js` → `POWERUPS` array (top of file)

```js
const POWERUPS = [
  { id: 'doublePoints', name: '2× Points', emoji: '⚡', duration: 10000, color: '#fbbf24' },
  { id: 'shield',       name: 'Shield',    emoji: '🛡️', duration: 15000, color: '#3b82f6' },
];
```

---

## 🃏 Perk Draft

Only when the player **accepts a special (mega) boss offer and then beats that special boss** (`defeatSpecialBoss()`) does the run freeze and a draft of **3 perks** open (`PERK_DRAFT_SIZE`). The player picks one; it lasts for the rest of the run. Regular mini-boss defeats (`defeatBoss()`) never open a draft; declined offers and escaped special bosses give nothing.

- **Why only special bosses:** a pop-up after every mini-boss broke the run's flow. A special boss is opt-in and costs a life if it escapes, so the perk is the reward for taking that risk, and the draft stays an earned moment (one per objective completed and special boss beaten; objective waves keep them coming in long runs).
- **Draw:** `drawPerkDraft(owned, rand)` takes distinct perks the run can still take (owned perks only below their `maxStacks`; only Steady Hand stacks, up to 3 picks) in random order. Fewer than 3 left → it offers what's left; none left → no draft. `rand` defaults to `Math.random`, which the seeded sim stubs.
- **Order with other modals:** the draft opens on the press (or reaper-orb tap) that beat the special boss (the handler freezes the run at once; the game loop also freezes whenever `perkDraft` is set). No special-boss offer opens while a draft is open (`tryOfferSpecialBoss()`); one that is due comes on the first tick after the pick (the special-boss cooldown usually delays it further). Only one special boss runs at a time and none is offered while a draft is open, so drafts never overlap: one press beating both a mini-boss and a special boss opens exactly one draft. If the tab is hidden while drafting, the run is paused too and the PAUSED screen shows after the pick.
- **Frozen while open:** exactly like pause: the game clock stops and `settleWallClock()` shifts every wall-clock timer on the pick, so presses, slots, boss timers, inactivity and power-up effects stand still. Reading the cards never costs a life.
- **Keys:** 1 / 2 / 3 pick that card; arrows move between cards; Enter / Space pick the focused card. Focus starts on the dialog, so Enter / Space mashed as HIT pick nothing. The keys are caught on `window` in the capture phase and stopped, so they never also use a slot or HIT. Escape and P do nothing. The dialog traps Tab (`useFocusTrap`) and is portalled to `<body>`, so it is centred on a phone. Its pop-in is skipped with reduced motion.
- **HUD:** owned perks are small pills under the slots (×n when stacked; Steady Hand shows its hits left), with the name and effect in `title` / `aria-label`.
- **Cleared** by `endJourney()`, `resetJourney()` and `startJourney()`.

| Perk | Effect | Stacks | Where it applies |
|---|---|---|---|
| 🎯 Steady Hand | Window +`STEADY_HAND_BONUS_CS` (1 cs) each side for the next `STEADY_HAND_HITS` (20) hits | up to 3 picks (+20 hits each) | `journeyPress()` via `perkToleranceCs()` |
| 🎒 Extra Pocket | +1 power-up slot (key 3) | no | `applyPerkPick()` appends to `powerUpSlots` |
| 🛡️ Long Shield | Shield +`LONG_SHIELD_BONUS_MS` (5 s) | no | `activatePowerUp()` via `perkPowerUpDurationMs()` |
| ⚡ Long Double | 2× Points +`LONG_DOUBLE_BONUS_MS` (5 s) | no | same |
| 🔗 Perfect Chain | +`PERFECT_CHAIN_POINTS` (10) flat points on every `PERFECT_CHAIN_EVERY`th (5th) PERFECT in a row (not multiplied; counted in raw score) | no | `journeyPress()` via `perfectChainPoints()` |
| 💫 Second Chance | First missed press per mini-boss fight costs no life | no | `journeyPress()`; reset by `spawnBoss()` |
| 🐢 Slow Creep | Next `SLOW_CREEP_BOSSES` (1) boss defeat doesn't raise the tempo | no | `defeatBoss()` via `tempoHolds` |
| 💔 Heart at a Price | +1 life now, tempo +`HEART_PRICE_TEMPO` (1) level | no | `applyPerkPick()` |
| ⏳ Extra Time | Mini-bosses get +`EXTRA_TIME_MS` (5 s) | no | `spawnBoss()` via `perkBossTimeBonusMs()` |

Scoring is otherwise unchanged: Perfect Chain's points are the only direct score change, and they land in `rawScore` (so in `journeyScore`, efficiency and the difficulty multiplier apply as usual).

**Code ref:** `src/game/perks.js`; `src/stores/useJourneyStore.js` → `openPerkDraft()`, `pickPerk()`; `src/components/JourneyMode/PerkDraftModal.js`, `useJourneyPause.js` → `pickPerk`

---

## 👁️ Boss System

### Spawn Timing

The first boss appears at **t = 3.5 s** (`FIRST_BOSS_DELAY_MS`) after the journey starts. After each boss is defeated or escapes, the next spawns **4.5 seconds** (`BOSS_SPAWN_DELAY_MS`) later.

### Time Limit

Every mini-boss must be beaten before its timer runs out (shown on the boss card as `⏱ Ns`):

```
timeLimit = requirement × (1 s for chain bosses | orbSpawnInterval for orb bosses) + BOSS_TIME_SLACK_MS (10 s)
```

Sentinel (3): 13 s · Bucky (4): 18 s · Stone Golem (6): 16 s · Chrono Dragon (8): 21.2 s, longer as the requirement ramps. If the timer runs out, the boss **escapes**: `tick()` reports `bossEscaped`, the run loses a life through `journeyMiss()` (the shield blocks it) with the life-lost flash and sound, an "escaped!" banner shows, and the next boss comes 4.5 s later. An escape does not raise the tempo. The deadline (`bossDeadline`) is a `Date.now()` time, so pausing moves it on.

**Code ref:** `src/stores/useJourneyStore.js` → `FIRST_BOSS_DELAY_MS`, `BOSS_SPAWN_DELAY_MS`, `getBossTimeLimitMs()`, `BOSS_TIME_SLACK_MS`, `spawnBoss()`, `tick()`

### Mini-Boss Types

| Boss | Emoji | Objective | Base Req | Available From |
|---|---|---|---|---|
| **The Sentinel** | 👁️ | `chainHit` — 3 consecutive ANY successful hits (uses current mode tolerance) | **3** | 0 s |
| **Stone Golem** | 🗿 | `chainHit` — 6 consecutive ANY successful hits | **6** | 35 s |
| **Bucky** | 🦌 | `orbCollect` — Tap 4 spawning orbs | **4** | 0 s |
| **Chrono Dragon** | 🐉 | `orbCollect` — Tap 8 spawning orbs (spawn/fade 30% faster) | **8** | 35 s |
| **Pendulum** | 🕰️ | `halfSecondHit` — land 4 hits on the **.50** mark (the target moves to .50 for the whole fight) | **4** | 20 s |
| **Veiled Clock** | 🌁 | `blindHit` — land 3 hits while the veil hides the centiseconds for the 35 cs before the target | **3** | 45 s |

Sentinel & Bucky are available from t = 0 s (gated by the 3.5 s first-boss delay). Pendulum unlocks at 20 s (so the first boss or two are always plain `:00` bosses), Stone Golem & Chrono Dragon at 35 s, and Veiled Clock, the hardest read, last at 45 s. Requirements ramp +1 starting at 75 s, then +1 every 50 s. Six bosses, four mechanics, each with its own arena (`bossArenas.js`: Pendulum's brass-capped swing track and bob that reaches an end stop on every beat, alternating sides; Veiled Clock's soft drifting mist rings and fog puffs).

**Pendulum and `.50`.** Pendulum reuses the Phantom Lord's mechanism: `forceHalfSecond` is true while either the Phantom Lord or a Pendulum still in the fight is up (`computeForceHalfSecond()`), recomputed by `syncHalfSecond()` whenever either arrives, is beaten or escapes, so the judge, the beat pulse, the stage beat phase and the HUD ("Target .50 — hit on the half second!") follow. Beating one while the other is still up keeps `.50`; it drops back to `:00` only when neither is left (and straight away on Pendulum's defeat, not 2 s later with the animation). A hit judged on `.50` counts once for each boss it serves (one step for Pendulum and one for the Phantom Lord); a hit judged on `:00` is never a Pendulum hit (`checkBossProgress({ targetCs })`). Grace: with Pendulum alone holding `.50`, a HIT press that would have hit `:00` (habit) is not judged at all (`outcome: 'ignored'`, `offTarget: true`): no hit, no Pendulum progress, no miss, and the `.50` window stays open. With the Phantom Lord also up, its stricter rule applies and `:00` is a miss, as it always was under the Phantom Lord.

**Veiled Clock.** The Journey clock hides its centiseconds (opacity 0, width kept) with `isBlindFinishHidden()` from `src/game/classicMutators.js` (M3's Blind Finish) while the Veiled Clock fights (`isVeilActive()`), relative to the current target (`.50` if the Phantom Lord is up), and snaps back the moment it is beaten or the clock stops. The boss card's twist line says "The veil hides the final centiseconds".

### Phase-based Unlocking

| Time Window | Available Bosses |
|---|---|
| **3.5 – 20 s** | Sentinel, Bucky |
| **20 – 35 s** | + Pendulum |
| **35 – 45 s** | + Stone Golem, Chrono Dragon |
| **45 – 75 s** | All 6 bosses (+ Veiled Clock) |
| **75 s+** | All 6 bosses, requirements ramp |

### Progressive Difficulty Ramp

After the run reaches **75 s** (`BOSS_RAMP_START_SECS`), boss requirements increase by +1, then +1 more every **50 s** (`BOSS_RAMP_STEP_SECS`):

```
ramp = survivedSeconds >= 75 ? Math.floor((survivedSeconds - 75) / 50) + 1 : 0
requirement = baseRequirement + ramp
```

Example for Sentinel (base 3): 0–74 s → 3, 75–124 s → 4, 125–174 s → 5, …

### Objective Mechanics

| Objective | Tracked by | Reset behaviour |
|---|---|---|
| `chainHit` | `hitsWithoutMiss` | Resets to 0 on any miss; resets on boss spawn |
| `orbCollect` | `bossProgress` (orbs tapped) | Resets on boss spawn; each orb taken increments by 1 |
| `halfSecondHit` | `bossProgress` (hits judged on `.50`) | Resets on boss spawn; misses don't reset it |
| `blindHit` | `bossProgress` (hits) | Resets on boss spawn; misses don't reset it |

### Orb-Click Bosses (Bucky & Chrono Dragon)

When an `orbCollect` boss is active, glowing orbs spawn at random positions on the play area. Tap an orb **anytime** to score one point of boss progress (never a miss); if the tap lands on `:00`, it is also that second's hit. Every orb taken (boss or reaper) plays a short pop (`playOrbPop()`), on `:00` or not.

**Orb juice** (visual and sound only; the clock never pauses): orbs pop in over 160 ms with a little overshoot (on their visual layer, so the tap area is live from the first frame), squash for ~70 ms when pressed, and burst into a ring and 12 sparks (8 on phones) on the stage canvas when taken. Under reduced motion a static bright ring marks the spot for a moment instead.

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
| Tempo | `tempoLevel + 1` (up to the top level; held instead while Slow Creep has `tempoHolds`) |
| Perk draft | `openPerkDraft()` (see [Perk Draft](#-perk-draft)) |

`journeyPress()` returns the defeated boss synchronously, so the confetti and sound fire on the defeating input itself, whether that was HIT or an orb tap (`src/components/JourneyMode/JourneyBoss.test.js` checks it for consecutive bosses). The defeat animation then plays for **2 seconds**, after which the boss clears; the next spawn timer starts at the defeat.

**Code ref:** `src/stores/useJourneyStore.js` → `MINI_BOSSES`, `spawnBoss()`, `checkBossProgress()`, `takeAim()`, `defeatBoss()`

### Special Bosses

Each objective unlocks one specific special boss (queued; an offer already waiting isn't queued twice), in every objective wave (see [Run Objectives](#-run-objectives)), with no cap on how many a run can accept. The boss is offered only after total playtime > **25 s** (`SPECIAL_BOSS_MIN_PLAYTIME_SECS`) AND > **12 s** (`SPECIAL_BOSS_COOLDOWN_SECS`) since the last special boss was defeated.

| Objective | Special Boss | Effect | Win condition |
|---|---|---|---|
| 4 Power-ups | **Phantom Lord** 👻 | Psychedelic background; the target is `.50`, not `:00` | **8** hits on `.50` (`PHANTOM_LORD_HITS`) |
| 40 Hits | **Lich King** 💀 | Scary distortion | **10** hits in a row; a miss resets (`LICH_KING_STREAK`) |
| 3 Mini-bosses | **Soul Reaper** ☠️ | Waves of 2–3 reaper orbs, 8 s each | destroy **6** orbs (`SOUL_REAPER_ORBS`); any click works |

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
| Collect power-ups | **4** | 🔮 |
| Land successful hits | **40** | 🎯 |
| Defeat mini-bosses | **3** | ⚔️ |

Each completed objective contributes **+50** to the final score calculation (max **+150** for all three, `OBJECTIVE_BONUS_MAX`). Partial progress contributes proportionally (`getObjectiveBonus()`).

The targets were 20 / 30, then 6 / 60 / 4. Hits 30 finished in ~30 s for anyone (a tutorial, not an objective); Power-ups 20 needed 5+ minutes of perfect collection, so Phantom Lord was effectively unreachable. With the faster pacing (power-up orbs every 5–8 s, bosses 4.5 s apart) the targets are now 4 / 40 / 3: each special boss unlocks within the first minute or so of steady play, and collecting never costs a hit.

**Objective waves (M6).** Once all three objectives are complete, they roll into **Wave 2**, then 3, 4… endlessly (`objectiveWave`). Wave N's target is `round(target × (1 + 0.5 × (N − 1)))` (`OBJECTIVE_WAVE_GROWTH`, `getObjectiveTarget()`): power-ups 4, 6, 8, 10…; hits 40, 60, 80, 100…; bosses 3, 5, 6, 8… — roughly one wave per 60–90 s of steady play, so offers keep coming without piling up. Progress is cumulative per objective (`getObjectiveWaveStart()` / `getObjectiveWaveProgress()`): Wave N counts from the sum of the earlier waves' targets, so work done past a target while the others catch up carries over, and a new wave may complete an objective at once. `completedObjectives` holds the current wave's completions. Every objective completed again queues its special boss offer again (cooldown, minimum playtime, one-at-a-time and draft-first still apply). The HUD bars show progress against the current wave's targets with a small "Wave N" tag from Wave 2 on. The objective bonus is unchanged: it reads run totals against the Wave 1 targets and stays capped at 150, so later waves never inflate the final score. `startJourney()` / `resetJourney()` start back at Wave 1.

**Code ref:** `src/stores/useJourneyStore.js` → `OBJECTIVES`, `OBJECTIVE_WAVE_GROWTH`, `getObjectiveTarget()`, `getObjectiveWaveProgress()`, `checkObjectiveCompletion()`, `getObjectiveBonus()`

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
| `rawScore` | Sum of all hit points (multiplier × 2× power-up × special ×3), plus any Perfect Chain perk points |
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
├── Inactivity (>= 8000 ms run warm-up, >= 5000 ms since last hit AND last penalty) → journeyMiss() + reason: 'inactivity'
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

The run is **frozen** while the player has paused it (Pause button, **P**, or the tab was hidden), the special-boss offer is open, or a perk draft is open:

- the game clock stops (`useTimerStore.pauseClock()`), so hits, inactivity and life loss stop with it, and presses are ignored;
- `pausedAt` records when; on resume `settleWallClock()` moves every `Date.now()` timestamp (boss spawn, boss deadline, next power-up spawn, each running power-up's end, special-boss end, orb spawn/expiry times, last special-boss time) forward by the time spent frozen, so they have exactly as long left as before.

A hidden tab leaves the run paused until the player presses Resume or P. **End Run** pauses, asks for confirmation, then ends the run through the same path as losing the last life (`endJourney()`), so the end screen, local best and Submit treat it like any other finished run. **Restart** starts a fresh run immediately from `00:00:00` without calling `endJourney()` (abandoned runs are never saved, and the chosen difficulty or Daily seed is preserved): clicking **Restart** or pressing **R** inside the PAUSED dialog restarts immediately, while the subtle corner **Restart** pill or **Shift+R** during live play pauses first and asks to confirm. Not frozen: the 2 s boss-defeat animation.

**Code ref:** `src/components/JourneyMode/useJourneyPause.js`; `src/stores/useJourneyStore.js` → `holdWallClock()`, `settleWallClock()`, `releaseWallClock()`

---

## 📅 Daily Challenge (seeded runs)

`startJourney(elapsedMs, { daily })` with `daily = getDailyRun()` (`src/game/daily.js`) starts a Daily Challenge run: difficulty comes from `daily.mutators.difficulty` (Normal by default, or Easy from the card's toggle: `getDailyRun(date, 'easy')`, same seed, so the seeded draws are identical and only the difficulty tuning differs), and every random draw goes through `rand(stream)` in `useJourneyStore.js`, which reads a seeded mulberry32 stream instead of `Math.random`:

| Stream | Draws |
|---|---|
| `bosses` | which available mini-boss spawns |
| `powerUps` | next power-up delay, power-up type, side, Y |
| `orbs` | boss-orb and reaper-orb positions, reaper-orb count |
| `perks` | the perk draft order (`drawPerkDraft(owned, rand)`) |

Each stream is seeded from the day's seed plus its name, so draws in one never shift another. The seed is `seedFromString("stop-the-clock:daily:YYYY-MM-DD")` for the player's local date. `startJourney` without `daily` and `resetJourney()` switch back to `Math.random`, so normal runs (and the seeded sim, which stubs `Math.random`) behave exactly as before. When a daily run ends, `useJourneyGame` saves it with `recordDailyScore(date, score, storage, difficulty)` (`src/lib/dailyBest.js`; Normal stays the day's top-level `{ best, attempts }`, the shape saved before M6, and Easy goes under the day's `easy` field) and stores the result in `dailyResult`; it is never written to `localProgress` or submitted. Spawn *timing* still follows each player's own play (pauses, boss kill speed), so two players' runs match draw-for-draw, not second-for-second.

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
  completedObjectives: {},   // objectives done in the current wave
  objectiveWave: 1,          // current objective wave (M6)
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
  // Perks (src/game/perks.js)
  perks: {},                 // perk id -> times picked this run
  perkDraft: null,           // perk ids on offer, while a draft is open
  steadyHandHits: 0,         // hits left with Steady Hand's wider window
  tempoHolds: 0,             // boss defeats left that don't raise the tempo
  secondChanceUsed: false,   // Second Chance used in this boss fight
}
```

### Store Actions

| Action | Purpose |
|---|---|
| `setDifficulty(d)` | Set difficulty before starting |
| `startJourney(ms)` | Reset state, mark active, set first boss spawn (3.5 s) |
| `journeyPress(ms, aim)` | Judge a press (one per window) for HIT or an orb click: on-window orb clicks also count as that second's hit; off-window orb clicks take the orb with outcome `'ignored'` (never a miss). Returns any boss defeated by this press |
| `takeAim(aim)` | Take the aimed boss orb, or store the aimed power-up orb in a free slot (called by `journeyPress` for aimed clicks) |
| `activatePowerUp(slot)` | Use the power-up in a slot (not a press); refused while frozen, or for a Shield while one is up |
| `tick(ms)` | One game-loop step (see [Game Loop Internals](#️-game-loop-internals)) |
| `journeyMiss()` | Handle miss — shield check, life deduction |
| `endJourney(ms)` | Compute `scoreBreakdown` and `finalScore`, mark ended |
| `spawnBoss(elapsedMs)` | Pick mini-boss by survived time, apply difficulty ramp, set its deadline |
| `checkBossProgress({ targetCs })` | Evaluate hit-boss progress (chainHit, halfSecondHit on .50 only, blindHit); returns the boss if defeated |
| `syncHalfSecond()` | Re-derive `forceHalfSecond` (Phantom Lord or Pendulum up) |
| `defeatBoss()` | Apply boss rewards (+50, +1×, tempo +1), schedule next spawn (4.5 s); no perk draft |
| `spawnBossOrb()` | Add a clickable boss orb for orbCollect bosses |
| `removeExpiredBossOrbs()` | GC expired boss orbs |
| `spawnFloatingTarget()` | Add a floating orb (if < 2 exist) |
| `removeExpiredTargets()` | GC expired floating targets |
| `checkObjectiveCompletion(id)` | Check the current wave's objective, queue its special boss, roll into the next wave when all three are done |
| `tryOfferSpecialBoss(totalSecs)` | Show special boss offer if timing conditions met |
| `acceptSpecialBoss()` | Accept offer → ×3 multiplier for 60 s + visual effects |
| `declineSpecialBoss()` | Decline offer → continue normally |
| `advanceSpecialBoss()` | One step toward the special boss's goal; defeats it at the goal |
| `defeatSpecialBoss()` | Win the special boss early (×3 keeps running) and open the perk draft (the only trigger) |
| `clickReaperOrb(id)` | Destroy a reaper orb (counts toward the Soul Reaper's goal) |
| `removeExpiredReaperOrbs()` | Drop expired reaper orbs; at most one `journeyMiss()` |
| `openPerkDraft()` | Draw up to 3 perks the run can still take into `perkDraft` (nothing if one is already open or none are left). Called only by `defeatSpecialBoss()` |
| `pickPerk(id)` | Take a perk from the open draft (`applyPerkPick()`), close it |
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
| Power-up slots | `useJourneyStore.js` | `POWERUP_SLOTS` | `2` (+1 with Extra Pocket) |
| Perk draft size | `src/game/perks.js` | `PERK_DRAFT_SIZE` | `3` |
| Steady Hand | `src/game/perks.js` | `STEADY_HAND_BONUS_CS` / `STEADY_HAND_HITS` / `STEADY_HAND_MAX_STACKS` | `+1` cs for `20` hits, up to `3` picks |
| Long Shield / Long Double | `src/game/perks.js` | `LONG_SHIELD_BONUS_MS` / `LONG_DOUBLE_BONUS_MS` | `+5000` / `+5000` ms |
| Perfect Chain | `src/game/perks.js` | `PERFECT_CHAIN_EVERY` / `PERFECT_CHAIN_POINTS` | `+10` pts per `5` PERFECTs in a row |
| Slow Creep | `src/game/perks.js` | `SLOW_CREEP_BOSSES` | `1` boss defeat without a tempo step |
| Heart at a Price | `src/game/perks.js` | `HEART_PRICE_TEMPO` | `+1` life, `+1` tempo level |
| Extra Time | `src/game/perks.js` | `EXTRA_TIME_MS` | `+5000` ms per mini-boss |
| Starting tolerance | `src/game/judge.js` | `JOURNEY_TOLERANCE_CS` (column 0 of the table) | `10` / `5` / `0` cs |
| Multiplier step | `src/game/judge.js` | `MULTIPLIER_STEP` | `+0.5` |
| Multiplier cap | `src/game/judge.js` | `MAX_MULTIPLIER` | `5` |
| Multiplier decay time | `src/game/judge.js` | `DECAY_AFTER_MS` | `1500` ms |
| Inactivity penalty time | `useJourneyStore.js` | `INACTIVITY_PENALTY_MS` | `5000` ms |
| Inactivity warm-up grace | `useJourneyStore.js` | `INACTIVITY_WARMUP_MS` | `8000` ms |
| Game loop tick rate | `useJourneyGame.js` | `setInterval` → `tick()` | `250` ms |
| First boss spawn delay | `useJourneyStore.js` | `FIRST_BOSS_DELAY_MS` | `3 500` ms |
| Boss spawn delay (gap) | `useJourneyStore.js` | `BOSS_SPAWN_DELAY_MS` | `4 500` ms |
| Boss time limit slack | `useJourneyStore.js` | `BOSS_TIME_SLACK_MS` (`getBossTimeLimitMs()`) | `10 000` ms on top of the boss's work |
| Boss difficulty ramp | `useJourneyStore.js` | `BOSS_RAMP_START_SECS` / `BOSS_RAMP_STEP_SECS` (`spawnBoss()`) | `+1 every 50 s after 75 s` |
| Sentinel base requirement | `useJourneyStore.js` | `MINI_BOSSES[0].baseRequirement` | `3` hits |
| Bucky base requirement | `useJourneyStore.js` | `MINI_BOSSES[1].baseRequirement` | `4` orbs |
| Stone Golem base requirement | `useJourneyStore.js` | `MINI_BOSSES[2].baseRequirement` | `6` hits |
| Chrono Dragon base requirement | `useJourneyStore.js` | `MINI_BOSSES[3].baseRequirement` | `8` orbs |
| Sentinel / Bucky unlock | `useJourneyStore.js` | `MINI_BOSSES[0-1].minTime` | `0` s |
| Stone Golem / Chrono Dragon unlock | `useJourneyStore.js` | `MINI_BOSSES[2-3].minTime` | `35` s |
| Boss defeat score bonus | `useJourneyStore.js` | `BOSS_DEFEAT_POINTS` | `+50` |
| Boss defeat mult bonus | `useJourneyStore.js` | `defeatBoss()` | `+1` (max 5) |
| Boss defeat anim duration | `useJourneyStore.js` | `defeatBoss()` setTimeout | `2000` ms |
| Objective: Power-ups | `useJourneyStore.js` | `OBJECTIVES[0].target` | `4` |
| Objective: Hits | `useJourneyStore.js` | `OBJECTIVES[1].target` | `40` |
| Objective: Bosses | `useJourneyStore.js` | `OBJECTIVES[2].target` | `3` |
| Max objective bonus | `useJourneyStore.js` | `OBJECTIVE_BONUS_MAX` | `150` pts |
| Target spawn interval | `useJourneyStore.js` | `POWERUP_SPAWN_MIN_MS` / `POWERUP_SPAWN_JITTER_MS` | `5 000 – 8 000` ms |
| Max floating targets | `useJourneyStore.js` | `spawnFloatingTarget()` | `2` |
| Target expiry | `useJourneyStore.js` | `spawnFloatingTarget()` | `6000` ms |
| Target collect window | — | Clickable anytime (on `:00` also counts as a HIT press) | — |
| 2× Points duration | `useJourneyStore.js` | `POWERUPS[0].duration` | `10 000` ms |
| Shield duration | `useJourneyStore.js` | `POWERUPS[1].duration` | `15 000` ms |
| Special boss ×3 / duration | `useJourneyStore.js` | `SPECIAL_BOSS_POINT_FACTOR` / `SPECIAL_BOSS_DURATION_MS` | `3` / `60 000` ms |
| Special boss offer gating | `useJourneyStore.js` | `SPECIAL_BOSS_MIN_PLAYTIME_SECS` / `SPECIAL_BOSS_COOLDOWN_SECS` | `> 25` s playtime, `> 12` s cooldown |
| Lich King streak | `useJourneyStore.js` | `LICH_KING_STREAK` | `10` hits |
| Phantom Lord goal | `useJourneyStore.js` | `PHANTOM_LORD_HITS` | `8` hits on `.50` |
| Soul Reaper goal | `useJourneyStore.js` | `SOUL_REAPER_ORBS` | `6` orbs |
| Reaper orb lifespan | `useJourneyStore.js` | `REAPER_ORB_LIFESPAN_MS` | `8000` ms |
| Efficiency floor | `src/game/judge.js` | `MIN_EFFICIENCY` | `0.01` |

---

*The in-game rules panel (`JourneyRulesPanel.js`) reads these constants directly, and `src/components/RulesPanel/rulesPanels.test.js` checks that it does.*
