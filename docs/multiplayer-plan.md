# Online Multiplayer Implementation Plan

**Goal**  
Let two signed-in players join a private room and play 1v1 Survival or Duo Survival, then find their results and Star Charms in Run History.

**Architecture**  
The existing Fastify worker holds private rooms and accepts authenticated, same-origin WebSocket inputs. The TypeScript game engine simulates both players at 60 ticks per second and publishes snapshots at 20 Hz. The browser renders those snapshots with the Paper Moon Theatre assets. PostgreSQL stores one participant record per seat and commits both results and reward ledger entries in one transaction.

**Spec**  
See [spec.md](../spec.md), especially sections 4, 6–9. Build on the expanded Paper Moon roster, weapon paths and Pacts.

## 1. Extend the simulation

- [x] Share the enemy, projectile, encounter and weapon systems across both game modes. Preserve Solo timing, outcomes and reward rules.
- [x] Run two isolated 480 × 640 simulations in Duel, from one seed and active clock. Mirror the right pane and its movement input. Suppress drops and Workshop bonuses, replace any remaining encounter on the next encounter slot, and resolve both deaths on the same tick.
- [x] Draw the same ordered three-card offer for both duel seats at each 30-second boundary. Use the common eligible deck so every displayed card can be applied to either build.
- [x] Run Duo on one 960 × 640 stage. Share enemies, projectiles, pickups, XP and encounter progression. Give each player their own stats, weapon cooldowns, Pacts and Workshop ranks. Continue the encounter rotation after Ink Moon.
- [x] Implement 12 seconds downed, two seconds holding E within 64 units to revive, 30% max HP on revival and a one-second shield. Resolve damage before revives and revives before timeout. Let eliminated players spectate.

## 2. Add the room and persistence service

- [x] Create and join by six-character private room code. Reserve Chococat for the creator and Keroppi for the invitee. Start a three-second countdown when the host starts with both ready. Cancel when either seat disconnects, leaves or un-readies.
- [x] Validate input shape, origin, session, seat, sequence and card membership. Expire stale movement at 250 ms. Pause active time during drafts, accept one selection per eligible player, and default to the first card after eight wall-clock seconds.
- [x] Reattach the same seat, including locked draft choices, within 15 wall-clock seconds. A leaving Duel player forfeits. A leaving Duo player forfeits their payout and the partner can continue.
- [x] Snapshot ranks at match start. Finalize both participant rows together under ordered account locks. Use the existing reward ledger and include online mode, result, both builds and survival times in history.

## 3. Connect the Paper Moon UI

- [x] Add both online modes, sign-in continuation, room creation/join, invitation link and lobby controls.
- [x] Show a split arena for Duel and one stage for Duo. Distinguish P1 and P2 by character and shape, label the local seat, and show revive state, shared XP, build, draft deadline and connection status.
- [x] Add online leave confirmation without pausing combat. Confirm saved payouts before showing them and reopen saved online summaries from Run History.

## 4. Verify

- [x] Run TypeScript checks, existing Solo tests, deterministic multiplayer simulation/room tests, and PostgreSQL integration tests.
- [x] Use two signed-in browser contexts to exercise create/join, Ready/Start, same Duel draft, reconnect and forfeit, then Duo gameplay and summary. Check the fixed pane order and no horizontal scrolling at 1024 × 720.
- [x] Check replayed result saves, a third account joining a full room, repeated commands, and independent Workshop ranks.
- [ ] Add targeted tests for interrupting an in-progress online match with a server restart and for a revive that completes on the exact timeout tick.

[Automated test coverage and deployment records](../testing.md)
