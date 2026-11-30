# Phase 2 Accounts and Saved Solo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a player register, complete a server-backed Solo run, see its saved result, buy a Workshop rank, and start the next run with the purchased benefit.

**Architecture:** Preserve the Vite browser client and the shared Phase 1 simulation. Add a long-running Node service that hosts the built client, account API, and Saved Solo WebSocket on one HTTPS origin. PostgreSQL stores accounts, sessions, purchases, saved results, and the Star Charm ledger. The run service owns live state and uses the existing engine for movement, combat, drafts, and results.

**Tech Stack:** Existing Node.js 24, TypeScript, Vite, Vitest, and Playwright. Add Fastify, its cookie/static/WebSocket plugins, `pg`, and `argon2`. Use `tsx` for the TypeScript server entry point and npm's existing lockfile.

**Spec:** [Game specification](../../../spec.md), sections 2, 3, 6–10. [Phase 1 game and verification](../../../README.md) at `3faa414` on `phase-1-solo`. `main` still contained only the game spec when this plan was written. Begin implementation from Phase 1 plus this plan.

## Global Constraints

- Solo Practice stays browser-local and works without a session or an API. Guest runs have no stored history and earn zero Star Charms.
- Signed-in players see **Saved Solo**, **Workshop**, and **Run History**. Saved Solo reuses the current Chococat arena, six-card deck, three enemy types, and the Orrery Keeper at **2:00**. Phase 3 covers two-client 1v1. Duo and later bosses follow the roadmap in the game spec.
- Usernames contain **3–20 ASCII letters, digits, or underscores**, are unique case-insensitively, and preserve display casing. Passwords contain **12–128 Unicode code points** and preserve case and spaces. The server hashes passwords with salted Argon2id, using at least **19 MiB, 2 iterations, parallelism 1**.
- New accounts have **0 Star Charms** and **rank 0** on the three Workshop upgrades. The three rank prices are **5, 10, and 20** for each. Purchases apply from the next Saved Solo run.
- Server combat runs at **60 simulation ticks per active second** with snapshots up to **20 per second**. Clear continuous input after **250 ms**. A detected disconnect freezes Saved Solo for **15 wall-clock seconds**. Returning to the same account within that window restores the run.
- The server is the source of truth for results and rewards. One finished run yields at most one reward per account. Abandoned and interrupted runs pay zero.
- Keep the current desktop keyboard controls, player avatars, and arena. Use the existing visual style for account screens and verify both **1024 × 720** and **1440 × 900**.

## Review Focus

- Concurrent registrations that differ only in casing create one account. Task 2 pins the database constraint.
- Concurrent purchases, a stale displayed price, and the retry of a purchase whose response was lost cannot double-charge the account. Task 3 tests all three.
- Browser-displayed upgrades may lag a concurrent purchase. Start the run with an atomic snapshot and keep that snapshot for the entire run. Task 4 tests this boundary.
- A returning player can recover an open draft from a dropped or replaced socket, while queued inputs from the old socket stay out of the run. Task 5 tests restore and expiry with a fake wall clock.
- A committed payout whose response gets lost can be recovered by run ID, and a room-process restart preserves it. Task 6 tests both paths.

---

## Architecture and scope

The Phase 1 code already exports `createRun`, `stepRun`, `setPaused`, `abandonRun`, `getSummary`, and `chooseUpgrade`. Keep the local controller in `src/main.ts` working while extracting the common presentation and adding a second run driver for Saved Solo. Both drivers use the same Canvas renderer and HTML overlays. Only the server driver can create durable run records. This keeps Phase 2 focused on the account loop. Client-posted scores and replay uploads add validation complexity and leave room ownership for a later rewrite.

Host the account API, Saved Solo socket, and built Vite client on a single HTTPS origin. For local development Vite proxies `/api` and `/ws` to Node. The proposed release host is one continuously running Node instance with PostgreSQL and TLS at its ingress. Choose the deployment provider at execution time. An existing static Vercel deployment can continue to show the practice build. Vercel's WebSocket beta follows function invocation limits, so an all-Vercel alternative would need proof that live state and reattachment are reliable across invocations. Separate frontend and socket origins would require an additional cross-origin authentication design.

### File map

| Paths | Responsibility |
|---|---|
| `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `.env.example`, `.gitignore` | Type checking, dev proxy, commands, and local environment defaults |
| `server/index.ts`, `server/app.ts`, `server/config.ts` | Service entry, app construction, host/origin settings, and lifecycle |
| `server/db/pool.ts`, `server/db/migrate.ts`, `server/db/migrations/001_phase2.sql` | Connection pool, repeatable migration runner, tables and indexes |
| `server/auth/credentials.ts`, `server/auth/sessions.ts`, `server/auth/routes.ts` | Validation, bounded credential checks, auth routes, session checks and revocation |
| `src/shared/workshop.ts`, `src/shared/saved-solo.ts` | Upgrade catalog, API views, input and snapshot message types shared by server and client |
| `server/workshop/store.ts`, `server/workshop/routes.ts` | Transactional purchases and Workshop reads |
| `src/game/types.ts`, `src/game/run.ts`, `src/game/upgrades.ts`, `src/game/combat.ts` | Apply the run-start Workshop snapshot through the existing simulation |
| `server/runs/live.ts`, `server/runs/socket.ts`, `server/runs/store.ts`, `server/runs/routes.ts` | Authoritative run lifecycle, ownership, WebSocket messages, results and payouts |
| `src/main.ts`, `src/browser/run-driver.ts`, `src/browser/account-api.ts`, `src/browser/account-ui.ts`, `src/browser/ui.ts`, `src/browser/render.ts`, `src/styles.css` | Entry, local and remote run drivers, signed-in menus, result states, and existing Canvas views |
| `tests/server/db.ts`, `tests/server/foundation.test.ts`, `tests/server/auth.test.ts`, `tests/server/workshop.test.ts`, `tests/server/saved-solo.test.ts`, `tests/server/results.test.ts`, `tests/sim/workshop.test.ts` | DB integration, fake-clock room and protocol checks, perk tests |
| `playwright.config.ts`, `tests/e2e/account-loop.spec.ts`, `README.md`, `testing.md` | Browser account loop and Phase 1 regression coverage, setup, recorded verification |

### API and protocol

| Contract | Request and response |
|---|---|
| `POST /api/signup`, `POST /api/login` | `{username, password}` → `{username}` and session cookie. Signup signs the new player in. `POST /api/logout` revokes the current session and clears its cookie. |
| `GET /api/me` | `{username}` for a valid session, or 401. |
| `GET /api/workshop` | `WorkshopView = {balance: number, ranks: WorkshopRanks}`. |
| `POST /api/workshop/purchases` | `{purchaseId: string, upgradeId: WorkshopUpgradeId, expectedRank: number}` → `PurchaseResult` with status and `WorkshopView`. ID is a UUID scoped to the account. |
| `POST /api/saved-solo` | Creates or returns the player's existing active `{runId}`. `GET /api/saved-solo/active` returns `{runId: string \| null}`. |
| `GET /api/runs` | Owner's completed, abandoned, and interrupted records, newest first. Use a stable `(finishedAt, runId)` cursor, 20 records per page. |
| `GET /api/runs/:id` | Owner-only result states `active`, `saving`, `ready` or `interrupted`. `ready` includes the immutable `RunSummary`, award, and balance at payout. Unknown or another account's run returns 404. |
| `GET /ws/saved-solo/:id` | WebSocket upgrade with authenticated session cookie and allowed origin. On attach, send an immediate `SavedSoloFrame`, then up to 20 per second, with terminal outcomes included on the next scheduled frame. |

`ClientRunMessage` uses sequence numbers scoped to the connected socket. Message kinds are `input` (`moveX`, `moveY`, `dashPressed`), `pause`, `resume`, `pick` (`draftId`, `upgradeId`), and `abandon`. The server sends an acknowledged sequence, `RunFrame`, and result state. `RunFrame` is `Pick<RunState, 'tick' | 'status' | 'player' | 'enemies' | 'keeper' | 'projectiles' | 'pickups' | 'level' | 'xp' | 'ranks' | 'draft'>`. Type `renderRun` and `updateHud` against this view and pass summaries and result state separately on `SavedSoloFrame`. Use a projection tested against the renderer, HUD, and draft APIs. No client message sets HP, a timer, a result, or a payout.

## Task 1 — Establish the service and database shell

**Files:** Create the service/config/DB files, `vite.config.ts`, `.env.example`, and `tests/server/db.ts` and `tests/server/foundation.test.ts`. Modify package scripts, `tsconfig.json`, and `.gitignore`.

**Interfaces:** `createApp(deps: AppDependencies): FastifyInstance`, `migrate(pool: Pool): Promise<void>`, and `withTransaction<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T>`. Inject a wall clock through `AppDependencies` for expiry and test control. Unit tests keep their existing script. Add `test:server` for DB tests and `db:migrate` for SQL migrations. Document `DATABASE_URL`, `TEST_DATABASE_URL`, `APP_ORIGIN`, and `PORT`. Refuse test runs that share the configured application DB.

- [ ] Write an integration check that migrates a fresh PostgreSQL test database twice, reports service readiness via `GET /api/health`, and proves a thrown transaction does not leave rows behind.
- [ ] After adding the test runner and temporary probe, run `npm run test:server` before adding the tables and app endpoints. Verify missing schema or route tests fail.
- [ ] Create `accounts` with unique canonical username and nonnegative balance, `sessions` with token digest and expiration, `credential_attempts`, `workshop_ranks` constrained to 0–3, `purchases` keyed by account and purchase ID, `runs` with owner, server-generated seed, frozen Workshop snapshot, status, engine version and timestamps, `run_results`, and `reward_ledger` unique by run and account. Use foreign keys. Add a partial unique index allowing one active Saved Solo per account and a history index ordered by completion timestamp and run ID. Serialize migration application and record completed versions.
- [ ] Add `npm run dev:server` and `npm start`. For local work run Vite and Node side by side, proxy `/api` and `/ws` with WebSocket forwarding and leave the request Origin intact. Production serves the built `dist` and registers API routes before the SPA fallback. Serve an actual readiness failure if PostgreSQL is unavailable. Keep environment files with secrets out of git.
- [ ] Run `npm run test:server`, `npm test`, and `npm run build`. Expect exit 0. Commit `chore: add Phase 2 server and database shell`.

## Task 2 — Add account registration and sessions

**Files:** Create `server/auth/credentials.ts`, `server/auth/sessions.ts`, `server/auth/routes.ts`, and `tests/server/auth.test.ts`. Modify `server/app.ts`.

**Interfaces:** `canonicalUsername(input: string): string | null`, `validatePassword(input: string): boolean`, `hashPassword(input: string): Promise<string>`, `authenticate(request: FastifyRequest): Promise<SessionIdentity | null>`, with `SessionIdentity = {accountId: string, sessionId: string, username: string}`. Expose a revocation hook for attached Saved Solo sockets.

- [ ] Test concurrent registration of `StarCat` and `starcat` with one success and one conflict, invalid usernames, and password boundaries using Unicode code points. Test two identical passwords with different salts and exact-space matching. Check generic login failure, throttling, refresh with a session, logout invalidation, expired tokens, and rejected foreign or absent Origin on writes. Assert account/auth responses and captured request logs contain neither passwords nor hashes.
- [ ] Run `npm run test:server -- tests/server/auth.test.ts`. Expect the new cases to fail before implementation.
- [ ] Use parameterized SQL and the unique canonical username index. Hash with a library-generated salt and Argon2id at `memoryCost: 19456` KiB, `timeCost: 2`, `parallelism: 1`. Run bounded concurrent hashes and a dummy verification for unknown users. Use DB-backed rate reservations before hashing. Initial policy is five login attempts per canonical username per 15 minutes, 30 login attempts per trusted client IP per 15 minutes, and 10 signup attempts per IP per 15 minutes. Use the same invalid-credentials copy for a missing account and a wrong password.
- [ ] Generate opaque session tokens with 32 random bytes. Store only a digest and enforce a fixed seven-day expiry. Use a production `__Host-observatory_session` cookie with `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/` and no Domain. An explicit loopback-only development/test config uses a separate cookie name and allows HTTP. Never derive origin or a trusted client IP from arbitrary forwarded headers. Require the configured exact origin for mutation routes and future WebSocket upgrades. Revoke the current session on logout and notify the run service.
- [ ] Run `npm run test:server` and `npm run build`. Expect exit 0. Commit `feat: register players and manage secure sessions`.

## Task 3 — Make Workshop purchases transactional

**Files:** Create `src/shared/workshop.ts`, `server/workshop/store.ts`, `server/workshop/routes.ts`, and `tests/server/workshop.test.ts`. Modify `server/app.ts`.

**Interfaces:** `WorkshopUpgradeId = 'vitality' | 'practice' | 'reach'`, `WorkshopRanks = Record<WorkshopUpgradeId, number>`. Define `WORKSHOP_UPGRADES` and `nextRankPrice(rank: number): number | null`. `purchaseUpgrade(accountId: string, input: PurchaseRequest): Promise<PurchaseResult>` returns `purchased`, `insufficient-charms`, `max-rank`, `stale-rank`, or `id-conflict` plus authoritative Workshop state. `readWorkshop(accountId: string): Promise<WorkshopView>` serves fresh state.

- [ ] Test rank 1 from 5 to 0 Charms, prices at all ranks, insufficient funds, stale expected rank, and max rank. Run two requests concurrently against a balance of 5 and assert exactly one increment, balance 0, and no second charge on replay by purchase ID. Reuse that ID with a different upgrade and verify conflict without mutation.
- [ ] Run `npm run test:server -- tests/server/workshop.test.ts`. Expect failure until the transaction exists.
- [ ] Lock the owner account row first. Look up the purchase ID before checking `expectedRank` and compare the original request payload. Record the outcome and response snapshot inside the same transaction as the balance and rank writes. A second request for the same displayed rank rejects as stale if the first already changed it. A retry of the original purchase ID returns the original outcome. Emit new current state on a subsequent Workshop read. Reuse this account-first lock order for reward finalization.
- [ ] Run `npm run test:server` and `npm test`. Expect exit 0. Commit `feat: purchase permanent Workshop ranks`.

## Task 4 — Snapshot permanent bonuses in the shared engine

**Files:** Modify `src/game/types.ts`, `src/game/run.ts`, `src/game/upgrades.ts`, `src/game/combat.ts`. Create `tests/sim/workshop.test.ts`. Prepare the run-start persistence method in `server/runs/store.ts`.

**Interfaces:** Extend `createRun(seed: number, workshopRanks?: Readonly<WorkshopRanks>): RunState`. Default to all rank 0. Copy the snapshot into the run. `startSavedRun(accountId: string): Promise<SavedRunStart>` returns a run ID, the seed, and the saved snapshot to the **room service**. The HTTP handler returns the run ID to the player.

- [ ] Test rank 1 Vitality starts at **110/110 HP**, rank 1 Practice changes the base cooldown from **192 to 181 ticks** after rounding, and rank 1 Reach changes base pickup radius from **48 to 56**. At rank 1 Reach plus rank 1 Magnet, expect radius **80**. At rank 1 Practice plus rank 1 Soft Paws, expect **158** cooldown ticks. Test that editing the passed object or buying a later rank does not alter the active run and that guest initialization remains identical.
- [ ] Run `npm test -- tests/sim/workshop.test.ts`. Expect the bonus tests to fail before implementation.
- [ ] Apply `100 + 10 × vitality` to both starting and max health. In `combatStats` compute one final rounding step for dash cooldown with `ceil(192 × (1 − 0.06 × practice) / SoftPawsDivisor)`. Add `8 × reach` to pickup radius alongside the run-local Magnet modifier. Keep Workshop ranks separate from run-upgrade ranks. Keep `orbitPosition` and view helpers typed against only the run fields they consume when introducing `RunFrame`.
- [ ] Persist the Saved Solo ID, seed, engine version, and Workshop snapshot under the same owner-row lock used for purchases. Repeated starts while an active run exists return its original ID and snapshot. Test both orderings of start versus purchase so a newly bought rank appears only when the purchase commits first.
- [ ] Run `npm test`, `npm run test:server`, and `npm run build`. Expect exit 0. Commit `feat: snapshot Workshop bonuses for Saved Solo`.

## Task 5 — Run authoritative Saved Solo matches

**Files:** Create `src/shared/saved-solo.ts`, `server/runs/live.ts`, `server/runs/socket.ts`, `server/runs/routes.ts`, and `tests/server/saved-solo.test.ts`. Modify `server/app.ts`.

**Interfaces:** `createSavedSoloService(deps: LiveRunDependencies): SavedSoloService` uses the engine and `startSavedRun`, provides `start(accountId): Promise<{runId: string}>` and `attach(identity, runId, connection): Promise<void>`, and calls `onFinished(runId, accountId, summary)` once per live completion. Transport handlers normalize and validate `ClientRunMessage` before dispatch. Implement synchronous tick advancement behind an injected scheduler and monotonic wall clock.

- [ ] Test real socket ownership and Origin acceptance, then use a fake scheduler to check 60 active ticks per second, 20 snapshots per second at most, immediate attach state, rejection of stale/duplicate picks and malformed messages, and release of held movement at 250 ms. Test one dash edge per sequence, pause and draft freezing, and disconnect at an open draft. A same-account reconnect at 14 seconds must receive the same active tick, HP, and draft ID. At 15 seconds the run is abandoned. A second account never receives the frame. Input from a detached socket does not change the run.
- [ ] Run `npm run test:server -- tests/server/saved-solo.test.ts`. Expect failures before the service exists.
- [ ] Load the server-owned seed and rank snapshot, create the original Phase 1 run, and advance it on the server. Attach at most one live socket per run, rejecting a second live tab with an **Already playing in another tab** status. Reconnect after a close to the same account and track connection identity so late close events and messages from the prior socket cannot affect the replacement. Close a revoked or expired session's socket and apply the normal disconnect window. Start with a 4 KiB inbound frame limit, 120 input messages per second per socket, and a five-second ping with a ten-second no-pong deadline. Close slow sockets whose outbound buffer exceeds 512 KiB so they can reattach to a fresh snapshot. Discard queued motion and dash edges at detach.
- [ ] Model disconnect as a room-level freeze separate from `RunState.status`. During the grace window advance no active ticks and preserve pause or draft. On the 15-second deadline, or on an explicit leave, call `abandonRun` once. An issued run that never attaches also expires after 15 seconds. Confirm account membership before start, resume, and attach. Send urgent state changes on the next scheduled snapshot and keep the immediate initial snapshot as the attach response. Terminate the active tick loop after `getSummary` returns a terminal result.
- [ ] Run `npm run test:server` and `npm test`. Expect exit 0. Commit `feat: run Saved Solo on the server`.

## Task 6 — Save results, history, and rewards exactly once

**Files:** Modify `server/runs/store.ts`, `server/runs/live.ts`, `server/runs/routes.ts`, `server/index.ts`, and `src/shared/saved-solo.ts`. Create `tests/server/results.test.ts`.

**Interfaces:** `savedSoloReward(summary: Readonly<RunSummary>): number`, `finalizeSoloRun(runId: string, accountId: string, summary: Readonly<RunSummary>): Promise<SavedRunResult>`, and `getRunResult(accountId: string, runId: string): Promise<RunResultView | null>`. `RunResultView` distinguishes `active`, `saving`, `ready`, and `interrupted` states. `listRunHistory(accountId, cursor): Promise<HistoryPage>` returns scoped records and the next cursor.

- [ ] Test a 185-second, one-boss victory for **11** Charms and a natural defeat with the same counters for **8**. Test `1799` ticks gives no time reward, `1800` gives one, and any abandonment yields zero. Race two finalizers for the same run, then simulate commit-before-response loss and retrieve it by run ID. Assert a single result, a single positive ledger entry, and the correct balance. Inject a rollback between run result and ledger writes and verify a server retry succeeds once. Exercise history ordering and authorization, and assert that a restarted process preserves committed rewards and marks lost live runs interrupted at zero.
- [ ] Run `npm run test:server -- tests/server/results.test.ts`. Expect the result and ledger assertions to fail before persistence.
- [ ] Compute `floor(summary.tick / 1800) + 2 × summary.bossKills + (victory ? 3 : 0)` for natural results. Persist the terminal summary, result, positive ledger credit, and balance in one transaction. Lock account then run, return the original result on duplicates, and freeze the balance after payout for historical display. Use one attempt at a time per run for retry. Until the DB confirms the immutable result, keep the room result marked saving and retry transient failures with capped backoff. If the process dies before committing, recover as interrupted with no payout.
- [ ] Acquire a PostgreSQL advisory lock on a dedicated connection so one process owns in-memory runs for Phase 2. On ownership acquisition, mark prior live runs interrupted, set their finished timestamp for history, and preserve finalized rows. Stop accepting/advancing runs if the owner connection is lost. Owner-only result and history routes return committed data, or an explicit live/saving/interrupted state. Ended sockets can be closed once results are available over the API.
- [ ] Run `npm run test:server` and `npm test`. Expect exit 0. Commit `feat: persist Saved Solo history and exactly-once rewards`.

## Task 7 — Connect the account loop and verify the release

**Files:** Create `src/browser/run-driver.ts`, `src/browser/account-api.ts`, `src/browser/account-ui.ts`, and `tests/e2e/account-loop.spec.ts`. Modify `src/main.ts`, `src/browser/ui.ts`, `src/browser/render.ts`, `src/styles.css`, `playwright.config.ts`, `README.md`, and `testing.md`.

**Interfaces:** `RunDriver` exposes `move(input: RunInput): void`, `pause(): void`, `resume(): void`, `pick(draftId: number, upgradeId: UpgradeId): void`, `abandon(): void`, and `dispose(): void` with a frame callback. The local driver advances on the existing `createClock`. The remote driver streams inputs and displays server snapshots. `AccountApi` wraps the typed endpoints and keeps session credentials in cookies.

- [ ] Add Playwright `test('saved solo earns charms and the next run uses the Workshop purchase', …)`. Register, refresh, win Saved Solo through the shipped UI and verify the confirmed reward matches the server's duration, boss count, and victory formula, buy Vitality rank 1 for 5, reload the history summary, then start another Saved Solo and assert **110/110 HP**. Drive deterministic clock/seed only in a separate test-launcher process. The browser uses the real API, socket and UI. No test route, reward seeder, or clock override ships in the release entry.
- [ ] Add Playwright cases for keyboard sign-in and pending/error labels, draft reconnect, result pending then confirmed, rank persistence after sign-out/sign-in, and guest mode when `/api/me` fails. Run at 1024 × 720 and 1440 × 900. Assert visible focus and no arena overflow. Run all existing Phase 1 browser cases against the same checkout.
- [ ] Run `npm run test:e2e -- --grep 'saved solo|account'`. Confirm the new cases fail at missing navigation or remote behavior before implementation.
- [ ] Add **Sign In**, **Sign Up**, the account menu, **Saved Solo**, **Workshop**, and **Run History** without replacing the Phase 1 renderer or sprites. Use native labeled fields and controls. Return authenticated users to the requested screen after sign-in. Cards show current rank, next effect, next price and **Max Rank** at 3. Display the server's confirmed balance after purchases. For a lost response, retain the purchase ID until a definitive response arrives.
- [ ] Reuse the Simulation/Canvas interface in both run drivers. Clear controls during blur/disconnect, show a reconnect state, and restore an eligible live run via `GET /api/saved-solo/active`. Keep the run ID in the page URL while viewing a Saved Solo run or its summary, so refresh can also recover a just-committed result by ID. Restore pause and draft on the latest frame. For results, display **Saving result** while polling the run ID once a second for up to ten seconds. If confirmation is delayed, show **Result pending** with a status retry. Show the credited amount only after the server confirms it. **Play Again** starts a new run with a fresh Workshop snapshot, and **Workshop** and **Main Menu** restore normal navigation.
- [ ] Run `npm ci`, `npm run db:migrate` against a disposable database, `npm test`, `npm run test:server`, `npx playwright install chromium`, `npm run test:e2e`, and `npm run build`. Confirm exit 0. On a staged HTTPS origin with a test database, verify production cookie attributes and same-origin socket attachment, then play one complete account-to-purchase flow and one guest run. Record build, browser, test counts, evidence, and any differences between accelerated browser runs and real-time play in `testing.md`. Document the selected deployment configuration and command in `README.md`.
- [ ] Commit `feat: connect the Phase 2 account and progression loop`.

## Phase 2 acceptance

| Release check | Evidence |
|---|---|
| Username/password and isolation | `ACCT-01` through `ACCT-04`, authentication integration tests and HTTPS browser smoke check |
| Permanent rank and purchase concurrency | `META-01`, `META-02`, next-run HP in Playwright, snapshot and transaction tests |
| Server authority and reconnect | Saved Solo slice of `NET-01` plus `META-04`, real-socket and fake-clock room tests |
| Repeat-safe history and payouts | `META-03`, `NET-02`, the database rollback/response-loss cases and history reload in Playwright |
| Core Phase 1 gameplay | Existing simulation and Chromium regression suites, plus guest mode with the account API unavailable |

### References

- [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [OWASP Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [PostgreSQL row locks](https://www.postgresql.org/docs/current/explicit-locking.html)
- [Vercel WebSocket public beta](https://vercel.com/changelog/websocket-support-is-now-in-public-beta)
