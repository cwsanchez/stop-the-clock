# Stop the Clock! — Game-Design & Code Analysis

*Snapshot of `main` at `d1f099c5` (after Milestone 3). Every claim is tied to a file and line in that commit. Where a number is an estimate rather than something read from code, it says so.*

---

## TL;DR

- **The core verb is strong.** Stopping a clock on `:00` is instantly readable, and since Milestones 1–3 it is judged fairly (`getElapsedNow()` in `src/stores/useTimerStore.js:12`). The new early/late readout (`src/utils/pressOffset.js`) is the best feedback in the game.
- **The scoring modes (Fever, Journey) can be exploited and feel random in places.** Nothing limits you to one hit per second, so mashing inside the `:00` window multiplies both points and "efficiency". The multiplier decay is checked by a 250 ms poll, so a correct rhythm can still reset your multiplier.
- **Journey has the most content and the most balance problems.** Boss points are counted twice. Boss-defeat feedback never fires. Beating the Lich King early *ends* your ×3 bonus. Difficulty doesn't change the score, so Easy wins the leaderboard. The in-game rules list the wrong objective targets.
- **The biggest code risk is score integrity and persistence, not rendering.** Scores are trusted from the client. The submit path reads the *daily* view and writes the *all-time* row, which can overwrite a better all-time score with a worse one.
- **Recommended order:** (M4) make scoring fair and correct, (M5) rework Journey's pacing and feel, (M6) add reasons to come back (daily seed, share cards, verified boards).

---

## 1. Mode-by-mode: what's fun, what isn't, and expected frustrations

### Classic (`src/components/App/App.js`, `src/utils/formatTime.js:15`)

**What works**
- One rule, one button, one number. Tension rises naturally as the streak grows because one miss wipes it out (`App.js:419-426`).
- The press-offset readout ("Early by 0.02s", `App.js:44-67`) turns a miss into information, so you want to go again.
- Judging uses the exact input time, and the clock freezes on the judged value (`useTimerStore.js:32-40`), so the player trusts the result.

**What doesn't**
- **It's a memorised 1-second interval, not a reaction test.** `handleChain` resets to 0 and restarts (`App.js:468-473`), so every attempt aims at `00:01.00`. After a few minutes this becomes metronome practice with no variety.
- **The window is 10 ms, which is shorter than one display frame.** At 60 Hz a frame lasts ~16.7 ms, so `:00` is only on screen in roughly 60% of seconds (estimate: 10/16.7). Players will report "it never showed 00, how was I supposed to hit it?" The game is really anticipation, but nothing tells them so.
- **The keyboard flow breaks after every success.** In `stopped-success`, none of Submit, Chain or Reset is marked `primary` (`src/components/Controls/Controls.js:556-569`), so Space/Enter does nothing. Keyboard players have to reach for the mouse to Chain, which costs time on every hit and kills the rhythm.
- Scoring is all-or-nothing: a 1 cs miss counts the same as a 49 cs miss. There's no reward for getting closer.

**Expected frustrations:** "`:00` never appeared"; "why doesn't Space chain?"; "same thing every time".

### Weenie Hut Jr (`formatTime.js:17`, ±5 cs)

**What works:** the window is 11× wider (110 ms), which makes this the real on-ramp. The extra confetti (`App.js:354-363`) suits its gentler tone.

**What doesn't**
- At an 11× wider window, good players sustain very long streaks, so a session becomes a long, low-tension grind with nothing in between. It's a separate leaderboard with no link back to Classic: nothing like "graduate to Classic" or "your Weenie accuracy suggests you're ready".
- The name and SpongeBob framing (`README.md`, `ModeSwitcher.js:11`, `Timer.js` `WeenieBadge`) is an inside joke that can read as mocking players who choose the easy mode. It also borrows third-party IP. Consider a neutral name ("Relaxed", "Zen") and keep the joke as flavour text.

### Fever (`App.js:303-338`, `App.js:429-466`, `src/stores/useGameStore.js:66-131`)

**What works:** a continuous timer gives flow. The background, particles and timer escalate visually with the multiplier (`App.js:554-596`, `FeverParticles.js`, `Timer.js:378-432`), and the multiplier chime adds satisfying ramps.

**What doesn't**
- **The multiplier almost never climbs.** Only an *exact* `:00` (10 ms) adds +0.5× (`useGameStore.js:87-89`). Reaching 5× takes 8 perfects without any >1 s gap. Most runs will sit at 1×–1.5×, so the "NEON FIRE MODE" visuals (`App.js:75-81`) are content most players never see.
- **The multiplier can reset even when your rhythm is right.** Decay is checked by a 250 ms `setInterval` (`App.js:312-330`) whenever `elapsed − lastHit ≥ 1000`. Two legal near-hits, one at `:97` and the next at `:04`, are 1070 ms apart. The poll lands in that 70 ms gap about 28% of the time (estimate: 70/250). Whether you keep your multiplier depends on when the poll happens to run.
- **Mashing exploit.** `handleFeverHit` doesn't limit hits per second (`App.js:429-450`). Alternating Space and Enter avoids the repeat guard in `pressHandlers.js:63-66`, and on touch two fingers work. Either way you can land 2–3 hits inside one 110 ms near window. That inflates `feverTotal` *and* `efficiency = totalHits / totalSeconds` (`useGameStore.js:119`), so the final score grows roughly with the *square* of the mash rate.
- **A hard miss ends the run instantly** (`App.js:437-442`). One slip after a 3-minute run is brutal, and nothing (like a "last chance" or a shield) softens it.
- **The in-run "Points" is bigger than the final score.** Final = raw × efficiency, and efficiency ≤ 1 for honest play, so the end screen (`FeverEndScreen.js`) always shows a smaller number than the one you were watching. It feels like a penalty.
- **The "new best" confetti is misleading.** It fires on every perfect once raw `feverTotal > personalBest` (`App.js:460-465`), but `personalBest` is a *final*, efficiency-weighted score. You get celebrated mid-run for a best you then don't achieve.

**Expected frustrations:** "my multiplier dropped and I didn't miss"; "the score went *down* at the end"; "one mistake ended a 3-minute run".

### Journey (`src/components/JourneyMode/JourneyMode.js`, `src/stores/useJourneyStore.js`)

**What works:** it has the most systems and the most personality: lives, bosses with names and emoji, power-up orbs, objectives that unlock opt-in "special bosses" with visual effects (`JourneyMode.js:554-630`), and a difficulty choice. The opt-in special-boss offer (risk for ×3) is a good design idea.

**What doesn't**
- **The core challenge never escalates.** At minute 1 and minute 10 you do the same thing: hit `:00` once a second. Bosses only raise a counter (`useJourneyStore.js:225`), and none of them can hurt you (see §3). For skilled players the run becomes a test of patience.
- **Systems compete for the same input.** Collecting a power-up orb means *clicking* it within ±0.1 s of `:00` (`useJourneyStore.js:301-302`), and that click is not a HIT. So that second you either skip the HIT (multiplier reset, lower efficiency) or you HIT *and* click in the same window, which is awkward with mouse + keyboard and very hard on a phone.
- **Orb bosses (Bucky, Chrono Dragon) ignore timing entirely.** `clickBossOrb` has no `:00` check (`useJourneyStore.js:353-366`), so they are a separate whack-a-mole game.
- **You can't quit or pause.** `ModeSwitcher` is disabled while `journeyActive` (`ModeSwitcher.js:40`), and there's no End/Pause button. The only exits are losing all lives (deliberate misses) or reloading. Switching tabs costs a life, and the lost time drags efficiency down (§3).
- **The special-boss offer modal doesn't pause the game.** While it is open, `handlePrimaryActionKey` ignores Space/Enter (`pressHandlers.js:69`) and the overlay covers HIT, but the timer and inactivity check keep running (`JourneyMode.js:742-770`). Reading the offer can cost a life.

**Expected frustrations:** "I accepted the offer and lost a life"; "I can't leave"; "bosses don't feel like fights"; "the rules said 10 power-ups but it wanted 20".

---

## 2. Ten ideas to make it more engaging

| # | Idea | Category | Effort | Needs Supabase? |
|---|------|----------|:-----:|:---------------:|
| 1 | **Shareable result card** (emoji grid of offsets, e.g. `⏱️ Classic 12 🟩🟩🟨🟩…`, plus a "beat my score" URL) | Social | **S** | No (Web Share / clipboard) |
| 2 | **Hit-quality tiers + juice** (PERFECT / GREAT / GOOD labels, pitch rising with streak, `navigator.vibrate` on mobile, brief slow-mo on a new best) | Juice | **S** | No |
| 3 | **Accuracy stats + practice mode** (histogram of your offsets, mean ± spread, an "aim N ms earlier" hint, unscored practice with a ghost marker at `:00`) | Progression | **S–M** | No (local); optional sync |
| 4 | **Daily Challenge** (one seeded run per day; same target cs / mutators for everyone; only the first attempt counts) | Modes / Social | **M** | Optional: local works; a shared board needs it |
| 5 | **Mutators for Classic** ("Moving target": aim for `:37`; "Speed ×1.5"; "Blind": digits hide after 0.5 s; "Random start offset"), each adding a score multiplier | Modes | **M** | No |
| 6 | **Achievements + XP level with cosmetic unlocks** (timer skins, colour themes, sound packs) | Progression | **M** | No (local); sync to `profiles` later |
| 7 | **Ghost pace line** in Fever / Journey (your best run's score-over-time drawn behind the current one) | Progression / Social | **M** | No for your own ghost; yes for friends' |
| 8 | **Friend challenge links** (URL carries mode + seed + target score; result card shows win/lose) | Social | **S–M** | No for honour-system; yes for verified |
| 9 | **Journey roguelite perks** (after each boss, pick 1 of 3: +1 life, a wider window for 15 s, near-hits count as perfect for 10 s, …) | Progression / Modes | **L** | No |
| 10 | **Weekly leagues** (bronze → diamond tiers, promotion and relegation on weekly best) | Social | **L** | **Yes** (plus server-side validation, §4.1) |

Notes:
- Do #2 and #3 first: they are cheap, offline, and make the 10 ms skill *learnable*, which is Classic's biggest retention problem.
- #4 and #8 build on the same thing, a seeded run description. Build that once as `{mode, seed, mutators}`.
- Don't build #10 until scores can be trusted (§4.1).

---

## 3. Journey balance problems visible in the code

Ordered roughly by impact on the leaderboard.

1. **Mashing breaks scoring and bosses.** `handleHit` (`JourneyMode.js:873-906`) doesn't limit hits per `:00` window. Easy's window is 21 cs (210 ms, `JourneyMode.js:718-724`), long enough for 2–3 taps. Each extra tap:
   - adds `1 × multiplier` points (`useJourneyStore.js:135`);
   - raises `efficiency` above 1 (`useJourneyStore.js:196`), which multiplies *everything* (`:203-205`);
   - advances "Chain N hits" bosses (`hitsWithoutMiss`, `:149`, `:250`), so the Sentinel (3) and the Stone Golem at Easy (6) die in one or two windows;
   - advances the Hits objective and the Lich King's 10-streak (`:157-163`).

   **Fix:** count at most one hit per second index (`Math.round(ms / 1000)`). Treat extra presses in the same window as no-ops, or as misses.

2. **Difficulty doesn't affect score or leaderboard.** Easy (±10 cs), Normal (±5) and Insanity (exact) all submit to the same `journey` board with the same formula (`useJourneyStore.js:192-205`; `App.js:497`). A 21 cs window against a 1 cs window means Easy dominates. Insanity has another quirk: since `tolerance = 0`, every successful hit is "perfect", so it ramps the multiplier fastest but rarely survives long. **Fix:** apply a difficulty multiplier to the final score (e.g. ×1 / ×1.5 / ×3), or keep a separate board per difficulty (the `mode` column could become `journey:easy` etc.).

3. **Boss bonus is counted twice.** `defeatBoss` adds +50 to `journeyScore` (`useJourneyStore.js:267`). `endJourney` then adds another `bossesDefeated × 50` (`:204`). README and `src/docs/JourneyMode.md` describe a single +50. So each boss is worth 100 before efficiency, plus +1× multiplier.

4. **Boss-defeat celebration never fires.** `journeyHit` defers `checkBossProgress` with `setTimeout(…, 0)` (`useJourneyStore.js:154`), and that defers `defeatBoss` with another `setTimeout(…, 0)` (`:254`). `handleHit` checks `bossDefeatedAnimation` *synchronously* right afterwards (`JourneyMode.js:922-926`), so it's still `false`. The same happens with `clickBossOrb` → `handleClickBossOrb` (`useJourneyStore.js:364`, `JourneyMode.js:942-949`). `playBossDefeat` and `fireBossDefeatConfetti` effectively only fire when the player hits again during the 2 s defeat animation (`useJourneyStore.js:272-274`), i.e. late and at a random moment. The game's biggest payoff moment has no payoff.

5. **The multiplier can reset when the rhythm is right.** The decay rule `msSinceLastHit ≥ 1000` is checked by the 250 ms loop (`JourneyMode.js:772-774`), the same flaw as Fever. On Easy, a legal early-then-late pair of hits (`:92` → `:08`) is 1160 ms apart, so a reset is very likely (estimate: 160/250 ≈ 64%). The multiplier is the main score lever, so this is a big source of variance. **Fix:** decide decay at hit time: reset only if the player skipped a whole second index.

6. **Beating the Lich King early ends your reward.** Accepting a special boss grants ×3 for 60 s (`useJourneyStore.js:422`). The Lich King is defeated by 10 hits in a row (`:157-163`), which calls `defeatSpecialBoss` and clears `specialBossMultiplierEndMs` (`:443-450`). A skilled player wins in ~10 s and loses ~50 s of ×3. The best strategy is to miss on purpose. Phantom Lord and Soul Reaper have no win condition at all: they just expire (`JourneyMode.js:809-818`). Reaper orbs cost a life each when they expire, ignore the shield, give nothing when clicked, and lose lives silently with no flash or sound (`useJourneyStore.js:476-484`; `JourneyMode.js:794-802`). 2–3 orbs expiring in the same tick can take 3 lives at once.

7. **Mini-bosses can't fail and have no time limit.** There's no timeout or penalty while `currentBoss` is set (`JourneyMode.js:776-786`). Bosses are progress bars that hand out points and +1× (`useJourneyStore.js:262`). The difficulty ramp is +1 requirement every 90 s after 150 s (`:225`), which is very slow. Orb bosses need no timing at all (`:353-366`).

8. **Objective targets are unbalanced.**
   - **Hits (30)** finishes at ~30 s for anyone. It works as a tutorial, not an objective.
   - **Power-ups (20)** with orbs every 8–12 s (`JourneyMode.js:843`), at most 2 on screen, a 6 s lifetime (`useJourneyStore.js:281`, `:290`) and a ±0.1 s click window, needs ≥ ~200 s of *perfect* collection. A failed collect silently destroys the orb (`:322`, and `JourneyMode.js:929-940` gives no feedback), so in practice it's 5+ minutes. Phantom Lord is effectively unreachable.
   - The objective bonus is capped at 150 (`:201`), less than two bosses (§3.3).

9. **Power-ups overwrite each other, and shields are binary.** There's one slot: picking up 2× while shielded removes the shield (`shieldActive: target.powerUp.id === 'shield'`, `useJourneyStore.js:310-313`). A shield absorbs exactly one miss, including an inactivity tick (`:175-178`), so it can be spent while you're reading the special-boss modal.

10. **Efficiency punishes engaging with Journey's own systems.** Every second spent clicking boss orbs, power-up orbs or reaper orbs, reading the offer modal, or switching tabs counts toward `totalSeconds` (`useJourneyStore.js:194-196`) without adding hits. Bosses, orbs and specials should be the fun part, but the formula rewards ignoring them.

11. **Endurance beats skill.** For honest play, efficiency ≤ ~1 and raw points grow linearly with time × multiplier. Lives only drop on mistakes. A steady Easy player's score just keeps climbing with time spent, so the board rewards patience. **Fix:** escalate tempo (e.g. the clock speeds up, or the target cs moves, after each boss) so every run ends.

12. **The in-game rules are wrong.** `JourneyRulesPanel.js:35` says "collect 10 power-ups, land 15 hits"; the code has 20 / 30 (`useJourneyStore.js:28-32`). README's tuning table repeats the 10 / 15 / 4 numbers and gives the ramp as `floor(survivedSecs / 90)`, not the real formula at `:225`.

---

## 4. Top code-health risks

1. **Scores can't be trusted (high).** Every score is computed in the browser and written with `upsert` on `scores` (`useLeaderboardStore.js:244-258`). Under the RLS in `README.md` ("Users can update their own scores"), any signed-in user can write any `high_score` from the console. `ChallengeModal` (`src/components/ChallengeModal/ChallengeModal.js`) asks you to pick a displayed letter, which stops no one. Rate limiting is client-side (`useLeaderboardStore.js:204`, `:231-236`). Together with the mash exploits (§1, §3.1), the boards can't be trusted. **Mitigation:** submit through a Postgres RPC / Edge Function that takes the run log (hit timestamps, mode, seed), re-simulates or sanity-checks it, and does `greatest(old, new)` server-side. Remove direct `UPDATE` from RLS.

2. **Daily and all-time data are conflated (high, data loss).** `submitScore` reads the existing row from the **`leaderboard_daily` view** (`useLeaderboardStore.js:213-222`) and writes `max(existing.high_score, score)` to the **`scores` table** (`:240-258`). If the daily view only returns today's rows (its definition isn't in the repo, as README admits), the first submit of a day sees `existing = null` and **overwrites a higher all-time `high_score` with today's lower score**. Also, `fetchUserScores` reads the personal best from the daily view (`:310-316`, used by `App.js:190-194`), so a signed-in player's "Best" drops to 0 every midnight UTC. Their first hit then triggers the "new best" celebration (`useGameStore.js:46`). One row per user and mode can't hold both a daily and an all-time best. **Fix:** an append-only `runs` table, with daily and all-time boards as views/aggregates over it, and the `leaderboard_daily` definition committed as a migration.

3. **Game rules live in timers and components, with no tests.** Journey is a 1,156-line component (`JourneyMode.js`) whose rules run inside a 250 ms `setInterval` (`:742-822`). Store actions chain `setTimeout(…, 0)` (`useJourneyStore.js:154`, `:161`, `:165`, `:254`, `:276`, `:317`, `:364`, `:428`), which is what caused bug §3.4. Code mixes `Date.now()` (boss spawns, power-ups, specials) with the `performance.now()`-based game clock (hits, inactivity), so the two drift apart when the tab is hidden. Special-boss teardown is written twice (`useJourneyStore.js:440-451` vs `JourneyMode.js:809-818`). **There are no tests for `useJourneyStore` or the Fever logic** (the test files cover only formatting, local progress, the Supabase proxy, press handlers, and App-level Classic/rules flows). **Fix:** extract a pure `judge(state, event, nowMs) → state'` reducer per mode, driven only by the game clock, and unit-test it. This would have caught §3.1, §3.3, §3.4 and §3.5.

4. **`App.js` does too much (735 lines).** It holds the Classic stop logic, Fever's game loop and hit judging, Supabase health and recovery, submit flow, local progress, confetti, and per-mode styling via nested ternaries (`App.js:589-594`, `:606`, `:632-640`, `:704-712`). Fever logic is split between `App.js` and `useGameStore.js`, while Journey owns its own loop. Adding a mode means touching about 10 places. **Fix:** a `MODES` config (tolerance, colours, copy, scorer, controls) plus one `<ModeRunner>` per mode.

5. **Docs and in-game text have drifted.** Examples: wrong objective numbers in the rules panel (§3.12); README says leaderboards "auto-refresh every 30 s", but the 30 s interval only updates the countdown (`useLeaderboardStore.js:325-330`) and refreshes come from the 60 s health probe (`App.js:277-281`); `src/docs/JourneyMode.md` ends "Last updated for … `cursor/journey-mode-boss-mechanics-6855` branch"; README calls the challenge modal an "anti-cheat gate". Wrong rules in-game are a player-facing bug. **Fix:** generate rules text from the same constants (`OBJECTIVES`, `POWERUPS`, tolerances).

6. **The Supabase workaround removes the auth lock.** `lock: async (_n, _t, fn) => fn()` (`src/lib/supabaseClient.js:29`) turns off supabase-js's cross-tab lock to avoid the idle deadlock. That can cause refresh-token races when two tabs refresh at once (refresh-token reuse → forced sign-out). There's also polling: on top of `focus`/`visibilitychange`/`pageshow`, a 60 s probe (`App.js:277`) makes 1 auth call + 4 leaderboard queries per minute per visible tab. **Fix:** upgrade supabase-js and re-test the original bug, or keep the no-op lock but limit token refresh to one tab (e.g. via `BroadcastChannel`).

7. **Module-level side effects.** `useLeaderboardStore.js:325` starts a `setInterval` at import time, even offline and in tests. `useSound` (`src/hooks/useSound.js`) keeps a 100 ms throttle *per hook instance* (`:19`), so `playSuccess` followed by `playNewBest` 200 ms later (`App.js:408-417`) can drop tones depending on timer jitter. The `AudioContext` is never `resume()`d if a browser creates it suspended.

8. **Toolchain is ageing.** `react-scripts` 5 (CRA) is no longer maintained, and lint only runs inside build/start (per `AGENTS.md`). Package name is still `js-react` (`package.json:2`). Moving to Vite + Vitest is a mechanical change that is cheaper now than after more modes exist.

9. **Leaderboard identity uses display names.** "(you)" highlighting and React keys use `displayName` (`Leaderboard.js:135`, `:138`), while names can be changed (`useAuthStore.js:164-198`). Return `user_id` and compare on that. *(Minor.)*

---

## 5. Recommended next 3 milestones

### Milestone 4 — Fair & correct scoring *(mostly offline; one Supabase fix)*

Goal: a score means the same thing for everyone, and the game does what its rules say.

- One hit per second window in Fever and Journey; decide multiplier decay at hit time instead of in the 250 ms poll (§1 Fever, §3.1, §3.5).
- Fix the boss double count, boss-defeat feedback, the Lich King reward, and silent reaper life loss (§3.3, §3.4, §3.6).
- Pause Journey while the special-boss modal is open and when the tab is hidden; add an End Run button (§1 Journey).
- Make Chain the keyboard primary action after a Classic/Weenie success (`Controls.js:139-144`).
- Apply a difficulty multiplier to Journey's score, or keep separate boards (§3.2).
- Extract pure `judgeFever` / `judgeJourney` reducers with unit tests. Generate rules-panel numbers from constants (§4.3, §4.5).
- Supabase: stop the daily/all-time overwrite (at minimum, read from `scores` in `submitScore` / `fetchUserScores`) and commit the `leaderboard_daily` SQL (§4.2).

**Exit criteria:** mashing gives no advantage (tested); every Journey constant shown in-game comes from code; no all-time score can go down.

### Milestone 5 — Journey 2.0: pacing & feel *(offline)*

Goal: every run escalates, ends, and has satisfying peaks.

- Tempo escalation after each boss (faster clock or a moving target cs) so skill, not patience, decides runs (§3.11).
- Make bosses threats: a time limit, failure costs a life, and orb bosses require `:00`-timed clicks (§3.7).
- Rebalance objectives: Hits 30 → ~60 or remove it; Power-ups 20 → ~6. Make power-up collection count as the second's HIT so systems stop competing (§3.8, §3.10).
- Power-up stacking or a two-slot inventory (§3.9).
- Juice pass (idea #2) and an end-screen breakdown that shows *why* the final score is what it is (raw → bonuses → × efficiency → × difficulty).
- Optional stretch: roguelite perk draft between bosses (idea #9).

**Exit criteria:** median Journey run on Normal ends within ~3–6 minutes (playtest target); boss defeats always celebrate on the defeating input.

### Milestone 6 — Reasons to come back *(Supabase for the shared parts)*

Goal: daily habit and sharing, on top of boards you can trust.

- Seeded run description `{mode, seed, mutators}`, then the Daily Challenge (idea #4) and challenge links (idea #8).
- Shareable result card (idea #1) and accuracy stats/practice (idea #3).
- Server-validated submissions via an RPC that receives the run log, plus an append-only `runs` table with daily and all-time views (§4.1, §4.2).
- Then achievements/XP (idea #6). Weekly leagues (idea #10) only after validation has run for a while.

**Exit criteria:** daily challenge playable offline (local board) and online (shared board); a tampered submission is rejected server-side.

**Status (Milestone 6, offline part):** done — the seeded run description (`getDailyRun()` in `src/game/daily.js` → `{ mode: 'journey', seed, date, mutators: { difficulty: 'normal' } }`), the Daily Challenge with a local best-of-day board (retries allowed rather than first-attempt-only, since the board is local), the share card (idea #1, emoji grid + canvas PNG, no URL yet) and the accuracy histogram (the stats half of idea #3). Deferred: challenge links (idea #8), the shared daily board, server-validated submissions / `runs` table (§4.1, §4.2), achievements / XP (idea #6), weekly leagues (idea #10) and practice mode.
