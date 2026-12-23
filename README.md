# ⏱️ Stop the Clock!

A precision-timing game where milliseconds decide everything. Built with **React 18**, **Zustand**, **Framer Motion**, and (optionally) **Supabase**.

> **Runs offline out of the box.** With no `.env`, all four modes are fully playable as a guest. Supabase is only needed for accounts and leaderboards.

> Hit the timer **exactly** when the centiseconds reach `:00`. Chain perfect stops, ride multiplier waves, defeat bosses, and climb the global leaderboard.

---

## 🎮 How to Play

1. **Sign in** with email + password to save scores, or play as a **guest** (scores won't be submitted). Without Supabase configured the app runs cleanly offline — Sign In, the Guest badge, and the leaderboard panel are hidden.
2. **Pick a mode** from the top bar — **Casual** (default), **Classic**, **Fever**, or **Journey**. Switching modes cleanly resets the clock and active run state (leaving saved bests and idle Casual/Classic streaks intact).
3. **Start** the timer and watch the centiseconds fly.
4. **Stop / Hit** when the display reads **:00** (or within tolerance, depending on mode).
5. **Submit** your score to the global leaderboard when you're done (when signed in).

**Tip:** Press **Space** or **Enter** to Start / Stop / Chain / HIT! when no text field or dialog has focus — a Casual or Classic streak plays entirely on Space. After a Casual or Classic miss, Space / Enter press **Try Again** to start a fresh attempt in one press (or press **R** to Reset back to idle). When a Fever or Journey run ends, Space / Enter / **R** press **Play Again**. All post-end retries wait 0.4 s (`RETRY_ARM_DELAY_MS` in `Controls.js`), and a held key never repeats, so the press that ended a run can't also wipe its result. On touch screens, Stop, HIT! and Chain register the moment your finger goes down.

**Fair timing:** The display is redrawn every animation frame, but every Stop / HIT! is judged on the exact `performance.now()` time of the input event, not the last painted frame — so a `:00` can't slip between frames. When the clock stops, it freezes on exactly the value that was judged.

---

## 🕹️ Game Modes

| Mode | Icon | Tolerance | Core Mechanic | Scoring |
|---|---|---|---|---|
| **Casual** *(default)* | ✨ | ±0.05 s (±0.1 s on Extra easy) | Forgiving Stop → Chain → Build streak; optional countdown | Streak count (Extra easy: unranked) |
| **Classic** | 🔥 | Exact `:00` only | Stop → Chain → Build streak | Streak count |
| **Fever** | ⚡ | ±0.05 s (±0.10 s on Easy) / exact (perfect) | Nonstop timer, multiplier ramp | `rawPoints × efficiency` (Easy: local best only) |
| **Journey** | ⚔️ | Varies by difficulty, narrows with every boss | 5 lives, timed mini-bosses, rising tempo, objectives, power-ups | `(raw + bonuses) × efficiency × difficulty` |

Each mode has its **own global leaderboard** and **per-user high score tracking** (when Supabase is configured).

### Classic

Stop the timer exactly on `:00`. Each success adds **+1** to your streak. One miss and the streak resets — submit before you lose it.

Two optional **Mutators** (also available in **Casual**; both OFF by default, freely combinable between runs, saved per mode on this device under `stc:v1:classicMutators` / `stc:v1:weenieMutators`):

- **Marked Target** — aims for a rotating non-`:00` centisecond (`:25`, `:33`, `:50`, `:66`, `:75`) shown in a glowing `TARGET :XX` badge; picks a new non-repeating target after every hit. Uses Classic's exact window or Casual's forgiving window (±0.05 s, or ±0.1 s on Extra easy). Early/late readouts and accuracy stats measure relative to the marked target.
- **Blind Finish** — hides only the centiseconds column (keeping minutes, seconds, and column width intact) for the final 35 cs before the target (`:65`–`:99` for `:00`, or the 35 cs preceding the Marked Target modulo 100, with a 200 ms grace period at the start of each run/Chain), snapping back immediately when you hit Stop.

Mutator runs are **unranked** (no leaderboard Submit) and track a separate local **Mutator Best** per mode and combination (`stc:v1:classicMutatorBests` / `stc:v1:weenieMutatorBests`), leaving your vanilla personal best and saved streak untouched.

### Casual ✨

The default landing mode (internal key `'weenie'` kept for backwards-compatible saved progress and settings). Same rules as Classic, but with **±0.05 s forgiveness** (centiseconds 0–5 or 95–99 count as a hit), extra confetti, and a warm amber stage. A dead-on hit on the target still earns a **PERFECT!**. Supports the same two optional **Mutators** as Classic (saved separately under `stc:v1:weenieMutators` with separate combo bests under `stc:v1:weenieMutatorBests`), respecting Casual's forgiving window and optional countdown.

Two options under the Start button, shown only before a game starts and saved on this device (`stc:v1:settings`):

- **Extra easy** doubles the window to **±0.1 s** (centiseconds 0–10 or 90–99), the same window Journey's Easy starts with. Extra easy runs are **unranked**: there is no Submit button ("Extra easy runs aren't ranked"), they never raise your Casual best, and a guest's saved streak is left alone (switching it on starts a fresh streak from 0; switching it off brings the saved one back). It's drawn as a pill switch but is a real checkbox underneath: Space toggles it and it shows a focus ring.
- **Countdown** (0–5 s in 0.5 s steps, default 0) gives you seconds to get ready: Start shows a 3… 2… 1… countdown and the clock starts when it reaches 0. Presses, Space and Enter during the countdown do nothing; Reset or switching mode cancels it. It applies to Start only; Chain restarts the clock straight away as before.

After a hit, **Chain** appears exactly where Stop was (same size, same spot) so a mouse player can keep clicking in rhythm; Submit and Reset sit below it. Classic uses the same fixed slot. Stop and Chain each ignore presses for 250 ms after they appear (`SLOT_ARM_DELAY_MS` in `Controls.js`), so a double click or double tap of Space can't stop and then instantly chain, or chain and then instantly stop.

### Fever 🔥

The timer **never stops**. Keep hitting at `:00` (or the Marked Target) to build **Heat**, trigger **Overdrive**, and rack up points.

| Hit Type | Effect |
|---|---|
| **Perfect** (exact target) | +1 × current multiplier (×2 in Overdrive), multiplier +0.5× immediately (max 5×); preserves current Heat pips |
| **Near** (±0.05 s, or ±0.10 s on Easy) | +1 × current multiplier (×2 in Overdrive) and adds 1 **Heat** pip; every **4 near-hits in a row** reset Heat to 0 and step multiplier +0.5× (max 5×) |
| **Skip** (1.5 s+ between hits) | Multiplier resets to 1× and Heat clears to 0, run continues |
| **Hard miss** (> ±0.05 s, or > ±0.10 s on Easy) | Absorbed by **Heat Shield** during Overdrive (drops to 3×); otherwise ends the run |
| **5 s inactivity** | Run ends (Heat Shield does not cover inactivity) |

**Heat Charge:** Every near-hit fills 1 of 4 **Heat** pips under the clock (`Heat 0/4` → `4/4`). Completing 4 near-hits in a row steps the multiplier +0.5× and resets Heat to 0; exact perfects still grant an instant +0.5× without breaking your near-hit streak. Multiplier decay or a Heat Shield save clears Heat to 0. Works identically on Normal and Easy Fever.

**5× Overdrive Wave & Heat Shield:** Reaching **5×** from below triggers a **12 s Overdrive Wave** (gold clock/HUD, countdown timer, and Heat Shield icon). Every hit during Overdrive awards **2× gold bonus points** (`multiplier × 2`). Overdrive also grants a **1-slip Heat Shield**: your first mistimed `HIT!` press during Overdrive is absorbed (`SHIELD SAVED!`), dropping the multiplier to **3×**, ending Overdrive, consuming the shield, and keeping the clock running (a second press in the same window is still ignored). A second slip — or any slip after Overdrive expires naturally after 12 s — ends the run. Climbing back to 5× later in the same run starts a fresh Overdrive Wave with a fresh Heat Shield.

**Difficulty (Normal / Easy):** choose before starting (saved on this device under `stc:v1:settings`). **Easy** widens the near-hit window from **±0.05 s** to **±0.10 s** (same forgiveness as Journey Easy; Perfect stays exact). Heat Charge, Overdrive Wave, Heat Shield, decay, inactivity timeout, and scoring work identically. Easy bests are kept separately on this device (`feverEasy` in `stc:v1:progress`) and aren't submitted to the Fever leaderboard.

**Fever Mutators (Marked Target & Blind Finish):** Both optional mutators from Casual / Classic are available on **Normal and Easy Fever** (freely combinable between runs, saved per device under `stc:v1:feverMutators`). **Marked Target** rotates the target centisecond (`:25`, `:33`, `:50`, `:66`, `:75`) after every hit without repeating twice in a row; **Blind Finish** hides centiseconds for the final 35 cs before the target (after a 200 ms grace period) and snaps back when the run ends. Mutator runs are **unranked** (no leaderboard Submit) and track separate local combo bests per Fever difficulty (`stc:v1:feverMutatorBests` / `stc:v1:feverEasyMutatorBests`), leaving vanilla Fever and Easy Fever bests untouched.

**Final Score** = `rawPoints × (totalHits / totalSeconds)`

During a run, each hit's timing shows under the clock (`PERFECT`, or e.g. `GREAT · 12ms early`). The mid-run **NEW BEST!** compares your best with what the run would score if it ended right now (the same efficiency-weighted formula, including doubled Overdrive points), never with the raw running total.

### Journey ⚔️

A gauntlet with lives, difficulty tiers (your pick is remembered on this device under `stc:v1:journeyDifficulty`), timed mini-bosses, run objectives, floating power-up orbs, and an efficiency-weighted final score. Every run starts with an **8 s warm-up grace** before the 5 s inactivity penalty begins (and shows an explicit status notice whenever inactivity costs a life or breaks a shield). Every boss you beat raises the **tempo**: the hit window narrows a little, so each run escalates and ends, and skill decides how long it lasts (a steady player's Normal run lasts about 3–6 minutes). Bosses that run out of time escape and cost a life. Power-ups go into two slots and are used when you choose (keys 1 / 2). When you accept a special boss and beat it, you draft one of three perks (below). Every hit is graded PERFECT / GREAT / GOOD (cosmetic). The end screen breaks the final score down step by step.

**Perk draft.** Only a special boss you accepted and then beat pauses the run (regular mini-boss defeats never do, so the run keeps flowing) and offers **3 random perks**; pick 1 and it lasts for the rest of the run. The clock and every timer stay frozen while you choose. A draft never repeats a card, never offers a perk you already own (Steady Hand can be taken up to 3 times), shows what's left when fewer than 3 remain, and is skipped once you own everything. Owned perks show as small pills under the power-up slots (hover one for its effect; the rules panel lists them all).

| Perk | Effect | Stacks? |
|---|---|---|
| 🎯 **Steady Hand** | Hit window 1 cs (10 ms) wider each side for your next 20 hits | Yes, up to 3 picks (+20 hits each) |
| 🎒 **Extra Pocket** | One more power-up slot (3 slots, key 3) | No |
| 🛡️ **Long Shield** | Shield lasts 5 s longer (15 → 20 s) | No |
| ⚡ **Long Double** | 2× Points lasts 5 s longer (10 → 15 s) | No |
| 🔗 **Perfect Chain** | +10 flat points for every 5 PERFECTs in a row | No |
| 💫 **Second Chance** | Your first missed press in each mini-boss fight costs no life | No |
| 🐢 **Slow Creep** | Your next boss defeat doesn't raise the tempo | No |
| 💔 **Heart at a Price** | +1 life now (can go past 5), but the tempo rises 1 level | No |
| ⏳ **Extra Time** | 5 s more to beat each mini-boss | No |

The numbers come from the constants in `src/game/perks.js`; the in-game rules panel reads them from there.

👉 **[Full Journey Mode deep-dive →](src/docs/JourneyMode.md)**

### What's new in M6 (Journey Expansion + Fever polish)

- **Two new mini-bosses** (6 bosses, 4 mechanics, each with its own arena):
  - 🕰️ **Pendulum** (from 20 s survived): land **4 hits on `.50`**. The target, beat pulse, stage beat and HUD move to the half second for the whole fight (the Phantom Lord's `forceHalfSecond`). A habit press on `:00` doesn't count but isn't a miss while Pendulum alone holds `.50`. With the Phantom Lord up too, one `.50` hit counts once for each, and `.50` stays until neither is left.
  - 🌁 **Veiled Clock** (from 45 s): land **3 hits** while the veil (M3's Blind Finish) hides the centiseconds for the 35 cs before the target. The boss card says so.
- **Objective waves:** after all three objectives, they roll into **Wave 2, 3…** with targets of `round(Wave 1 target × (1 + 0.5 × (N − 1)))` (power-ups 4/6/8…, hits 40/60/80…, bosses 3/5/6…), counted cumulatively so extra progress carries over. Each completion offers its special boss again, and the old 3-accepted cap is gone, so long runs keep earning perk drafts. The objective bonus stays capped at 150.
- **Daily Challenge Easy / Normal toggle:** the same seed for both, with a separate local best per difficulty. Saved Normal bests carry over unchanged.
- **Fever high-streak polish:** the clock no longer grows to 10rem (growth is capped at 1.08×, and the digits are sized to the card with container query units, so they fit a 360 px phone). The card no longer resizes every second (the "box shake"). The clock sway is capped at 1 px, the badge, bar and card glow pulses are slower, and the 3×+ glows are tighter. The glowing rectangle behind the minutes and seconds digits is gone: their roll animation had an `overflow-hidden` box that clipped the text-shadow. All of this respects reduced motion. The bounds live in `src/game/feverVisuals.js`.

### Daily Challenge 📅

One seeded Journey run per day, the same for everyone. Open it with the **Daily Challenge** button under the mode switcher (it shows today's date and your best today) or the card on Journey's start screen.

- **Format:** a Journey run on **Normal** by default, or **Easy** with the card's Easy / Normal toggle. Both use the same seed, so the boss order, power-ups and perk offers are identical; only the difficulty tuning (hit window, tempo steps, ×1 vs ×1.5 score) differs. During a daily run, every random draw Journey makes — which mini-boss appears, power-up timing / type / side / position, boss and reaper orb positions, and the perk draft — comes from a small seeded PRNG (mulberry32) instead of `Math.random`. The seed comes from your **local** date ("2026-12-16"), so everyone playing on that calendar day gets the same boss order, power-ups and perk offers. Each kind of draw has its own stream, so how many orbs you happened to see doesn't change which bosses or perks come next. Normal (non-daily) Journey runs still use `Math.random`, exactly as before.
- **Attempts:** retry as often as you like; your **best score of the day** counts (shown on the card and the end screen with your number of tries). With only a local board, "first attempt only" would just punish a misclick, so best-of-day is friendlier.
- **Kept apart:** daily scores are saved on this device only (`localStorage` key `stc:v1:daily`, the last 7 days, shown under "Recent days"), with a separate best and try count per difficulty (the card shows the selected one's; bests saved before Easy existed count as Normal). They are never sent to the leaderboards (no Submit button) and never change your normal Journey best.
- A run counts for the day it started on; a new day starts with a new seed and an empty best.

### Accuracy & sharing 📊

- **Accuracy histogram.** Every judged press is recorded (how early or late it was, in the centiseconds the clock shows). After the miss that ends a Casual / Classic streak, and on the Fever and Journey end screens, a small bar chart shows how your stops landed: early on the left, `:00` in the middle, late on the right, plus a line like "avg 18 ms late · 4 of 12 perfect". Recording never affects judging or scoring; the log starts fresh on Reset, a new run or a mode switch.
- **Share.** The same screens have a **Share** button. It draws a result card (title, mode — with Extra easy / Daily when relevant — score or streak, histogram, accuracy, date, and the game URL) and shares it with your device's share sheet. Where image sharing isn't available it shares the text, then copies it ("Copied!"), then downloads the PNG ("Saved image"). Closing the share sheet does nothing. The text includes the live game URL:

  ```
  ⏱️ Stop the Clock! Classic — Streak 12
  🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟥
  avg 3 ms late · 12 of 13 perfect
  stop-the-clock-three.vercel.app
  ```

  🟩 a perfect `:00`, 🟨 a hit off `:00`, 🟥 a miss (the last 30 presses).

---

## 🎯 Controls

| Phase | Button | Action |
|---|---|---|
| Idle | **Start** (Space / Enter) | Begin the timer |
| Running (Casual/Classic) | **Stop** (Space / Enter) | Attempt to stop at `:00` |
| Running (Fever) | **HIT!** (Space / Enter) | Register a hit |
| Running (Journey) | **HIT!** (Space / Enter) | Register a hit |
| Running (Journey) | **Power-up slots** (1 / 2, and 3 with Extra Pocket) | Use the stored power-up in that slot (not a hit; does nothing while paused) |
| Perk draft (Journey) | **Perk cards** (1 / 2 / 3, or tap) | Pick that perk. Arrow keys move between cards and Enter / Space take the focused one. Enter / Space on their own do nothing (so a HIT mashed as the boss falls can't pick), and these keys never use a slot or HIT |
| Running (Journey) | **Pause** (P) | Freeze the run; **Resume** (or P) carries on, **Restart** (or R) starts fresh immediately. Hiding the tab pauses too |
| Running (Journey) | **Restart** (Shift+R / corner pill) | Pauses and asks to confirm, then starts a fresh run (same difficulty or Daily; abandoned run isn't saved) |
| Running (Journey) | **End Run** | After a confirm, end the run with the score so far |
| Idle (Casual) | **Extra easy** checkbox, **Countdown** slider (arrow keys) | Wider window (unranked) / seconds to get ready before the clock starts |
| Countdown (Casual) | **Reset** | Cancel the countdown. Space / Enter and presses do nothing until the clock starts |
| Success (Casual/Classic) | **Chain** (Space / Enter), where Stop was | Restart timer, keep streak. Ignores presses for 250 ms after it appears |
| Any stopped state | **Submit** | Push score to leaderboard (when signed in; not on Casual Extra easy or mutator runs) |
| Any stopped state | **Reset** (R) | Clear score and return to idle |
| Miss (Casual/Classic) | **Try Again** (Space / Enter) | One-press retry into a fresh attempt (waits 0.4 s after the miss). **R** / **Reset** returns to idle |
| Fever run ended | **Play Again** (Space / Enter / R) | Back to Start Fever. Ignores presses for 0.4 s after the run ends |
| Journey run ended | **Play Again** (Space / Enter / R) | Back to Journey start screen. Ignores presses for 0.4 s after the run ends |
| After a streak ends / end screens | **Share** | Share the result card (or copy / download it) |
| Journey start screen | **Play Daily** | Start today's Daily Challenge |

Journey Mode also has **floating orbs** on the left/right edges. Tap one anytime to store its power-up in a free slot (tapping on `:00` also counts as the second's hit; off `:00` is never a miss). With all slots full the orb stays put. Orb bosses' orbs work the same way — tap them anytime.

---

## 📊 Scoring Formulas

### Casual & Classic

```
score = consecutive successful stops (streak)
personalBest = max(score, previousBest)
```

### Fever

```
rawPoints   = Σ (1 × multiplierAtHit)
efficiency  = totalHits / totalSeconds
finalScore  = rawPoints × efficiency
```

### Journey

```
rawScore       = Σ (1 × multiplierAtHit × pointMultiplier) + Perfect Chain perk points
bossBonus      = bossesDefeated × 50
objectiveBonus = (powerUpPct + hitsPct + bossesPct) / 3 × 150
efficiency     = totalHits / totalSeconds

finalScore     = (rawScore + bossBonus + objectiveBonus) × max(efficiency, 0.01) × difficultyMultiplier
```

*`pointMultiplier` is 2 while a used ⚡ 2× Points is running (×3 more during a special boss's bonus), otherwise 1. `difficultyMultiplier` is 1 / 1.5 / 2 for Easy / Normal / Insanity (`DIFFICULTY_SCORE_MULTIPLIERS` in `src/game/judge.js`). `journeyScoreBreakdown()` computes every step; the end screen shows those same numbers and the final score is its `final`.*

In Fever and Journey only the first press in each `:00` window is judged; extra presses in the same window are ignored. The multiplier resets on a hit that comes 1.5 s or more after the previous hit (i.e. you skipped a second). Both rules live in `judgePress()` in `src/game/judge.js`.

---

## ✨ Features

- **4 Game Modes** — Casual (default), Classic, Fever, Journey
- **Supabase Auth** — Email/password sign-up, guest mode when configured (hidden offline)
- **Global Leaderboards** — Separate tab per mode (top 50 each) when Supabase is configured; hidden offline so the game card centers cleanly. Fetched on load, after each submit, when the tab regains focus or becomes visible, and by a 60 s health check while the tab is visible
- **Per-User Scores** — High score + best streak saved per mode in Supabase
- **Precision Timer** — `requestAnimationFrame` display + inputs judged on exact `performance.now()` at the moment of input
- **Offline Play** — no backend required; Supabase only adds accounts + leaderboards
- **Local Progress & Retention** — offline / guest best score and current + best streak per mode saved on the device (`localStorage` key `stc:v1:progress`); post-run personal-best delta (`NEW BEST!` or distance short of best) across all four modes once a best exists, plus a local consecutive-day Daily Challenge streak
- **Non-intrusive Onboarding** — compact inline mode hints inside the idle card (hidden during active runs), with full scrollable rules always one click away behind the `(i)` button (never auto-opens)
- **Daily Challenge** — one seeded Journey run per local day (Normal, or Easy with the same seed), the same for everyone; best of the day kept locally per difficulty (`stc:v1:daily`), separate from leaderboards and personal bests
- **Accuracy Histogram** — how early / late your stops were, after a streak ends and on the Fever / Journey end screens
- **Share Card & Link Preview** — a canvas-drawn PNG result card (mode pill, gold DAILY pill + date for the Daily Challenge, and the live game URL), shared via the Web Share API with text / clipboard / download fallbacks; custom neon stopwatch favicon/app icons (`public/favicon.ico`, `logo192.png`, `logo512.png`) and Open Graph / Twitter Card preview (`public/og-preview.png`)
- **Press Readout** — after a Casual / Classic stop, shows how far off :00 you were ("Early by 0.03s", "Late by 0.02s", "Perfect"); in Journey every hit shows its tier and offset ("GREAT · 12ms early")
- **Dark Neon Theme** — Glowing timer, neon accents, parallax backgrounds
- **Sound Effects & Musical Flow Escalation** — Web Audio harmonic chimes that climb a lush 2-octave major pentatonic scale across streaks (wrapping an octave cleanly at high streaks), bloom into warm add9 chord swells at 5/10/15 milestones, Fever/Journey PERFECT chains, and NEW BEST!, layer a subtle `:00` rhythmic sub-pulse/tick as a streak builds (stopping immediately when stopped, paused, or muted), and release cleanly with a low-pass descending power-down on misses; master mute toggle in the header silences both SFX and music (remembered)
- **Background Music, per mode** — synthesized with Web Audio (no audio files), silent on menus until a run starts, all in G to sit under the pentatonic SFX chimes. A separate Music toggle in the header (remembered) mutes music only while keeping SFX on (master-unmuting restores the saved music preference), and music fades out when the tab is hidden.
  - **Fever & Journey: adaptive 120 BPM groove** — a soft bass pulse, warm pad, arpeggio and light hi-hat on a 16th-note grid. It builds from bass + pad, to adding arpeggio + hi-hat, to an energy layer as the Fever multiplier or Journey boss pressure rises; Journey ducks it on pause, perk drafts and special-boss offers. It fades out when the run ends.
  - **Casual & Classic: ambient bed** — a gentle, beatless pad (no bass pulse, hi-hats, percussion or arpeggio): slow chords (one every 8 s) that swell in and crossfade, quieter than the groove, so it never fights the start / stop rhythm or the click / chime SFX. Soft high shimmer layers join at streak 3 and 10. It starts with the first Start and plays continuously for as long as the streak lives — a little softer (never faint) while waiting on Chain, straight through each Chain without restarting — and fades out on a miss, Reset, leaving the mode, the Music toggle, master mute or a hidden tab. A Casual countdown is silent; the bed fades in as the clock starts.
- **Hit Juice & Micro-Animations** — clock-digit lock-in pop on hits, tactile press/ripple feel on primary buttons, smooth mode-colored glow swells on flow tier-ups; in Journey the clock shakes with a red flash on a lost life, the multiplier glows when it steps up, and a miss buzzes on phones that support vibration
- **Reactive Stage & Flow Tiers** — every mode's game card has a 60 fps `<canvas>` backdrop (`JourneyStageCanvas`, one engine with a theme per mode) that evolves continuously across **Flow Tiers** as consecutive hits build (Tier 0–1 calm motes + crisp shockwave → Tier 2 orbital light arcs + beat-synced motes → Tier 3 full-stage harmonic wave ripples + exact `:00` gold shimmer → Tier 4 "Zone" aurora ribbons + radiant radial bursts, settling smoothly back to calm on a miss), all within each mode's own palette. It never takes clicks, keeps a dark halo behind the digits, pauses in hidden tabs, and draws nothing animated with reduced motion
- **Boss Arenas (Journey)** — each of the 9 bosses cross-fades (~0.6 s) its own motif into the stage, tinting the flow look rather than replacing it, and dissolves back when the boss is beaten or escapes (`bossArenas.js`): The Sentinel violet iris arcs that tighten with your chain · Bucky emerald fireflies + forest aurora · Stone Golem amber hexagonal monolith lines thumping on the beat · Chrono Dragon crimson ember streaks + rim pulse · Pendulum blue swing track with brass end stops and a bob that ticks to alternate sides on every `.50` beat · Veiled Clock lavender mist rings and drifting fog · Phantom Lord fuchsia / cyan prism interference waves on the `.50` beat · Lich King mint frost aurora curtains + edge ticks · Soul Reaper crimson eclipse halo, falling ash and an obsidian vignette. Reduced motion shows a still gradient in the boss's colours. A special boss's ×3 timer, goal (with Phantom Lord's `.50` target) and escape notices share one compact strip above the boss card (it takes no space when there is nothing to show)
- **Celebrations** — glowing badges and ring bursts on the stage: **NEW BEST!** (plus confetti), streak milestones every **5 in a row** in Casual / Classic (a bigger burst every **10**), and **PERFECT!** for a dead-on :00 in Casual (every Classic hit is a dead-on :00, so Classic has no separate PERFECT) or a Fever PERFECT (**PERFECT ×N** on a streak; a Fever run's first new best shows NEW BEST! instead). Purely visual: decided after a hit is judged and scored
- **Reduced Motion** — honours the OS "reduce motion" setting: no clock pulse / shake, flashes, confetti, canvas animation or large movement; text labels, celebration badges (fade only) and sounds stay
- **Confetti** — Canvas Confetti particle explosions on personal bests and boss defeats
- **Responsive** — Fully playable on mobile and desktop
- **Smooth Animations** — Framer Motion throughout

---

## 🏗️ Architecture

```
┌─────────── App ───────────┐
│                            │
│  ModeSwitcher  UserHeader  │  ← mode select + auth
│       │            │       │
│  ┌────┴────┐  AuthModal    │
│  │ Router  │               │
│  ├─────────┤               │
│  │Casual/  │       │       │
│  │Classic/ │  Leaderboard  │  ← global rankings
│  │Fever    │  ChallengeModal│ ← quick human check before submit
│  │Journey  │               │
│  └────┬────┘               │
│       │                    │
│  Timer  Controls  Score    │
└────────────────────────────┘

Zustand Stores          Supabase
───────────────         ─────────
useTimerStore  ◄──────► useTimer hook (rAF loop)
useGameStore   ◄──────► Casual / Classic / Fever state
useJourneyStore◄──────► Journey mode state
useAuthStore   ◄──────► Supabase Auth
useLeaderboardStore ◄─► Supabase Postgres (scores, profiles)
```

### Zustand Stores

| Store | Purpose |
|---|---|
| `useTimerStore` | Elapsed time, running state, phase (`idle` / `running` / `stopped-success` / `stopped-fail`); `getElapsedNow()` for the exact time at input |
| `useGameStore` | Mode, score, personal best, Fever multiplier / total / efficiency |
| `useJourneyStore` | Lives, mini-bosses, objectives, power-ups, floating targets, difficulty, Journey scoring |
| `useLeaderboardStore` | Leaderboard fetch/submit, rate limiting, retries |
| `useRunStatsStore` | Each mode's judged press offsets for the current run / streak (accuracy histogram, share card) |
| `useAuthStore` | Supabase auth state, user profile, sign-in / sign-up / sign-out |

### Supabase Tables

| Table | Columns (key) | Description |
|---|---|---|
| `profiles` | `id`, `display_name` | User display names |
| `scores` | `user_id`, `mode`, `high_score`, `best_streak`, `updated_at` | Per-user high score per mode |
| `leaderboard_daily` | (view) | Daily leaderboard tab only (required for it; definition not included in this repo — see Supabase Setup) |

The daily leaderboard resets at midnight UTC. UI shows "Daily reset in Xh Ym".

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Framework | React 18 (Create React App) |
| State | Zustand 5 |
| Backend | Supabase (Auth + Postgres) |
| Styling | Tailwind CSS 3 |
| Animation | Framer Motion 12 |
| Icons | Lucide React |
| Effects | Canvas Confetti · Web Audio API |
| Timer | `requestAnimationFrame` + `performance.now()` |

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** 16+ and **npm** 8+
- *(Optional)* A **Supabase** project ([supabase.com](https://supabase.com)) — only for accounts and leaderboards

### 1. Clone & Install

```bash
git clone <repo-url>
cd js-react
npm install
```

### 2. Environment Variables (optional)

Skip this step to play offline: without these variables the app runs cleanly offline, hiding Sign In, the Guest badge, and the leaderboard panel.

To enable accounts and leaderboards, create a `.env` file in the project root (it is gitignored — never commit it):

```env
REACT_APP_SUPABASE_URL=https://your-project.supabase.co
REACT_APP_SUPABASE_ANON_KEY=your-anon-key
```

### 3. Supabase Setup (optional)

Run the following SQL in your Supabase SQL Editor:

> **Note:** the app also reads from a `leaderboard_daily` **view** for the **Daily** leaderboard tab only. That view is **required** for the Daily tab, but its definition is **not** included in this repo — create it to match the columns the client selects (`user_id`, `mode`, `high_score`, `best_streak`, `updated_at`, and a `profiles(display_name)` relation). Personal-best lookups and the pre-submit read in `submitScore` read the all-time `scores` table, and a submit never writes a `high_score` / `best_streak` lower than the stored one.

```sql
-- Profiles table
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL
);

-- Scores table (one row per user per mode)
CREATE TABLE IF NOT EXISTS scores (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('classic', 'weenie', 'fever', 'journey')),
  high_score NUMERIC NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  last_submit TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, mode)
);

-- Enable RLS
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE scores ENABLE ROW LEVEL SECURITY;

-- Policies (adjust to your needs)
CREATE POLICY "Public profiles are viewable by everyone"
  ON profiles FOR SELECT USING (true);

CREATE POLICY "Users can update their own profile"
  ON profiles FOR UPDATE USING (auth.uid() = id);

CREATE POLICY "Users can insert their own profile"
  ON profiles FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY "Scores are viewable by everyone"
  ON scores FOR SELECT USING (true);

CREATE POLICY "Users can insert their own scores"
  ON scores FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own scores"
  ON scores FOR UPDATE USING (auth.uid() = user_id);
```

### 4. Run

```bash
npm start          # Dev server on http://localhost:3000
npm run build      # Production build
CI=true npm test   # Run tests (non-interactive)
```

---

## 📁 Project Structure

```
src/
├── lib/
│   ├── supabaseClient.js          # Supabase client singleton + reconnect helper (`supabaseConfigured` flag)
│   └── dailyBest.js               # Daily Challenge bests per local date (localStorage, last 7 days)
├── game/
│   ├── judge.js                   # Pure scoring rules for Fever / Journey
│   ├── accuracy.js                # Press offsets → histogram bins, summary, emoji grid
│   ├── shareText.js               # Share result + text
│   ├── feverVisuals.js            # Clock size / shake / lock-in / card-glow bounds (Fever high-streak polish)
│   └── daily.js                   # Local date key, seed, mulberry32, seeded run description (Easy / Normal)
├── stores/
│   ├── useTimerStore.js            # Timer elapsed time & phase (Zustand)
│   ├── useGameStore.js             # Game mode, score, Fever state (Zustand)
│   ├── useJourneyStore.js          # Journey mode state — lives, mini-bosses, objectives, power-ups
│   ├── useLeaderboardStore.js      # Leaderboard CRUD + rate limiting (Zustand)
│   ├── useRunStatsStore.js         # Press offsets per mode for the current run (Zustand)
│   └── useAuthStore.js             # Supabase Auth wrapper (Zustand)
├── hooks/
│   ├── useTimer.js                 # requestAnimationFrame timer loop
│   └── useSound.js                 # Web Audio API oscillator-based SFX
├── utils/
│   ├── formatTime.js               # Time formatting + success-check with mode tolerance
│   ├── pressHandlers.js            # Press-on-pointerdown + Space/Enter primary-action helpers
│   ├── celebrations.js             # Which celebration a Casual / Classic hit earns (new best, milestone, PERFECT)
│   ├── shareCard.js                # Draws the PNG result card on an offscreen canvas
│   └── shareResult.js              # Web Share (files → text) → clipboard → download
├── components/
│   ├── App/App.js                  # Root layout, game orchestration, mode router
│   ├── Timer/Timer.js              # Large animated timer display
│   ├── Controls/Controls.js        # Start / Stop / Chain / HIT! / Submit / Reset
│   ├── ScoreDisplay/ScoreDisplay.js
│   ├── ModeSwitcher/ModeSwitcher.js # Mode toggle (Casual / Classic / Fever / Journey)
│   ├── UserHeader/UserHeader.js    # Auth status + sign in/out
│   ├── CelebrationBadge/CelebrationBadge.js # NEW BEST! / streak / PERFECT badge pop on the stage card
│   ├── AuthModal/AuthModal.js      # Email/password auth dialog
│   ├── ChallengeModal/ChallengeModal.js # Quick "what letter is this?" check before submit (not anti-cheat: scores aren't validated)
│   ├── Leaderboard/Leaderboard.js  # Multi-tab global leaderboard
│   ├── FeverRulesPanel/FeverRulesPanel.js
│   ├── FeverEndScreen/FeverEndScreen.js
│   ├── FeverParticles/FeverParticles.js
│   ├── RunSummary/                 # AccuracyHistogram, ShareButton, RunSummary (both together)
│   ├── DailyChallenge/DailyChallengeCard.js # Daily Challenge entry on Journey's start screen
│   └── JourneyMode/
│       ├── JourneyMode.js          # Journey layout (composes the pieces below)
│       ├── useJourneyGame.js       # Runs the store's tick() every 250 ms; HIT / orb / End Run handlers
│       ├── useJourneyPause.js      # Pause / resume (button, P key, hidden tab, offer modal)
│       ├── JourneyHud.js           # Lives, multiplier, clock, objectives, stats, flashes
│       ├── BossVisuals.js          # Mini-boss card + orbs, special-boss effects + banners
│       ├── PowerUps.js             # Power-up slots, running-effect pills, floating power-up orbs
│       ├── JourneyStageCanvas.js   # Reactive 60 fps stage canvas shared by all modes (themes: journey / fever / classic / weenie)
│       ├── stageMath.js            # Pure stage maths: beat, energy tiers, palettes, per-theme tuning
│       ├── stageFx.js              # Tiny emitter for hit / miss / orb / celebrate stage events (with a mode channel)
│       ├── bossArenas.js           # Pure boss arena configs, cross-fade maths and motif renderers (9 Journey bosses)
│       ├── SpecialBossOfferModal.js
│       ├── PauseOverlay.js         # Pause / End Run buttons, PAUSED and End Run dialogs
│       ├── DifficultySelect.js
│       ├── JourneyEndScreen.js     # Post-run stats & submit
│       └── JourneyRulesPanel.js    # In-game rules tooltip (numbers read from the constants)
└── docs/
    └── JourneyMode.md              # Journey Mode deep-dive for developers
```

---

## 🔧 How to Tweak the Game

All gameplay constants live in a handful of files — no hunting required.

### Timing & Tolerance

| What | File | Detail |
|---|---|---|
| Hit tolerance (Casual/Classic) | `src/utils/formatTime.js` | `STOP_TOLERANCE_CS` / `getStopToleranceCs()` / `isStopSuccess()` — Casual (`weenie`) 5 cs (Extra easy 10 cs), Classic 0 |
| Hit tolerance (Fever) | `src/game/judge.js` | `FEVER_TOLERANCE_CS` (5 cs, Normal), `FEVER_EASY_TOLERANCE_CS` (10 cs, Easy), `getFeverToleranceCs()` |
| Casual countdown | `START_GAP_MAX_MS` / `START_GAP_STEP_MS` in `src/stores/useSettingsStore.js`; steps in `src/game/countdown.js` | 0–5 000 ms in 500 ms steps, default 0; saved as `weenieStartGapMs` |
| Journey tolerance (start of run) | `src/game/judge.js` | `JOURNEY_TOLERANCE_CS` — Easy 10, Normal 5, Insanity 0 (column 0 of the tempo table) |
| Journey tempo table | `src/game/judge.js` | `TEMPO_TOLERANCE_CS` — window per tempo level: Easy 10 → 2 cs in 0.5 steps, Normal 5 → 2 cs in 0.2 steps, Insanity 0 |
| Journey post-cap tempo | `src/game/judge.js` | `POST_CAP_STEP_CS` / `MIN_TOLERANCE_CS` — after the table, −0.2 cs per boss down to 0.5 cs (Easy and Normal; Insanity stays exact). Max level: Normal 23, Easy 24 |
| Hit tiers (cosmetic) | `src/game/judge.js` | `HIT_TIERS` / `HIT_TIER_GREAT_FRACTION` — PERFECT = the target centisecond, GREAT = within half the window's reach, GOOD = the rest |
| Power-up / boss orb window | — | Clickable anytime (never a miss); tapping inside the hit window also counts as that second's hit |

### Multipliers & Scoring

| What | File | Detail |
|---|---|---|
| Multiplier step / cap | `MULTIPLIER_STEP` / `MAX_MULTIPLIER` in `src/game/judge.js` (both modes) | `+0.5` per perfect, max `5` |
| Fever Heat Charge / Overdrive | `src/game/feverHeat.js` | `FEVER_HEAT_MAX` (4 near-hits → +0.5×), `FEVER_OVERDRIVE_DURATION_MS` (12 000 ms), `FEVER_OVERDRIVE_POINT_FACTOR` (2×), `FEVER_SHIELD_DROP_MULTIPLIER` (3×) |
| Fever final score | `useGameStore.js` → `endFeverRun()` | `feverTotal × efficiency` |
| Journey final score | `journeyScoreBreakdown()` / `journeyFinalScore()` in `src/game/judge.js` | `(raw + bossBonus + objBonus) × max(eff, 0.01) × difficulty` |

### Journey Mode Tuning

| What | Constant / Location | Default |
|---|---|---|
| Starting lives | `STARTING_LIVES` in `useJourneyStore.js` | `5` |
| First boss spawn delay | `FIRST_BOSS_DELAY_MS` in `useJourneyStore.js` | `3 500 ms` |
| Boss spawn delay (gap) | `BOSS_SPAWN_DELAY_MS` in `useJourneyStore.js` | `4 500 ms` |
| Boss difficulty ramp | `BOSS_RAMP_START_SECS` / `BOSS_RAMP_STEP_SECS` in `useJourneyStore.js` | `+1` every 50 s after 75 s: `survivedSecs >= 75 ? Math.floor((survivedSecs - 75) / 50) + 1 : 0` |
| Boss time limit | `getBossTimeLimitMs()` / `BOSS_TIME_SLACK_MS` in `useJourneyStore.js` | requirement × (1 s per chain hit, or the orb spawn interval) + `10 000 ms` |
| Difficulty list / labels | `JOURNEY_DIFFICULTIES` / `getDifficultyLabel()` in `src/game/judge.js` | Easy, Normal (default), Insanity; picker, rules panel and end screen read it. An unknown key (e.g. the removed `weenieJr`) falls back to Normal |
| Tempo escalation | `TEMPO_TOLERANCE_CS`, `POST_CAP_STEP_CS`, `MIN_TOLERANCE_CS` in `src/game/judge.js` | +1 level per boss defeated; an SD 5 ms player's Normal run ends in a median ~3–6 min |
| Power-up slots | `POWERUP_SLOTS`, `activatePowerUp()` in `useJourneyStore.js` | `2`; keys 1 / 2 |
| Special boss offer gating | `SPECIAL_BOSS_MIN_PLAYTIME_SECS` / `SPECIAL_BOSS_COOLDOWN_SECS` in `useJourneyStore.js` | `> 25 s` playtime and `> 12 s` since last special boss |
| Special boss risk | `tick()` in `useJourneyStore.js` | not beaten within `SPECIAL_BOSS_DURATION_MS` (60 s) → escapes, −1 life (Shield blocks) |
| Floating target spawn interval | `POWERUP_SPAWN_MIN_MS` / `POWERUP_SPAWN_JITTER_MS` in `useJourneyStore.js` (spawned by `tick()`) | `5 000 – 8 000 ms` |
| Max simultaneous targets | `spawnFloatingTarget()` in `useJourneyStore.js` | `2` |
| Target expiry | `spawnFloatingTarget()` in `useJourneyStore.js` | `6 000 ms` |
| Inactivity penalty threshold | `INACTIVITY_PENALTY_MS` in `useJourneyStore.js` | `5 000 ms` |
| Inactivity warm-up grace | `INACTIVITY_WARMUP_MS` in `useJourneyStore.js` | `8 000 ms` (first inactivity check waits 8 s after run start) |
| Multiplier decay threshold | `DECAY_AFTER_MS` in `src/game/judge.js` (decided at hit time) | `1 500 ms` |
| Boss defeat rewards | `BOSS_DEFEAT_POINTS`, `defeatBoss()` in `useJourneyStore.js` | `+50 pts, multiplier +1, tempo +1` |
| Objective targets | `OBJECTIVES` in `useJourneyStore.js` | Power-ups 4 / Hits 40 / Bosses 3 |
| Objective bonus | `getObjectiveBonus()` / `OBJECTIVE_BONUS_MAX` in `useJourneyStore.js` | up to `150` |
| Special-boss goals | `PHANTOM_LORD_HITS` / `LICH_KING_STREAK` / `SOUL_REAPER_ORBS` in `useJourneyStore.js` | 8 hits on .50 / 10 in a row / 6 orbs |
| Power-up durations | `POWERUPS` array in `useJourneyStore.js` | 10 s / 15 s, from the moment the slot is used |
| Perk draft size | `PERK_DRAFT_SIZE` in `src/game/perks.js` | `3`, only after an accepted special boss is beaten |
| Perk values | `src/game/perks.js` (`STEADY_HAND_*`, `LONG_SHIELD_BONUS_MS`, `LONG_DOUBLE_BONUS_MS`, `PERFECT_CHAIN_*`, `SLOW_CREEP_BOSSES`, `HEART_PRICE_TEMPO`, `EXTRA_TIME_MS`) | see the perks table above |

### Mini-Bosses

Edit the `MINI_BOSSES` array at the top of `src/stores/useJourneyStore.js`. Each boss has:

```js
{
  id: 'sentinel',
  name: 'The Sentinel',
  emoji: '👁️',
  objective: 'chainHit',        // 'chainHit' | 'orbCollect' | 'halfSecondHit' (Pendulum) | 'blindHit' (Veiled Clock)
  baseRequirement: 3,           // +1 at 75 s survived, then +1 every 50 s
  minTime: 0,                   // seconds survived before it can appear (Pendulum 20, Golem / Dragon 35, Veiled Clock 45)
  twist: undefined,             // optional one-line twist shown on the boss card
}
```

### Power-ups

Edit the `POWERUPS` array in `src/stores/useJourneyStore.js`:

```js
{ id: 'doublePoints', name: '2× Points', emoji: '⚡', duration: 10000, color: '#fbbf24' },
{ id: 'shield',       name: 'Shield',    emoji: '🛡️', duration: 15000, color: '#3b82f6' },
```

Collected power-ups wait in `POWERUP_SLOTS` (2) slots (3 with the Extra Pocket perk) and their `duration` starts when the player uses one (`activatePowerUp()`). Each running effect has its own end time in `powerUpEndsAt`, so 2× and Shield run side by side.

### Leaderboard

| What | File | Default |
|---|---|---|
| Rate limit between submits | `useLeaderboardStore.js` | `5 000 ms` |
| Fetch timeout | `useLeaderboardStore.js` | `8 000 ms` (`FETCH_TIMEOUT_MS`) |
| Max retries | `useLeaderboardStore.js` | `2` |
| Daily-reset countdown tick | `useLeaderboardStore.js` (module-level `setInterval`; updates the countdown only, fetches nothing) | `30 000 ms` |
| Refetch / health check while visible | `App.js` health-probe effect | `60 000 ms` |

---

## 🤝 Multiplayer / Competing with Friends

1. Share the app URL with friends.
2. Each player creates an account (email + password).
3. Pick the same mode and try to out-score each other.
4. Check the **Leaderboard** tabs — each mode has independent rankings.

---

## 📝 License

MIT
