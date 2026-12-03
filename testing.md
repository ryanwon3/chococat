# Testing and verification

The current game build passed **49 simulation tests, 5 server integration tests, and 14 Chromium tests**. Both client and server TypeScript checks passed. The sections below record the evidence for each milestone, followed by the multiplayer and support-weapon coverage added after the combat expansion.

[Latest gameplay CI run](https://github.com/ryanwon3/chococat/actions/runs/47043060219) · [Verified gameplay commit](https://github.com/ryanwon3/chococat/commit/97d4d36456291b4e28b22303b07840a491433112)

## Phase 1 test logs

The fresh verification run tested commit [`ea0d5586`](https://github.com/ryanwon3/chococat/commit/ea0d5586b821ced8a3a97433f4047e92c04576b1) on November 29, 2026. Playwright exercised the production build in headless Chromium.

| Check | Result |
| --- | --- |
| Clean dependency install | Passed |
| TypeScript and Vite production build | Passed |
| Vitest simulation suite | 25 passed across 5 files |
| Playwright Chromium suite | 7 passed, including both desktop viewport sizes and complete defeat and victory runs |
| Dependency audit | 0 vulnerabilities reported |
| Held-key regression against the previous implementation | Reproduced the expected failure |

The browser runs verified a defeat at **0:46** and a Keeper victory at **2:09** of active time, plus a reset when replaying. Both used the same fixed seed and accelerated frame delivery. Human playtesting remains pending.

### Implementation test history

The original sandbox was removed after the Phase 1 handoff. The console excerpts and results below come from the implementation transcript. The fresh run in the next section preserves the complete output of each recorded verification command.

| Checkpoint | Recorded result |
| --- | --- |
| Simulation tests written before implementation | 5 suites failed to load because the simulation and browser modules had yet to be added |
| First keyboard-entry browser runs | Failed to launch Chromium, first because the executable had to be downloaded and then because the sandbox lacked shared libraries |
| First sandbox simulation run | 21 passed, 3 failed. The failures covered the dash cooldown fixture, equal-distance targeting, and the Keeper HP fixture |
| Combat and fixture corrections | 24 of 24 simulation tests passed. TypeScript and Vite build passed |
| Initial browser smoke suite | 5 of 5 Chromium tests passed in 4.0s |
| Complete-run browser checks | 2 of 2 passed in 11.9s. One run reached defeat and the other defeated the Keeper |
| Build after adding the complete-run fixtures | TypeScript failed on the Node `process` type and two browser test-window casts. Compilation passed after the type fixes |
| First isolated Task 1 build | Three references to a helper from a later task remained in the scaffold test. The staged test was corrected and rerun |
| Isolated Task 1–5 verification | All five builds passed. Task 1 passed its one browser test. Tasks 2–5 passed 7, 12, 17, and 21 cumulative simulation tests |
| Production UI before the final review | Build passed and all 7 Chromium tests passed in 13.8s |
| Clean install from GitHub commit `74549eed` | Build passed, 24 simulation tests passed, and 7 Chromium tests passed in 14.4s |
| Held-key regression before the fix | Failed as expected. Keyboard repeat restarted movement after blur. The runner also picked up tests from separate scratch checkouts, so those aggregate counts are omitted |
| Final focus and visual cue changes | Production build passed, 25 simulation tests passed, and 7 Chromium tests passed in 13.6s |
| Dependency audit during development | The initial toolchain generated dependency findings. After the toolchain update, the audit reported `found 0 vulnerabilities` |

#### Captured failure output

Missing implementation modules on the first simulation run.

```text
Failed Suites 5
Error: Cannot find module '../../src/browser/clock' imported from '/vercel/sandbox/tests/sim/clock.test.ts'
Error: Cannot find module '../../src/game/run' imported from '/vercel/sandbox/tests/sim/combat.test.ts'
Test Files  5 failed (5)
Tests  no tests
```

Chromium setup on the original Linux runner.

```text
sh: line 1: apt-get: command not found
Failed to install browsers
Error: Installation process exited with code: 127

Error: browserType.launch: Executable doesn't exist at /home/vercel-sandbox/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell

Error: browserType.launch: Target page, context or browser has been closed
```

First simulation failures.

```text
FAIL tests/sim/combat.test.ts > dash_uses_facing_and_protects_for_11_ticks
AssertionError: expected 385 to be 193

FAIL tests/sim/combat.test.ts > comet_thread_breaks_distance_ties_by_spawn_order
AssertionError: expected [ 20, 8, 12 ] to deeply equal [ 8, 20, 12 ]

FAIL tests/sim/keeper.test.ts > keeper_replaces_regular_batch_at_7200
AssertionError: expected 420 to be 432

Tests  3 failed | 21 passed (24)
```

Type checking and scaffold failures.

```text
playwright.config.ts(10,27): error TS2591: Cannot find name 'process'.
tests/e2e/solo.spec.ts(105,6): error TS2352: Conversion of type 'Window & typeof globalThis' to type 'TestWindow' may be a mistake because neither type sufficiently overlaps with the other.
tests/e2e/solo.spec.ts(117,35): error TS2352: Conversion of type 'Window & typeof globalThis' to type 'TestWindow' may be a mistake because neither type sufficiently overlaps with the other.

tests/e2e/solo.spec.ts(30,9): error TS2304: Cannot find name 'startSolo'.
tests/e2e/solo.spec.ts(51,11): error TS2304: Cannot find name 'startSolo'.
tests/e2e/solo.spec.ts(64,9): error TS2304: Cannot find name 'startSolo'.
```

Held-key regression on the original code. The failing test was retained in the final suite.

```text
FAIL tests/sim/clock.test.ts > movement requires a fresh press after blur, even if a key is still held
AssertionError: expected 1 to be +0
tests/sim/clock.test.ts:56:33
```

### Full verification console log

The log includes each test name, elapsed times, and exit codes. The browser test URL was served by Vite Preview, as shown by the compiled asset in the page response.

```text
Revision ea0d5586b821ced8a3a97433f4047e92c04576b1

$ date +%Y-%m-%d\ %H:%M:%S\ %Z
2026-11-29 23:29:30 EST
[exit 0]

$ node --version
v24.22.3
[exit 0]

$ npm --version
11.19.1
[exit 0]

$ bash -c .\ /etc/os-release\ \&\&\ printf\ \"%s\\n\"\ \"\$PRETTY_NAME\"
Amazon Linux 2023.12.20261117
[exit 0]

$ npm ci --no-audit --no-fund

added 41 packages in 2s
[exit 0]

$ npm run build

> midnight-observatory@0.1.0 build
> tsc --noEmit && vite build

vite v8.4.0 building client environment for production...
transforming...
✓ 16 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                  0.45 kB │ gzip: 0.30 kB
dist/assets/index-B84AIoo-.css   8.22 kB │ gzip: 2.92 kB
dist/assets/index-BbTrmm-5.js   24.05 kB │ gzip: 9.67 kB

✓ built in 77ms
[exit 0]

$ npm test -- --reporter=verbose

> midnight-observatory@0.1.0 test
> vitest run tests/sim --reporter=verbose


 RUN  v5.1.2 /vercel/sandbox/app

 ✓ tests/sim/upgrades.test.ts > collects_thirty_xp_then_offers_three_drafts 5ms
 ✓ tests/sim/upgrades.test.ts > offer_contains_three_distinct_replayable_cards 1ms
 ✓ tests/sim/upgrades.test.ts > stale_or_double_choice_cannot_apply_twice 0ms
 ✓ tests/sim/upgrades.test.ts > upgrade_ranks_change_combat_stats 1ms
 ✓ tests/sim/upgrades.test.ts > hearts_only_heal_a_living_injured_player 2ms
 ✓ tests/sim/keeper.test.ts > keeper_replaces_regular_batch_at_7200 7ms
 ✓ tests/sim/keeper.test.ts > ring_has_three_missing_slots_and_reverses 3ms
 ✓ tests/sim/keeper.test.ts > simultaneous_lethal_hits_end_in_defeat 2ms
 ✓ tests/sim/keeper.test.ts > completed summaries are snapshots 0ms
 ✓ tests/sim/combat.test.ts > moves_at_180_and_clamps_to_bounds 4ms
 ✓ tests/sim/combat.test.ts > dash_uses_facing_and_protects_for_11_ticks 2ms
 ✓ tests/sim/combat.test.ts > contact_iframes_block_hits_before_36_ticks 4ms
 ✓ tests/sim/combat.test.ts > comet_thread_breaks_distance_ties_by_spawn_order 0ms
 ✓ tests/sim/combat.test.ts > Comet Thread waits for an in-range target 1ms
 ✓ tests/sim/combat.test.ts > pause_freezes_world_and_timers 1ms
 ✓ tests/sim/combat.test.ts > identical seeds and input yield identical state 4ms
 ✓ tests/sim/enemies.test.ts > first_three_batch_compositions_match_clock 6ms
 ✓ tests/sim/enemies.test.ts > beetle_commits_to_its_marked_lane 2ms
 ✓ tests/sim/enemies.test.ts > moth_fires_three_after_21_tick_windup 2ms
 ✓ tests/sim/enemies.test.ts > twelfth_regular_kill_drops_one_heart 1ms
 ✓ tests/sim/enemies.test.ts > entity caps evict the oldest entries without rewards 1ms
 ✓ tests/sim/clock.test.ts > clock_caps_hitches_and_discards_inactive_debt 3ms
 ✓ tests/sim/clock.test.ts > blur_drops_movement_and_dash_edges 2ms
 ✓ tests/sim/clock.test.ts > a dash key edge is consumed once and repeat is ignored 1ms
 ✓ tests/sim/clock.test.ts > movement requires a fresh press after blur, even if a key is still held 1ms

 Test Files  5 passed (5)
      Tests  25 passed (25)
   Start at  23:29:34
   Duration  955ms (transform 45%, import 27%, tests 20%, worker 8%)

    Isolate  5 workers spawned · ~116ms startup each (spawn + environment, per file)
             at least ~465ms faster with isolate: false — reuses workers across files instead of one per file

[exit 0]

$ npm audit --audit-level=moderate
found 0 vulnerabilities
[exit 0]

$ npx playwright install chromium
BEWARE: your OS is not officially supported by Playwright; downloading fallback build for ubuntu24.04-x64.
Downloading Chrome for Testing 159.0.8154.6 (playwright chromium v1255) from https://cdn.playwright.dev/builds/cft/159.0.8154.6/linux64/chrome-linux64.zip
|                                                                                |   0% of 199.3 MiB
|■■■■■■■■                                                                        |  10% of 199.3 MiB
|■■■■■■■■■■■■■■■■                                                                |  20% of 199.3 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■                                                        |  30% of 199.3 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                                                |  40% of 199.3 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                                        |  50% of 199.3 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                                |  60% of 199.3 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                        |  70% of 199.3 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                |  80% of 199.3 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■        |  90% of 199.3 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■| 100% of 199.3 MiB
Chrome for Testing 159.0.8154.6 (playwright chromium v1255) downloaded to /home/vercel-sandbox/.cache/ms-playwright/chromium-1255
BEWARE: your OS is not officially supported by Playwright; downloading fallback build for ubuntu24.04-x64.
Downloading FFmpeg (playwright ffmpeg v1013) from https://cdn.playwright.dev/dbazure/download/playwright/builds/ffmpeg/1013/ffmpeg-linux.zip
|                                                                                |   0% of 2.2 MiB
|■■■■■■■■                                                                        |  10% of 2.2 MiB
|■■■■■■■■■■■■■■■■                                                                |  20% of 2.2 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■                                                        |  30% of 2.2 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                                                |  40% of 2.2 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                                        |  50% of 2.2 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                                |  60% of 2.2 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                        |  70% of 2.2 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                |  80% of 2.2 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■        |  90% of 2.2 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■| 100% of 2.2 MiB
FFmpeg (playwright ffmpeg v1013) downloaded to /home/vercel-sandbox/.cache/ms-playwright/ffmpeg-1013
BEWARE: your OS is not officially supported by Playwright; downloading fallback build for ubuntu24.04-x64.
Downloading Chrome Headless Shell 159.0.8154.6 (playwright chromium-headless-shell v1255) from https://cdn.playwright.dev/builds/cft/159.0.8154.6/linux64/chrome-headless-shell-linux64.zip
|                                                                                |   0% of 125.7 MiB
|■■■■■■■■                                                                        |  10% of 125.7 MiB
|■■■■■■■■■■■■■■■■                                                                |  20% of 125.7 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■                                                        |  30% of 125.7 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                                                |  40% of 125.7 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                                        |  50% of 125.7 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                                |  60% of 125.7 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                        |  70% of 125.7 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■                |  80% of 125.7 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■        |  90% of 125.7 MiB
|■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■| 100% of 125.7 MiB
Chrome Headless Shell 159.0.8154.6 (playwright chromium-headless-shell v1255) downloaded to /home/vercel-sandbox/.cache/ms-playwright/chromium_headless_shell-1255
[exit 0]

$ node --input-type=module -e import\ \{\ chromium\ \}\ from\ \'playwright\'\;\ const\ browser\ =\ await\ chromium.launch\(\)\;\ console.log\(\'Chromium\ \'\ +\ browser.version\(\)\)\;\ await\ browser.close\(\)\;
Chromium 159.0.8154.6
[exit 0]

$ bash -o pipefail -c curl\ -fs\ http://127.0.0.1:5173/\ \|\ grep\ \"type=\\\"module\\\"\ crossorigin\"
  <script type="module" crossorigin src="/assets/index-BbTrmm-5.js"></script>
[exit 0]

$ npm run test:e2e -- --reporter=list

> midnight-observatory@0.1.0 test:e2e
> playwright test --reporter=list


Running 7 tests using 1 worker

(node:470) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
  ✓  1 [chromium] › tests/e2e/solo.spec.ts:17:1 › guest can enter Solo Practice with a keyboard (221ms)
  ✓  2 [chromium] › tests/e2e/solo.spec.ts:36:1 › Solo pause and replay work through the UI (508ms)
  ✓  3 [chromium] › tests/e2e/solo.spec.ts:56:3 › guest HUD fits a desktop viewport at 1024 × 720 (283ms)
  ✓  4 [chromium] › tests/e2e/solo.spec.ts:56:3 › guest HUD fits a desktop viewport at 1440 × 900 (378ms)
  ✓  5 [chromium] › tests/e2e/solo.spec.ts:70:1 › hiding the page pauses the active run until Resume (284ms)
  ✓  6 [chromium] › tests/e2e/solo.spec.ts:120:1 › a complete guest run reaches Defeat and reload clears the result (1.5s)
  ✓  7 [chromium] › tests/e2e/solo.spec.ts:138:1 › a full keyboard and mouse run defeats the Keeper and replays (6.7s)

  7 passed (10.7s)
[exit 0]

Preview server output
  ➜  Local:   http://127.0.0.1:5173/

Run status: build=0 simulation=0 audit=0 browser_tests=0
```

### Full before-fix regression console log

This check ran the new held-key test against the preceding implementation. The other clock tests passed. The focused test reproduced the bug by receiving movement input after a blur and a repeat keydown. It passes on the verified commit above.

```text
Implementation revision 74549eed939ad6228c55550ac9ed9703ae42b058
Regression test revision ea0d5586b821ced8a3a97433f4047e92c04576b1

$ npm ci --no-audit --no-fund

added 41 packages in 741ms
[exit 0]

$ npx --no-install vitest run tests/sim/clock.test.ts --reporter=verbose

 RUN  v5.1.2 /vercel/sandbox/before-fix

 ✓ tests/sim/clock.test.ts > clock_caps_hitches_and_discards_inactive_debt 2ms
 ✓ tests/sim/clock.test.ts > blur_drops_movement_and_dash_edges 1ms
 ✓ tests/sim/clock.test.ts > a dash key edge is consumed once and repeat is ignored 0ms
 × tests/sim/clock.test.ts > movement requires a fresh press after blur, even if a key is still held 5ms
   → expected 1 to be +0 // Object.is equality

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/sim/clock.test.ts > movement requires a fresh press after blur, even if a key is still held
AssertionError: expected 1 to be +0 // Object.is equality

- Expected
+ Received

- 0
+ 1

 ❯ tests/sim/clock.test.ts:56:33
     54|   target.dispatchEvent(new Event('blur'));
     55|   key(target, 'keydown', 'KeyD', true);
     56|   expect(input.consume().moveX).toBe(0);
       |                                 ^
     57|   key(target, 'keyup', 'KeyD');
     58|   key(target, 'keydown', 'KeyD');

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 3 passed (4)
   Start at  04:30:11
   Duration  278ms (transform 71%, import 17%, tests 8%, worker 4%)

[exit 1]
```


## Phase 2 verification

The temporary Phase 2 checkout expired before publication. This section records checks run against the rebuilt and published implementation at `3980f8a`. The verification machine used Node.js 24, PostgreSQL 18.6, and Playwright Chromium 159.0.8154.6.

| Check | Result |
| --- | --- |
| `npm run build` | Passed, including the TypeScript and production Vite builds |
| `npm --prefix server run check` | Passed |
| `npm test` | 26 simulation tests passed |
| `npm run test:server` | 3 server integration tests passed |
| `npm run test:e2e -- --workers=1` | 10 Chromium tests passed in 18.2 seconds |
| `npm --prefix server audit --omit=dev` | Reported zero vulnerabilities for the resolved backend runtime dependencies |
| Production-mode startup on a separate staging database | Passed migrations, worker ownership, static build serving, signup, and secure session cookie flags |

The Phase 2 browser integration used the real account API, WebSocket, and PostgreSQL. It reloaded during an upgrade draft, confirmed the same 11-Star-Charm award after another reload, purchased rank 1 Familiar Vitality for 5 Charms, signed out and back in, reopened the result in Run History, and started the next Saved Solo run at 110 / 110 HP. The victory in that check used a server-only fixture near the end of the run. The existing guest browser regressions independently exercised complete victory and defeat runs.

The server tests exercised case-insensitive account creation, separate password salts, origin checks, rate limits, session expiry and revocation, result rollback and repeat-safe payout, concurrent purchases, rank snapshot lifetime, and reconnect expiry.

## Railway production smoke test

On November 30, 2026 (U.S. Eastern time), Railway reported a successful deployment of `b33c75f` from the `phase-2-accounts` branch. The application serves the built client, API, and Saved Solo WebSocket on the same [public HTTPS origin](https://midnight-observatory-production.up.railway.app/). PostgreSQL runs on Railway's private network with a persistent volume.

| Live check | Result |
| --- | --- |
| Home page, compiled JavaScript, `/healthz`, and `/api/health` | Passed |
| Sign-up and secure session cookie attributes | Passed |
| Saved Solo start, WebSocket reconnect, and abandoned result persisted with zero Star Charms | Passed |
| Sign-out revokes the session; signing back in restores the result in Run History and confirms the same Workshop state | Passed |

These production checks used the public HTTP and WebSocket endpoints and one disposable account. The browser game, victory rewards, and Workshop purchases were exercised by the Chromium tests above.

## Run History follow-up

A Chromium test used a disposable account on the live Railway build (`b33c75f`). It played a full Saved Solo run to a natural defeat at 0:44 and received 1 Star Charm. After reloading, the Run History entry opened the same saved summary. A full signed-in Solo Practice run ended at 0:47 and left Run History unchanged. The previous mode picker focused Solo Practice for signed-in players.

The mode picker now puts Saved Solo first for signed-in players and describes where its results go. The Practice summary states that the result is temporary. The production build, all 26 simulation tests, and all 9 Solo Chromium tests passed, including the signed-in focus and Practice summary checks.

## Combat expansion verification

The new ruleset runs in Solo Practice and in server-authoritative Saved Solo. The production TypeScript and Vite build passed. Server type checking passed. The suite passed 36 simulation tests, 3 PostgreSQL integration tests, and 12 Chromium tests.

Browser checks include a full seeded victory against the Ink Moon after three miniboss encounters, a natural defeat, a keyboard and mouse draft, and a replay that starts with an empty build. The Saved Solo test reloaded during a Pact draft, compared the offered cards, completed the run, reloaded the saved reward, purchased a Workshop rank, and reopened the result from Run History.

### First balance pass

The test pilot uses normal movement, dash, and draft inputs without altering combat state. Three different loadouts cleared seed 82.

| Strategy | Time | Level-up picks | Main weapons |
| --- | --- | --- | --- |
| Frost and impact | About 7:49 | 17 | Frost Chime, Starfall Needle |
| Mines and knockback | About 8:21 | 18 | Ink Mine, Tuning Fork |
| Caster hunter | About 8:20 | 17 | Moth Familiar, Guided Comet Thread |

The first draft came by 0:25. Earlier runs reached 37–40 normal picks, so later enemy drops were reduced to leave room for meaningful choices. The five-seed exploratory pass did not produce a close-range win with the scripted pilot. That playstyle and Pact take rates are still open for human playtesting.

## Paper Moon Theatre verification

Railway reported a successful playtest deployment of `2249529`. The title screen, arena, encounter cues, upgrade cards, and miniboss Pact chooser were checked in Chromium during theme work. The public playtest smoke covered entering Solo Practice, checking the arena and clock, pausing and resuming, and reaching the summary. A Saved Solo run persisted its result and award and reopened from Run History after a reload.

[Theme commit](https://github.com/ryanwon3/chococat/commit/224952936e05a43aa0cac6816db45157307c2f57) · [Previous Railway deployment](https://railway.com/project/ec923f1d-5c0d-4aab-86fc-a488b15d4706/service/41889abb-e24a-4cd3-adba-617109c20c5b?id=2550585b-4813-4140-a62f-5842a17627c4)

## Online multiplayer verification

The multiplayer CI run passed **43 simulation tests, 5 server integration tests, and 14 Chromium tests**. The browser tests used two signed-in contexts connected to the same Fastify and PostgreSQL integration server. Railway reported the multiplayer build deployed successfully to the playtest. Gameplay evidence for the two online modes comes from CI. The live browser session could not be opened during that verification.

| Suite | New coverage |
| --- | --- |
| Simulation | Duel uses equal starting stats and mirrors movement, walls, and seeded spawns. |
| Simulation | Both Duel seats receive the same choices. Combat waits until each seat picks. |
| Simulation | Same-tick eliminations resolve as a draw. |
| Simulation | Duo snapshots independent Workshop ranks and counts each shared XP pickup once. |
| Simulation | Enemies target the closer Duo player and can down Keroppi. |
| Simulation | Releasing a revive resets its progress. A completed revive restores HP and grants temporary immunity. |
| Simulation | The protocol accepts valid movement and draft inputs and rejects extra or unknown fields. |
| Server | Two seats per room, Ready countdown cancellation, repeat-pick rejection, reconnect with a locked selection, and a zero-reward forfeit. |
| PostgreSQL | Both participant results and rewards persist once across concurrent finalization attempts. Each result is scoped to its account. |
| Chromium | Create and join a Duel through an invite, compare draft cards, reconnect, forfeit, and reopen the result in Run History. Checks both canvases fit a 1024 × 720 viewport. |
| Chromium | Enter the shared Duo arena, revive Keroppi by holding E, continue after a teammate leaves, and save a zero-reward abandoned result. The downed-player setup uses an integration fixture. |
| Chromium regression | Keyboard focus visits Solo Practice, Saved Solo, 1v1 Survival, Duo Survival, and Back in order. |

[Multiplayer CI run](https://github.com/ryanwon3/chococat/actions/runs/47041730460) · [Simulation tests](./tests/sim/online.test.ts) · [Server tests](./server/online.test.ts) · [Browser tests](./tests/e2e/online.spec.ts)

## Defensive and healing weapon verification

The support-weapon release passed **49 simulation tests, 5 server integration tests, and 14 Chromium tests**. The new cases extend the multiplayer suite and keep the full seeded Solo victories in the test run.

| New simulation case | What it verifies |
| --- | --- |
| Moonveil Ward | Absorbs a hit, consumes the projectile, records damage prevented, recharges at the expected tick, and retains its charge through a dash. |
| Thorn Lining | Guards the equipped Duo player, retaliates, and lets Starfall Needle consume the mark for extra impact damage. |
| Mending Bell targeting | Chooses the most wounded living ally in range, heals the caster when the ally is out of range, and leaves downed players eligible for the regular revive mechanic. |
| Mending Bell branches | Restorative Peal can heal both Duo players and caps healing at max HP. Brisk Refrain reaches a seven-second cadence. |
| Silk Tether | Lockstitch slows and pins regular enemies and marks them for a stronger follow-up impact. The direct-fire suite also checks its normal damage loop. |
| Support cards | The opening draft has three options. A fourth choice can offer a support weapon in subsequent Solo drafts while a slot is free. |

```text
npm run build                          PASS, TypeScript and Vite
npm --prefix server run check          PASS, TypeScript
npm test                               49 passed across 9 files
npm run test:server                    5 passed across 2 files
npm run test:e2e -- --workers=1         14 passed in 1.4m
```

Railway reported `SUCCESS` for `97d4d36` on the public playtest.

[Support-weapon CI run](https://github.com/ryanwon3/chococat/actions/runs/47043060219) · [Support-weapon tests](./tests/sim/support-weapons.test.ts) · [Public playtest](https://chococat-combat-testing.up.railway.app/)

### Regressions caught during later development

| Check | What CI caught | Fix verified by a subsequent run |
| --- | --- | --- |
| [Solo input regression](https://github.com/ryanwon3/chococat/actions/runs/47040993704) | Solo input acquired a `revive` field, breaking the existing input shape. | Kept the original input payload and read the revive key on the online path. |
| [Room startup regression](https://github.com/ryanwon3/chococat/actions/runs/47041215218) | A room could send a startup-phase snapshot after its simulation had already begun. | Clear startup state before publishing the first match snapshot. The test uses a deterministic health fixture. |
| [Mode picker keyboard regression](https://github.com/ryanwon3/chococat/actions/runs/47041365540) | The old tab sequence expected Back directly after Saved Solo. | Updated the browser test to assert focus for both new modes and navigate back to Solo Practice. |
| [Frost build balance regression](https://github.com/ryanwon3/chococat/actions/runs/47042751770) | The first support draft implementation displaced core choices and the seeded Frost and Impact build lost. | Gave support weapons their own draft slot and random roll. All three seeded builds cleared again. |

The automated suites cover the rows listed here. The original specification also calls for an online restart fixture, an exact revive-timeout check, and a performance measurement at the entity caps. Those targeted checks remain open.

## Run the current suites locally

Use Node.js 24, PostgreSQL, and the local setup in the [README](./README.md). Set `TEST_DATABASE_URL` for the server and browser integration suites.

```sh
npm ci
npm --prefix server install --no-package-lock
npm run build
npm --prefix server run check
npm test
npm run test:server
npx playwright install --with-deps chromium
npm run test:e2e -- --workers=1
```
