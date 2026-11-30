# Phase 1 Solo Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a desktop browser prototype where a guest plays Chococat through a complete Solo Practice run, from title screen to victory or defeat and back into a fresh run.

**Architecture:** Use a seeded, fixed-step TypeScript simulation for the run, and render it with Canvas 2D. Draw the observatory and combat in Canvas and use ordinary HTML for the title screen, controls, HUD, drafts, and summary. Browser time and input enter through the browser layer so a future room server can reuse the same simulation.

**Tech Stack:** Node.js 24, npm, Vite, TypeScript, Canvas 2D, Vitest, Playwright Chromium.

**Spec:** [Game specification](../../../spec.md), especially sections 2–6 and the **First playable milestone** in section 8. The plan uses the spec at commit `18dd854`.

## Global Constraints

- Guest Solo Practice is the playable mode for Phase 1. Its results belong to the current browser session. Account persistence, Workshop purchases, star rewards, online 1v1, and Duo belong to later phases.
- The player is Chococat. The arena is one **960 × 640** virtual observatory. Present the game on desktop with a keyboard and fit the complete arena and essential UI at **1024 × 720** and **1440 × 900**.
- Use **60 simulation ticks per active second**. Movement is **180 units per second** with a **12-unit** arena inset. Start with **100 HP** and the Comet Thread auto-attack.
- Include Ink Mites, Clockwork Beetles, and Lantern Moths. The Orrery Keeper appears at **2:00 active time**. Beating it alive wins the run. Aim for a roughly three-minute first run.
- Use the six-card milestone deck. The cards are Comet Thread, Lantern Orbit, Quick Wick, Soft Paws, Stardust Magnet, and Sturdy Heart.
- Show title, combat HUD, pause, three-card upgrades, and victory/defeat/abandonment summaries. Provide **Play Again** and **Main Menu**. Use original placeholder artwork and cues that remain readable during combat.
- Use the milestone overrides in this plan for Wave 4 at 2:00 and the first boss. The 2:30 Keeper, Paper Spider, Mirror Owl, later bosses, persistent settings screen, and online HUD are part of the wider spec.
- Use work-in-progress commits as indicated below. The implementation work starts from the repository's `main` and uses a dedicated feature branch.

## Review Focus

- **Tab focus changes while an input is held.** Clear held inputs on blur and pause when the page becomes hidden. Task 6 exercises the browser event.
- **Rendering stalls.** A stalled frame advances at most five ticks, and resuming never replays elapsed pause or draft time. Task 6 tests clock debt.
- **Targets or XP are tied.** Resolve the nearest target by spawn order and collect each pickup only once. Tasks 2 and 4 test these decisions.
- **Two thresholds share a tick.** The Keeper's arrival clears ordinary enemies without credit, and a simultaneous player/boss death produces defeat. Task 5 tests both.
- **Restart immediately after a run.** A replay starts a new run with no old selections, score, or active input. Task 6 tests the reset through the browser.

---

## Design and approach

The existing spec sets TypeScript and Canvas 2D as the initial direction. Pair Canvas with HTML so the fight can render inside a fixed virtual arena and the menus and drafts have native keyboard focus. A Canvas-only interface would require game code for focus and controls. A game engine could help with richer art tooling and effects once the prototype calls for them.

The player opens **Midnight Observatory**, presses **Play**, and chooses **Solo Practice**. The observatory uses a muted midnight-blue floor, a brass compass inlay, and dark framing. Give Chococat a blue circular P1 marker and an original, simple charcoal-cat placeholder sprite. Render hostile shots in coral with bright cores and an outline, friendly shots as slim gold streaks, XP as violet diamonds, and healing as mint hearts. The beetle draws a marked lane before charging. The Keeper's gap has a visible wedge before each volley. The HUD shows health and dash on the upper left, clock and wave at top center, XP and upgrades along the bottom, and a boss health bar below the clock during the fight.

The prototype uses the `spec.md` palette. Treat shake, detailed animation, and audio mix as later polish. Respect the browser's reduced-motion preference for any decorative trails or flashes introduced in Phase 1. Keep telegraphs visible in either setting.

### Planned files

| Paths | Responsibility |
|---|---|
| `package.json`, `package-lock.json`, `tsconfig.json`, `index.html`, `.gitignore` | Dependency lock, scripts, TypeScript and Vite entry, generated output exclusions |
| `src/game/types.ts`, `src/game/config.ts`, `src/game/rng.ts` | Simulation data types, versioned milestone constants, deterministic randomness |
| `src/game/run.ts`, `src/game/combat.ts` | Fixed tick orchestration, movement, damage, projectiles, outcomes, statistics |
| `src/game/enemies.ts` | Wave scheduling and regular enemy AI |
| `src/game/upgrades.ts` | Six-card catalog, XP thresholds, seeded draft generation, card effects |
| `src/game/keeper.ts` | Keeper phase, telegraph, and projectile pattern |
| `src/main.ts`, `src/browser/input.ts`, `src/browser/clock.ts` | Browser entry, keyboard state, frame-to-tick bridge and focus handling |
| `src/browser/render.ts`, `src/browser/ui.ts`, `src/styles.css` | Canvas presentation, semantic controls, layout and visual states |
| `tests/sim/combat.test.ts`, `tests/sim/enemies.test.ts`, `tests/sim/upgrades.test.ts`, `tests/sim/keeper.test.ts`, `tests/sim/clock.test.ts` | Behavior tests using deterministic state and ticks |
| `playwright.config.ts`, `tests/e2e/solo.spec.ts` | Browser smoke test through the normal entry point |
| `README.md` | Local setup, controls, phase scope, and verification commands |

## Task 1 — Set up the project and guest entry screen

**Files:** Create the project configuration, `src/main.ts`, `src/browser/ui.ts`, `src/styles.css`, `playwright.config.ts`, and `tests/e2e/solo.spec.ts`.

**Interfaces**

- Produces `mountUi(root: HTMLElement, actions: UiActions): UiView`.
- `UiActions` starts with `onStartSolo(): void`. `UiView` starts with `showTitle(): void`, `showModeSelect(): void`, and `showRun(): void`. Tasks 5–6 extend the same interface.

- [ ] Create a minimal Vite TypeScript app at the repo root, preserving `spec.md`. Use `dev` for `vite`, `build` for `tsc --noEmit && vite build`, `test` for `vitest run tests/sim`, and `test:e2e` for `playwright test`. Pin resolved dependencies in `package-lock.json`. Configure one Playwright Chromium project with a Vite web server at `http://127.0.0.1:5173`.
- [ ] Write `guest can enter Solo Practice with a keyboard`. It must find the **Midnight Observatory** heading, use Tab and Enter on **Play** and **Solo Practice**, then assert that the run region and canvas are visible. At 1024 × 720 assert both horizontal and vertical document scroll ranges are zero.
- [ ] Run `npx playwright install chromium` once to set up the browser. Run `npm run test:e2e -- -g "guest can enter"` and confirm it fails because the title or mode entry is missing.
- [ ] Implement the title and mode screens with native buttons and visible focus. Selecting Solo Practice shows the run region and framed 960 × 640 canvas. When moving to a new menu or beginning a run, move focus to a meaningful control or to the play region.
- [ ] Run `npm run build` and `npm run test:e2e -- -g "guest can enter"`. Expect both to pass.
- [ ] Commit with `chore: scaffold solo prototype and guest entry`.

## Task 2 — Build deterministic player combat

**Files:** Create `src/game/types.ts`, `src/game/config.ts`, `src/game/rng.ts`, `src/game/run.ts`, `src/game/combat.ts`, and `tests/sim/combat.test.ts`.

**Interfaces**

- `createRun(seed: number): RunState` creates fresh state. `stepRun(run: RunState, input: RunInput): void` advances at most one active tick and mutates only the supplied run.
- `RunInput` has `moveX: number`, `moveY: number`, and `dashPressed: boolean`. Opposite directions cancel. Diagonal inputs normalize to length 1.
- `RunState` records `tick`, `player`, `enemies`, `projectiles`, `pickups`, `draft`, `stats`, and `status`. Status is `playing`, `paused`, `draft`, or `ended`. Use nullable `draft` and `outcome` fields until they exist. Stats track regular kills, boss kills, and damage dealt.
- `setPaused(run: RunState, paused: boolean): void` only changes between `playing` and `paused`. `nextRandom(state: number): { state: number, value: number }` returns the next 32-bit state and a value in `[0, 1)`. Keep wave and draft seeds in separate streams. Use a fresh seed for every run started in the browser and a fixed seed in tests.

- [ ] Write `moves_at_180_and_clamps_to_bounds`, `dash_uses_facing_and_protects_for_11_ticks`, `contact_iframes_block_hits_before_36_ticks`, `comet_thread_breaks_distance_ties_by_spawn_order`, and `pause_freezes_world_and_timers`. Assert x-distance 180 after 60 horizontal ticks, diagonal distance 180, center limits x ∈ [12, 948] and y ∈ [12, 628], default dash facing up, immunity during the dash, next dash at tick 192 after the first dash begins, HP sequence 100 → 91 → 91 → 82, and 12 damage to the nearer or earlier equal-distance target. After 600 paused step calls assert the same tick, positions, and cooldowns.
- [ ] Run `npm test -- tests/sim/combat.test.ts`. Expect the new cases to fail against the initial implementation.
- [ ] Implement movement, collision, and the weapon. Use rounded-up ticks for positive duration constants, so 0.18 s is 11 ticks, 0.6 s is 36, and 0.55 s is 33. Start dash cooldown when dash begins. Auto-fire only within **460 units**. Break distance ties by a monotonic enemy ID. Use deterministic order if several hits occur on one tick. Start the Comet Thread projectile at the muzzle with speed 520 units/sec and radius 3 units. Use circle hit tests and remove hostile projectiles only when they deal damage or expire. Track actual enemy health lost as damage dealt.
- [ ] Implement a repeatable 32-bit seeded RNG, for example xorshift32 with zero normalized to a fixed nonzero seed. Confirm the same seed and input sequence returns identical state.
- [ ] Run `npm test -- tests/sim/combat.test.ts` and `npm run build`. Expect both to pass.
- [ ] Commit with `feat: add fixed-step solo combat`.

## Task 3 — Populate three waves and enemy behaviors

**Files:** Create `src/game/enemies.ts` and `tests/sim/enemies.test.ts`. Modify `src/game/config.ts`, `src/game/types.ts`, `src/game/run.ts`, and `src/game/combat.ts`.

**Interfaces**

- `spawnScheduledBatch(run: RunState): void` uses active ticks and consumes only wave RNG.
- `updateEnemies(run: RunState): void` moves enemies, advances windups, and emits hostile projectiles. Enemy records expose a stable ID, kind, position, HP, and the active telegraph when present.
- Enemy damage resolution emits one XP pickup per defeated regular enemy. Every twelfth regular kill in the arena also emits a heart.

- [ ] Write `first_three_batch_compositions_match_clock`. Assert tick 180 has 2 mites, tick 1800 has 3 mites and 1 beetle, and tick 3600 has 3 mites, 1 beetle, and 1 moth. Assert identical seeded spawn positions in two runs even if their draft RNG states differ. In the test that calls only the regular scheduler, assert the last composition repeats beyond 2:00.
- [ ] Write `beetle_commits_to_its_marked_lane`, `moth_fires_three_after_21_tick_windup`, and `twelfth_regular_kill_drops_one_heart`. Move Chococat after the beetle warning and assert the charge direction stays locked. Check that a Moth's three shots deal 9 damage each and that the first 11 regular kills yield zero hearts.
- [ ] Run `npm test -- tests/sim/enemies.test.ts`. Expect the new cases to fail before AI is wired.
- [ ] Implement batches every **3 active seconds**, starting at **0:03**, using the spec's first three batch compositions. For Phase 1 keep using the 1:00 composition after 2:00. Before the Keeper's special entry and wave suppression are wired in Task 5, the regular scheduler alone follows this cadence throughout. Scale newly spawned enemy HP with `ceil(baseHp × (1 + floor(activeSeconds / 60) × 0.10))`. Base HP/contact damage/XP are **20/8/2**, **34/12/3**, and **24/8/3**, respectively. Use the spec's **210-unit** Beetle trigger, **39-tick** windup, **260-unit** maximum charge, and **45-tick** recovery. A Moth keeps near 200–260 units, fires a fan every **144 ticks**, and warns for **21 ticks**. Initial tuning choices for unspecified values are mite speed 85, beetle approach 65 and charge 360, moth speed 75 and shot speed 175, in units per second, with fan offsets −18°, 0°, +18°. Use contact radii 8, 14, and 11 units for the three enemies and a 5-unit radius for Moth bullets.
- [ ] Enforce the spec's **120 regular enemies** and **480 hostile projectiles** caps by removing the oldest corresponding entity without rewarding it. A heart expires after **20 active seconds**. Use a finite lifetime or arena exit for projectiles.
- [ ] Run `npm test -- tests/sim/enemies.test.ts` and `npm test`. Expect all cases to pass.
- [ ] Commit with `feat: add observatory waves and enemy attacks`.

## Task 4 — Add XP, healing, and upgrade drafts

**Files:** Create `src/game/upgrades.ts` and `tests/sim/upgrades.test.ts`. Modify `src/game/types.ts`, `src/game/run.ts`, and `src/game/combat.ts`.

**Interfaces**

- `UPGRADE_IDS` defines the six Phase 1 card IDs. `chooseUpgrade(run: RunState, draftId: number, upgradeId: UpgradeId): boolean` applies one valid current offer and reports whether it was accepted.
- `RunState` exposes `level`, `xp`, `ranks`, and `draft`. A draft has `id: number` and exactly three distinct `options`. Task 6 renders these options from the catalog and calls `chooseUpgrade`.

- [ ] Write `collects_thirty_xp_then_offers_three_drafts`, `offer_contains_three_distinct_replayable_cards`, and `stale_or_double_choice_cannot_apply_twice`. Assert 30 XP at level 1 reaches level 4 through three drafts, with zero excess XP. Assert three unique Phase 1 IDs per offer and identical offer sequences for identical seeds. While a draft is open, assert 600 step calls leave the tick unchanged. Assert the same draft ID cannot grant a second rank, even when another draft immediately follows.
- [ ] Write `upgrade_ranks_change_combat_stats` and `hearts_only_heal_a_living_injured_player`. Check Comet damage 12 → 16, rank 3 Orbit has two lanterns, rank 1 Quick Wick multiplies the applicable interval by `1/1.12` before tick rounding, rank 1 Soft Paws divides 3.2 s by `1 + 0.16/1.07` before tick rounding, rank 1 Magnet adds 24 units, and rank 1 Heart raises 95/100 HP to 105/110. Confirm a heart takes 95/100 to 100/100 and remains unconsumed at full health or 0 HP.
- [ ] Run `npm test -- tests/sim/upgrades.test.ts`. Expect failure before picks and pickups are implemented.
- [ ] Implement the six cards using the formulas and rank breakpoints in spec section 4. Quick Wick affects Comet Thread in this milestone. Store XP from pickups once, carry excess, and queue a draft for each crossed threshold (6, 10, 14, …). The **48-unit** initial pickup radius attracts XP. As initial tuning, move attracted stardust at 240 units/sec and put lanterns on a 56-unit orbit with a 1.8-second period. Solo drafts have no timeout. Selecting the final queued draft returns to `playing`.
- [ ] Run `npm test` and `npm run build`. Expect all cases and compilation to pass.
- [ ] Commit with `feat: add stardust and six solo upgrades`.

## Task 5 — Implement the Orrery Keeper and run outcomes

**Files:** Create `src/game/keeper.ts` and `tests/sim/keeper.test.ts`. Modify `src/game/run.ts`, `src/game/types.ts`, and `src/game/config.ts`.

**Interfaces**

- `enterKeeper(run: RunState): void` performs the boss entry event. `updateKeeper(run: RunState): void` advances warnings, volleys, and phase changes.
- `abandonRun(run: RunState): void` finalizes an active or paused run with outcome `abandoned`.
- `getSummary(run: RunState): RunSummary | null` supplies the finished outcome, active tick total, regular kills, bosses defeated, damage dealt, and final ranks. Outcome is `victory`, `defeat`, or `abandoned`.

- [ ] Write `keeper_replaces_regular_batch_at_7200`, `ring_has_three_missing_slots_and_reverses`, and `simultaneous_lethal_hits_end_in_defeat`. Assert there is no Keeper at tick 7199 and one appears at tick 7200 with **432 HP**. The entry removes lingering regular enemies and hostile shots without changing kill counts or producing pickups, and suppresses that tick's regular batch. Assert each volley emits **15 projectiles** from **18** positions, the gap moves one slot, the floor cue lasts **36** ticks, and the phase reversal follows a **48-tick** windup at 50% HP. Assert a surviving player gets victory and a same-tick death gets defeat.
- [ ] Run `npm test -- tests/sim/keeper.test.ts`. Expect failure before the boss is implemented.
- [ ] Implement Keeper entry at tick 7200 (2:00), using base HP **360** and the 2-minute scale. Spawn at arena center. Fire **14-damage** projectiles every **96 ticks**, with the first gap preview during the last **36 ticks** before the first volley. Phase change takes priority over the next scheduled attack and restarts the volley cadence after a 48-tick transition. Use initial radial speed 155 units/sec and a 5-unit bullet radius. Spawn the ring 44 units from the center. The boss body deals zero contact damage in this prototype. Resume regular batches at **2:03**.
- [ ] In `stepRun`, resolve all eligible damage and deaths before finalizing the outcome, then consider opening a queued draft only if the run continues. Summary reads a snapshot so future state cannot change a completed result. Repeated terminal ticks or abandon calls leave the completed snapshot intact.
- [ ] Run `npm test` and `npm run build`. Expect all cases and compilation to pass.
- [ ] Commit with `feat: finish solo runs with the Orrery Keeper`.

## Task 6 — Wire the browser loop, combat UI, and replay

**Files:** Create `src/browser/input.ts`, `src/browser/clock.ts`, `src/browser/render.ts`, and `tests/sim/clock.test.ts`. Modify `src/main.ts`, `src/browser/ui.ts`, `src/styles.css`, and `tests/e2e/solo.spec.ts`.

**Interfaces**

- `createClock(step: () => void): FrameClock` produces `frame(timestampMs: number, active: boolean): void` and `reset(): void`.
- `bindInput(target: EventTarget): BrowserInput` exposes `consume(): RunInput`, `clear(): void`, and `dispose(): void`. The next fixed tick consumes the dash edge once. Auto-repeat never schedules another dash.
- `renderRun(ctx: CanvasRenderingContext2D, run: RunState): void` is read-only with respect to the simulation.
- Extend `UiActions` with `onPause()`, `onResume()`, `onPick(draftId, upgradeId)`, `onAbandon()`, and `onPlayAgain()`, all returning `void`. Extend `UiView` with `updateHud(run)`, `showPause()`, `showDraft(draft, ranks)`, and `showSummary(summary)`. Use the types from the simulation.

- [ ] Write `clock_caps_hitches_and_discards_inactive_debt`. With a 1-second frame gap, assert exactly five steps. After paused or hidden time, assert no catch-up steps on the first resumed frame. Write `blur_drops_movement_and_dash_edges`. Press D and Space, dispatch blur, then assert `consume()` returns zero axes and no pending dash.
- [ ] Add Playwright cases `Solo pause and replay work through the UI` and `guest HUD fits a desktop viewport`. Start Solo Practice, focus the arena, press Escape, confirm **Resume** and **Leave Run**, leave through a confirmation, and verify the summary and a fresh 100/100 HP, 0:00 run after **Play Again**. Check both supported viewports, heading and button names, and visible focus. Assertions should use user-visible elements.
- [ ] Run `npm test -- tests/sim/clock.test.ts` and `npm run test:e2e -- -g "Solo pause|guest HUD"`. Expect failures before wiring.
- [ ] Implement `requestAnimationFrame` rendering and interpolation-independent simulation. Discard accumulated time while inactive and cap catch-up at five ticks per frame. Pause an active run when the document is hidden and require Resume. Clear pending input on window blur, when leaving the arena, and when starting a new run. Ignore gameplay shortcuts in editable controls.
- [ ] Draw the visual layers and wire the HUD. Use `1`–`3` or buttons for drafts. Focus the first draft card when an offer opens, then return focus to the play region on resuming. Show **Victory**, **Defeat**, or **Abandoned** plus the shared summary fields. Confirmation is required for **Leave Run**. Replay constructs a new run and an empty input state. Keep browser test fixtures in test files and never mount them on the public app.
- [ ] Run `npm test`, `npm run test:e2e`, and `npm run build`. Expect all to pass. Play a draft with mouse and keyboard and confirm each applies one selection and resumes only after the queued drafts clear.
- [ ] Commit with `feat: connect the playable observatory and run summary`.

## Task 7 — Verify a complete run and document the handoff

**Files:** Create `README.md`. Adjust only Phase 1 defaults in `src/game/config.ts` if playtesting exposes a balance issue.

- [ ] Document `npm ci`, `npm run dev`, the keyboard controls, `npm test`, `npx playwright install chromium`, `npm run test:e2e`, and `npm run build`. State whether a result is a manual playtest, a simulation test, or a browser regression test.
- [ ] From a fresh install, run all three verification commands. Confirm each exits zero. Record Node/browser versions and overall test counts in the implementation handoff.
- [ ] Manually complete one loss and one Keeper victory through the production UI at 1024 × 720. Record duration, build, and whether drafts, warnings, and the boss health bar remained readable. Verify the final summary against the observed outcome and restart from it. Recheck layout at 1440 × 900. A longer winning time prompts a tuning pass and does not alone fail the build, since three minutes is the tuning target.
- [ ] Confirm the prototype starts without account credentials or a backend, the first playable mode is Solo Practice, and reload has no persisted rewards or run history.
- [ ] Commit with `docs: record solo prototype setup and checks`.

## Phase 1 acceptance and traceability

| Phase 1 requirement | Verification |
|---|---|
| Guest entry, keyboard focus, viewport | Playwright guest entry and layout cases. Covers `UI-01` for the Solo Practice path. |
| Movement, dash, auto-fire, hit cooldown, hearts, pause | Simulation tests in Tasks 2 and 4. Covers `CORE-01` through `CORE-06`. |
| Three distinct cards, carried XP, rank changes | Task 4 simulation tests. Covers `UPG-01` and `UPG-02`. |
| Beetle and Moth telegraphs, Keeper pattern | Tasks 3 and 5 simulation tests plus manual legibility. Covers `AI-01`, the Moth part of `AI-02`, and `AI-03`. |
| Run outcome and replay | Task 5 verifies the `SOLO-01` outcome rule using the Keeper as this milestone's final boss. Task 6 verifies the live replay loop. |
| Guest progress stays local | Task 7 checks the Phase 1 subset of `SOLO-02`. Account-backed checks follow when accounts exist. |

### Tool documentation

- [Vite setup](https://vite.dev/guide/)
- [Vitest CLI](https://vitest.dev/guide/cli)
- [Playwright installation](https://playwright.dev/docs/intro)
