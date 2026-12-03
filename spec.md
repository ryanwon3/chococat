# Chococat’s Adventure · Paper Moon Theatre

**Current game ruleset** 0.3.0  
**Platform** Desktop browser, keyboard controls  
**Modes** Solo Practice, Saved Solo, 1v1 Survival, Duo Survival

## Current implementation

Paper Moon Theatre uses a cut-paper arena, distinct enemy and weapon art, and the Chococat and Keroppi avatar animations. Solo Practice runs in the browser. Saved Solo and both online modes use the server, with account history and Star Charms stored in PostgreSQL.

- The current arsenal has 11 weapons, with five ranks and two upgrade paths per weapon. Stardust drafts can expand the player's loadout to three weapons. In Solo and Duo, a fourth choice can offer Moonveil Ward, Mending Bell, or Silk Tether after the first draft while a slot is free.
- Brass Crab, Silk Astronomer, and Twin Lanterns add miniboss encounters with Pact rewards. Orrery Keeper, Midnight Telescope, and Ink Moon are the three major bosses.
- The 1v1 server offers an identical three-card draft to both players every 30 active seconds. Duo shares the arena and XP. Each player has a separate build and can revive their teammate. The host is Chococat and the guest is Keroppi.
- The rest of this specification records the original 0.1 design and acceptance targets. The implementation plan and verification log record what was built and tested.

[Multiplayer implementation plan](./docs/multiplayer-plan.md) · [Testing and verification](./testing.md)

## 1. Game overview

At midnight, Chococat’s observatory comes alive. Ink creatures spill across the floor, clockwork insects charge through the halls, and the telescope starts firing constellations. Chococat and Keroppi defend the observatory with star-powered weapons.

The game is a top-down bullet-hell survivor. Weapons fire automatically. The player moves through enemy formations, dodges projectiles, times short dashes, and chooses upgrades that change how they fight. Every run ends with a summary. Signed-in players earn Star Charms from eligible runs and spend them on permanent upgrades in the Observatory Workshop.

### Player assignments

| Mode | Player 1 | Player 2 |
|---|---|---|
| Solo | Chococat | — |
| 1v1 Survival | Chococat, left half | Keroppi, right half |
| Duo Survival | Chococat, shared arena | Keroppi, shared arena |

In multiplayer, the room creator occupies Player 1 and the invited player occupies Player 2. These assignments are fixed for the match, including after a reconnect. Both duel players see Chococat on the left and Keroppi on the right from their own browsers.

The numerical values in this document are initial tuning targets. Each build uses a versioned set of values so a run uses the same rules from start to finish.

## 2. What the game looks like

The observatory has a midnight-blue floor, a brass compass inlaid at its center, and tall windows with a dark sky beyond them. The presentation feels like a cozy illustrated storybook. The action layer stays crisp enough to read when the arena fills with projectiles.

| Element | Visual direction |
|---|---|
| Arena | Fixed top-down view of a rectangular observatory floor. Muted floorboards and faint constellation lines sit behind the action. The playable boundary is clearly marked. |
| Chococat | Dark charcoal cat with pointed ears, a brown nose, and a blue collar. A circular blue marker and `P1` label identify the player. |
| Keroppi | Green frog with round eyes, rosy cheeks, and a striped shirt. A green diamond marker and `P2` label identify the player. |
| Friendly attacks | Short ivory or gold streaks, rings, and flashes. A projectile trail fades quickly after impact. |
| Hostile attacks | Coral projectiles with bright cores and dark outlines. Long-range attacks draw a patterned warning line or wedge before firing. |
| Pickups | Stardust appears as small violet diamonds. Healing appears as a pale mint heart. |
| Menus | Cream text and parchment-toned cards over midnight-blue panels. Rounded display lettering for titles and a readable sans serif for controls and HUD text. |
| Feedback | Brief hit flash, damage sound, a dash trail, a distinct pickup chime, and a boss entrance cue. A reduced-motion setting disables camera shake and reduces flashes and trails. |

Suggested palette: `#10132B` page background, `#252947` arena floor, `#F8E7BB` text, `#FFC76A` friendly attacks, `#FF6577` hostile attacks. Shape, outline, and labels reinforce information carried by color.

### Screens and layouts

| Screen | What appears and what the player can do |
|---|---|
| **Title** | Game title over a quiet observatory illustration. Primary action is **Play**. Secondary actions are **Workshop**, **Run History**, **Settings**, and **Sign In** or the account menu. |
| **Mode Select** | Three cards for **Solo**, **1v1 Survival**, and **Duo Survival**. Each says who plays and how the run ends. A guest can start Solo Practice. Workshop, saved Solo, and multiplayer require sign-in. |
| **Sign Up / Sign In** | Username and password fields, a show-password toggle, submit button, and a link to switch forms. Visible status for pending submission and errors. A successful sign-in returns the player to the screen that required it. |
| **Workshop** | Star Charm balance above three upgrade cards. Each shows current rank, next effect, cost, and a purchase button. A maxed card reads **Max Rank**. |
| **Online Lobby** | Mode name, copyable room code, and two slots labeled **P1 Chococat** and **P2 Keroppi**. Each shows username and readiness. The host starts a three-second countdown after both players are ready. |
| **Solo HUD** | Health and dash cooldown at top left, run clock and wave at top center, XP along the bottom, active weapon icons beside the XP bar, and boss health below the clock when a boss is present. |
| **1v1 HUD** | Equal-width arena halves divided down the middle, with a shared clock above them. Each half has username, character, health, and dash indicators. The local player’s pane has an additional **You** label. |
| **Duo HUD** | One arena with both characters visible. The top left and right show each player’s health and dash cooldown. Shared XP runs along the bottom. Downed players show a revive timer beside their character. |
| **Upgrade Draft** | Three cards labeled `1`, `2`, and `3`, each with name, icon, and effect. In 1v1, both browsers show the same three cards in the same order. In online drafts, each player sees their own locked choice and the time left to pick. |
| **Run Summary** | Outcome above run statistics and final upgrades. Shows the reward and its save status. Actions are **Play Again**, **Workshop**, and **Main Menu**, with **Workshop** available to signed-in players. **Play Again** starts a fresh Solo run or returns an online party to the lobby. |
| **Run History** | Most recent completed or abandoned runs first. Each row shows mode, datetime, result, duration, and earned Star Charms. Selecting a row opens its saved summary. |
| **Settings** | Master volume, music volume, sound-effects volume, reduced motion, and control reference. Preferences persist on that browser. |

The virtual arena is **960 × 640 units** in Solo and Duo. A duel uses two **480 × 640** arenas inside the same overall footprint. Scale uniformly to fit the viewport and preserve the arena bounds. At 1024 × 720 and up, both duel halves and their HUDs must fit without scrolling. Menus remain keyboard navigable.

## 3. Combat and controls

| Input | Action |
|---|---|
| `WASD` or arrow keys | Move. Diagonal movement uses the same total speed as straight movement. |
| `Space` | Dash in the current movement direction, or the last movement direction if standing still. Default facing at spawn is up. |
| `E`, held | Revive a nearby downed teammate in Duo. |
| `1`, `2`, `3` or click | Choose an upgrade card. |
| `Escape` | Open or close the Solo pause menu. In an online match, open a local settings or leave menu while the match continues. |

Ignore gameplay shortcuts while a text field has focus. Clear held movement and revive input when the browser loses focus. Dash requires a new keypress, so holding Space does not keep dashing.

### Base player rules

- **Health:** 100 HP. No passive healing. The player enters the downed or defeated state at 0 HP.
- **Movement:** 180 arena units per second. The player’s center stays at least 12 units inside the arena boundary.
- **Dash:** 2.8× current movement speed for 0.18 seconds, with damage immunity during the dash and a 3.2-second base cooldown measured from the start of the dash. A dash stops at the arena boundary.
- **Damage:** Enemy contact and projectile hits reduce health. After taking damage, a surviving player is immune for 0.6 seconds. A hostile projectile is removed when it deals damage to a player. It can pass through an immune player.
- **Starting weapon:** Comet Thread fires a 12-damage shot every 0.55 seconds toward the nearest enemy in range, up to 460 units away. Ties use enemy spawn order. The weapon waits until a target is in range.
- **Pickups:** Stardust within 48 units moves toward a living player and is collected once on contact. Every 12th regular enemy killed drops a heart in Solo and Duo, counted per arena. A heart restores 20 HP up to max HP and is only collected by a living player below max HP. Hearts expire after 20 active seconds.
- **Clock:** Active time advances only while combat is running. It freezes on a Solo pause and during any upgrade draft. The lobby countdown, draft countdown, and reconnect grace periods use wall-clock time.

A simulation tick applies all damage, then resolves deaths and victory. In Solo, reaching 0 HP on the same tick as the final boss dies produces a defeat. In 1v1, deaths on the same tick produce a draw.

## 4. Run upgrades

Solo and Duo gain XP from stardust. Players start at level 1, with **6 XP** required to reach level 2. Each subsequent level costs four more XP than the previous one. Excess XP carries over. A pickup that crosses several levels queues one draft per level, with combat paused until the queue is cleared. Duo shares XP and level, but each player has a separate build.

1v1 uses the active match clock for upgrade drafts. An offer begins at **0:30**, then at each additional **30 active seconds**. The server generates three distinct upgrade IDs from the match seed and draft number, independently of the wave schedule. Both players can take the same card.

### Upgrade pool

Rank `r` is the number of times the current run has selected that card. Rank zero grants the base value or leaves the weapon locked.

| Upgrade | Effect |
|---|---|
| **Comet Thread** | Adds `4 × r` damage to the starter projectile. Pierces one additional target at rank 2 and another at rank 4. |
| **Lantern Orbit** | Rank 1 adds one orbiting lantern. Its contact damage is `6 + 3 × r`, at most once per enemy every 0.45 seconds per lantern. Rank 3 adds a second lantern. |
| **Starfall Needle** | Rank 1 unlocks an impact at the nearest enemy within 360 units every 2 seconds. A small circle appears 0.4 seconds before impact. Deals `12 + 6 × r` damage in a 48-unit radius. |
| **Quick Wick** | Multiplies Comet Thread and Starfall Needle firing intervals by `1 / (1 + 0.12 × r)`, with a minimum interval multiplier of 0.35. Each rank above that threshold adds +2 damage to both weapons. |
| **Fleet Feet** | Adds `60 × r / (r + 3)` units per second to walking speed. |
| **Soft Paws** | Divides dash cooldown by `1 + 0.16 × r / (1 + 0.07 × r)`. |
| **Stardust Magnet** | Increases pickup radius by `96 × r / (r + 3)` units in Solo and Duo. Duel uses a separate deck that excludes this card because Duel has no pickups. |
| **Sturdy Heart** | Adds 10 max HP and heals 10 current HP each time it is picked. |

All cards in a mode’s deck remain eligible regardless of prior picks. Show the player’s own current and projected rank as secondary information. In 1v1 the card names, card order, and rules text are identical for both players.

Solo drafts wait for a selection. In online modes, give each player **8 wall-clock seconds** from the server-issued draft opening. Lock each valid selection once. When both picks are locked or the deadline passes, assign the first visible card to any eligible player who did not pick. Resume both simulations together. A player already eliminated in Duo is not required to pick.

## 5. Enemies, bosses, and pacing

### Regular enemies

| Enemy | Base HP | Contact damage | XP | Behavior and cue |
|---|---:|---:|---:|---|
| **Ink Mite** | 20 | 8 | 2 | Runs directly toward the nearest living player. Small silhouette with two bright eyes. Spawns in groups. |
| **Clockwork Beetle** | 34 | 12 | 3 | Approaches to 210 units, marks a straight lane for 0.65 seconds, charges along it for up to 260 units, then rests for 0.75 seconds. The lane locks at the start of the windup. |
| **Lantern Moth** | 24 | 8 | 3 | Maintains roughly 200–260 units of distance, circles its target, and fires a three-projectile fan every 2.4 seconds. A lantern flare precedes the shot by 0.35 seconds. Each bullet deals 9 damage. |
| **Paper Spider** | 35 | 10 | 3 | Alternates between approaching and retreating. Every 4 seconds it marks the target’s current position, then lays an 80-unit-diameter web after 0.5 seconds. The web lasts 4 seconds and slows movement 30%. Overlapping webs do not stack. |
| **Mirror Owl** | 40 | 11 | 4 | Strafes around its target at roughly 260 units. Every 3 seconds it marks the position the target would reach after 0.35 seconds of its current movement, then fires a fast 13-damage bolt after a 0.5-second windup. |

Enemy AI is defined through states such as approach, windup, attack, and recover. Telegraphs identify which attack has started and where it will land. In Duo, enemies target the nearest living player when entering a targeting state. Exact distance ties resolve in favor of P1. A locked attack retains its direction if players move or swap positions.

### Bosses

| Boss | Base HP | Attack rules |
|---|---:|---|
| **Orrery Keeper** | 360 | Every 1.6 seconds, launches a ring of 18 evenly spaced positions with three adjacent positions omitted. The gap rotates one position per volley and is previewed by a 0.6-second floor cue. At 50% HP, the boss winds up for 0.8 seconds and reverses the gap rotation. Ring hits deal 14 damage. |
| **Midnight Telescope** | 580 | Cycles through a 1-second beam warning, a 1.4-second sweeping beam, and a 2-second recovery. The lens takes double damage during recovery. At 50% HP, adds four slow radial bullets at the start of each recovery. Beam hits deal 22 damage and bullets deal 12. |
| **Ink Moon** | 760 | Fires alternating aimed arcs every 1.8 seconds. At 50% HP, splits once into two orbiting halves that share the remaining HP equally at split time. Each half fires a four-bullet arc every 2.4 seconds, offset by 1.2 seconds while both live. Defeating one half removes that half’s future volleys. The boss is defeated when both halves reach 0 HP. Arc hits deal 16 damage. |

### Wave schedule

Regular batches start at **0:03** and repeat every **3 active seconds**.

| Active time | Regular batch |
|---|---|
| 0:03–0:27 | 2 Ink Mites |
| 0:30–0:57 | 3 Ink Mites and 1 Clockwork Beetle |
| 1:00–1:57 | 3 Ink Mites, 1 Clockwork Beetle, and 1 Lantern Moth |
| 2:00–2:57 | 3 Ink Mites, 1 Clockwork Beetle, 1 Lantern Moth, and 1 Paper Spider |
| 3:00 onward | 3 Ink Mites and 1 of each other regular enemy. Add 1 Ink Mite per full minute after 3:00, up to 8 extra. |

Spawn from seeded positions along the arena edges. The duel uses identical enemy types and relative spawn positions mirrored horizontally. Spawn events are independent of which player made kills, collected upgrades, or took damage. Enemy aim and movement react to each local player after spawning.

Every completed minute increases newly spawned enemy and boss HP by 10% of base HP. Round up. Duo adds one Ink Mite to each regular batch and multiplies all enemy and boss HP by 1.35 before rounding. Enemy damage stays fixed in the initial balance.

- **Solo:** Schedule the Orrery Keeper at 2:30, the Midnight Telescope at 5:00, and the Ink Moon at 7:30. If a previous boss is alive, queue the next boss until it is defeated. Defeating the Ink Moon wins the run.
- **1v1:** Schedule the same bosses on both sides at 2:30, 5:00, and 7:30, then repeat that rotation every 2:30 while both players survive. An uncleared boss expires without kill credit at the next boss slot. Begin both copies of the next encounter on the same tick.
- **Duo:** Use the Solo boss sequence and queue behavior. Keep spawning regular waves afterward and repeat the boss rotation every 2:30 for endless survival.
- **On boss entry:** Clear the existing regular enemies and hostile projectiles without counting them as kills. Skip the regular batch if it is scheduled for that same tick. Resume regular batches on the following three-second interval.
- **Entity limits:** Cap an arena at 120 regular enemies and 480 hostile projectiles. Drop the oldest corresponding entity without reward when adding a new one above its cap. Show clear boss cues even at the cap.

## 6. Mode rules

### Solo

- **Solo Practice** is playable as a guest. Its simulation runs locally and does not award Star Charms or save account run history.
- **Saved Solo** runs on the server for a signed-in player. It can award Star Charms and save a summary.
- Pause freezes gameplay until Resume. Leaving confirms abandonment and opens a summary. Victory and natural defeat open the summary automatically.
- A Saved Solo disconnect freezes the run for up to 15 wall-clock seconds. Reconnecting to the same account within that window restores the run. Expiration records an abandonment.

### Online 1v1 Survival

- Chococat on the left and Keroppi on the right start with the same HP, movement, dash, weapon, and an empty run-upgrade build. Workshop ranks do not affect either side.
- Both arenas share a match seed and clock. Enemies and attacks stay inside their own halves. Duel uses no XP pickups or healing drops.
- The server completes both arenas’ updates for a tick before deciding the outcome. If one falls, the other wins. If both fall that tick, both get a draw.
- The summary shows the loser’s exact survival time and the winner’s time at match end, with the winner labeled **Still standing**. The result is determined independently of how the displayed clock rounds the time.
- A disconnected player keeps their seat for 15 wall-clock seconds. Their character stands still and continues to take damage. The match and draft countdown keep running. Reconnect restores the same character, build, health, and pane from server state. If the grace period expires in a live match, that player forfeits. If both grace periods expire with both players absent, record an abandonment.
- Explicitly leaving a live duel forfeits immediately. A forfeit awards a win to the opponent and no Star Charms to either player. A natural elimination that occurs before grace expiry uses the normal result and reward rules.

### Online Duo Survival

- Chococat and Keroppi occupy one arena and start 80 units apart near center. They cannot damage or block each other. Both use their own applicable Workshop ranks, health, weapons, and upgrades. XP and wave progress are shared.
- At 0 HP a player becomes **Downed** for 12 active seconds. They stop moving, firing, and collecting items. The survivor can hold `E` within 64 units for 2 continuous active seconds to revive them at 30% max HP, rounded up, with 1 second of damage immunity. Releasing `E`, stepping out of range, or taking damage resets revive progress.
- Resolve damage and downs first, then revives, then expired down timers. A revival completed at the exact timer boundary succeeds if the reviver is still alive and eligible. Two downs on the same tick end the run before a revive can occur.
- A downed player whose timer expires becomes **Eliminated** and spectates the survivor. The run continues while one player is alive. The final down opens the team summary for both players.
- A disconnect preserves the seat for 15 wall-clock seconds and leaves the character idle. Expiry or explicit leave removes that player from combat and disqualifies that seat from a Star Charm payout. The other player may continue. If no living connected player or reconnectable living seat remains, finalize the run. A room abandoned by both players ends as **Abandoned** with no payout.

## 7. Accounts, Workshop, and history

### Account behavior

- Sign up with a unique username and password. Usernames have 3–20 ASCII letters, digits, or underscores. Compare usernames case-insensitively and preserve the chosen display casing. Passwords are 12–128 Unicode code points and preserve case and spaces.
- Store a randomly salted **Argon2id** hash per account, using at least 19 MiB memory, 2 iterations, and parallelism 1. Sign-in verifies the hash over HTTPS. Passwords and hashes never appear in API responses, client storage, or logs.
- A login creates a server-side session with an opaque session ID in a Secure, HttpOnly, SameSite cookie. Refreshing a page preserves a valid session. Signing out revokes it. Signed-in writes validate both session and request origin.
- Give invalid username/password combinations the same error message. Rate-limit credential attempts. Display actionable checks for invalid signup fields and unavailable usernames.
- Guest mode never silently registers an account or converts local XP into persisted currency.

### Workshop

Start new accounts at **0 Star Charms** and rank 0 for all upgrades.

| Upgrade | Effect per rank | Rank costs |
|---|---|---|
| **Familiar Vitality** | +10 starting and maximum HP | 5, 10, 20 |
| **Paw Practice** | Reduces base dash cooldown by 6% per rank, before run-upgrade modifiers | 5, 10, 20 |
| **Stargazer’s Reach** | +8 units of base pickup radius | 5, 10, 20 |

Purchases take effect on the next eligible Solo or Duo run. Snapshot the ranks at run start. A purchase charges the exact next-rank cost and increments exactly one rank in a single transaction. An authenticated retry with the same purchase ID returns the prior outcome. Concurrent purchases cannot overdraw the balance or buy past rank 3.

### Star Charms and run records

For an eligible signed-in player:

`Star Charms = floor(active seconds ÷ 30) + 2 × bosses defeated + Solo victory bonus`

The Solo victory bonus is **3**. Duo uses the team’s boss count. Duel uses the player’s own arena boss count. Natural defeats, victories, and draws can earn rewards. Guest, abandoned, and duel-forfeit outcomes earn zero. A Duo player who is knocked out normally remains eligible. A Duo player who leaves or lets their reconnect grace expire loses eligibility.

Example: a saved Solo victory at 185 seconds with one boss defeated grants **11 Star Charms**. A natural defeat at the same time with the same boss count grants **8**.

Finalizing a run saves the authoritative summary and credits each eligible account exactly once. A reload after saving shows the same reward. If saving is delayed, surface **Saving result** and retry by run ID. If saving cannot be confirmed, display **Result pending** and keep the amount uncredited in the UI until the server confirms it.

### Summary fields

All modes show outcome, active duration, regular enemies defeated, bosses defeated, damage dealt, and current run-upgrade ranks. Signed-in runs show Star Charms awarded and resulting balance. A duel shows both sides’ survival times and builds. Duo shows team totals, each player’s stats, revives completed, and the farthest boss reached.

## 8. Lobby, multiplayer, and backend behavior

- A signed-in player creates a private lobby or joins via a six-character room code. Normalize code casing and surrounding spaces. An invalid, full, expired, or already-started room gets a visible error. An empty lobby expires after 10 minutes.
- A room seats two distinct accounts. The creator is P1. The invitee is P2. Before a match, the host can start only once both players mark Ready. If either un-readies or departs during countdown, cancel it. If the host leaves before the start, dissolve the room and notify the remaining player.
- The server owns the clock, enemy AI, positions, damage, offers, selections, winner, and rewards for signed-in runs. Clients send movement, dash, revive, and choice inputs. A client does not submit its own damage, result, or reward total.
- Use one shared game-rules implementation across guest Solo and server-authoritative matches. Initial implementation target is a TypeScript simulation and Canvas 2D client, with a Node room server and PostgreSQL for account data.
- Run combat at a fixed **60 simulation ticks per active second** and send room state at up to **20 updates per second**. The client may interpolate rendering between updates. The server clears continuous input after 250 ms without fresh input. A reconnect obtains an authoritative snapshot and the current draft deadline if a draft is in progress.
- Store accounts, sessions, account upgrade ranks, purchase transactions, runs, participant results, and reward ledger entries. Enforce one reward per `(run ID, account ID)` at the database level.
- Closing a result screen, refreshing, or replaying a request cannot start another payout. A room server restart must preserve already committed results and purchases. An in-progress match lost in a restart is shown as interrupted and pays no reward.
- **First playable milestone:** guest Solo, one arena, Chococat, the first three enemy types, six cards, and the Orrery Keeper at 2:00. Use the starter deck without Starfall Needle or Fleet Feet. Defeating the Keeper ends the prototype in victory. Aim for a roughly three-minute first run.
- **Build sequence:** first playable Solo → accounts and Workshop → two-client 1v1 → shared-arena Duo → full wave and boss roster, settings, and UI polish.

## 9. Acceptance tests

Use three test accounts, two independent browser sessions, a fixed seed, and an injectable test clock. Use deterministic scenario fixtures to set HP, XP, positions, cooldowns, and match time without waiting. Fixtures are available only in the test environment.

Run simulation tests at fixed ticks, account tests against a test database, and multiplayer tests with two connected clients. For visual cases, inspect browser screenshots at 1024 × 720 and 1440 × 900. The following are pass criteria for the implementation.

| ID | Scenario and action | Pass condition |
|---|---|---|
| UI-01 | Open the title screen as a guest. Use only Tab, Enter, and Escape to reach the mode menu and start Solo Practice. | Focus is visible. Solo starts as Chococat. Workshop, saved Solo, and online modes show a sign-in entry point. |
| UI-02 | Start a duel in two 1024 × 720 browser windows. | Both windows show equal arena halves without horizontal scroll. Chococat is left, Keroppi is right, and each browser labels only its own pane **You**. |
| UI-03 | Load a busy boss fixture with both types of projectile and low player health. Inspect the screenshots in grayscale. | Hostile bullets, friendly attacks, warning zones, player markers, and health state remain distinguishable by shape, outline, or text. |
| UI-04 | Enable reduced motion and mute sound. Trigger a dash, a hit, and a boss entrance, then refresh. | Shake is disabled, flashes and trails are reduced, sound is muted, and settings persist. Telegraphs remain visible. |
| CORE-01 | Starting away from walls, move for 60 ticks horizontally, then reset and move diagonally for 60 ticks. | The distance in each trial is 180 units, within simulation precision. The player stops at the arena boundary when movement would take them outside it. |
| CORE-02 | Dash into a projectile. Hold Space past the cooldown. Release and press it again. | The projectile deals zero damage during the dash. A held key does not trigger a second dash. A new press after the 3.2-second cooldown does. |
| CORE-03 | Place two enemies at equal distance, one spawned earlier. Start with Comet Thread ready. | The first shot hits the earlier spawn. Rank 0 deals 12 damage. Rank 1 deals 16. |
| CORE-04 | Hit a 100-HP player twice for 9 damage, with the second hit 0.2 seconds after the first. Hit again at 0.7 seconds. | HP goes to 91, stays at 91 for the second hit, and goes to 82 for the third. |
| CORE-05 | Set a player to 95/100 HP and overlap one 20-HP heart. Separately, overlap it at full HP. | The first player reaches 100 HP and consumes the heart. The full-health player leaves the heart available. |
| CORE-06 | Pause Solo at 25 active seconds for 10 wall-clock seconds. Resume. | The clock, positions, attack cooldowns, and wave schedule stay fixed during pause. Combat resumes from the paused state. |
| UPG-01 | Give a level-1 Solo player a fixture pickup worth 30 XP. Pick a card in each offer. | The character finishes at level 4, with three applied picks and one draft per level. No combat ticks advance while those drafts are open. |
| UPG-02 | From rank 0, select Lantern Orbit and then pick it twice more in later drafts. | One damaging lantern appears at rank 1; a second appears at rank 3. The summary reports Lantern Orbit rank 3. |
| UPG-03 | In Duel, give P1 15 kills and P2 zero before 0:30. Advance to 0:30 and choose different cards. | Both clients get the same three upgrade IDs in the same order on the same authoritative tick. Each applies only its own chosen card. |
| UPG-04 | In an online draft, have P1 submit a valid choice, submit it twice again, and have P2 miss the deadline. | P1’s choice applies once. At 8 wall-clock seconds, P2 receives the first offered card. Active time stays frozen until resolution. |
| AI-01 | Stand inside a Beetle’s targeting range and move sideways after its warning lane appears. | The warning lasts 0.65 seconds. The Beetle charges down the marked lane without turning toward the moved player. |
| AI-02 | Trigger a Moth, Spider, and Owl attack in separate fixtures. | The Moth fires three bullets after its flare. The Spider’s marked web slows movement by 30% and expires. The Owl shoots the marked predicted position even if the player turns after the warning. |
| AI-03 | Run the Orrery Keeper through two volleys, then cross 50% HP. | Each volley has a three-position gap. It rotates one position per volley before the threshold. It reverses after the phase-change windup. |
| AI-04 | Attack the Midnight Telescope with the same shot outside and during recovery. | The shot deals double damage during recovery. The beam warning precedes the sweep. Below half health the recovery begins with four radial bullets. |
| AI-05 | Drop the Ink Moon to 50% HP, defeat one half, then defeat the other. | It splits once. The defeated half stops firing. The run credits one boss defeat only when the second half dies. |
| AI-06 | Advance a Solo fixture past 5:00 while the Orrery Keeper is alive, then defeat it. | The Telescope waits until the Keeper is defeated. Only one boss encounter is active. |
| SOLO-01 | Defeat the Ink Moon alive, then run a fixture where both Chococat and the Ink Moon die on the same tick. | The first run opens **Victory**. The second opens **Defeat**. Both summaries include completed stats and final build. |
| SOLO-02 | Complete a Guest Solo run and refresh. Sign in afterward. | Practice showed a summary. It did not affect the account’s history or balance. |
| LOBBY-01 | Create a Duo room as account A. Join as account B using the lowercase code with surrounding spaces. Try joining as C. | A is P1 Chococat. B is P2 Keroppi. C receives a full-room error. The lobby cannot seat A twice. |
| LOBBY-02 | Ready both players and start countdown. Un-ready P2 during countdown. Repeat with both remaining ready. | The first countdown cancels. The second launches exactly one match after three wall-clock seconds. |
| DUEL-01 | Give the two accounts different Workshop ranks. Start a duel, then a Duo run with the same accounts. | Duel starting stats are equal. In Duo, each player gets their own saved Workshop bonuses. |
| DUEL-02 | Play a fixed-seed match with widely different kill rates on each side. Compare spawn logs through the first two boss slots. | Both logs have identical times and enemy types, with mirrored entry positions. Both boss encounters begin on the same server tick. |
| DUEL-03 | Force P1 to 0 HP one tick earlier than P2 would fall. Repeat with both reaching 0 on the same tick. | In the first case P2 wins while still alive. In the second both summary screens report a draw. |
| DUEL-04 | Disconnect Keroppi during a draft, reconnect within 15 seconds, and repeat with expiry instead. | Reconnect restores P2 and the authoritative draft state. Expiry forfeits if the match is still live. The forfeit records an opponent win and zero rewards. |
| DUO-01 | Collect enough stardust with Chococat alone to reach level 2, then pick different cards on the two clients. | Both players reach level 2 at the same time. The two builds reflect their respective choices. Each pickup contributes XP only once. |
| DUO-02 | Down Keroppi. Start reviving, step outside 64 units, return, and hold `E` for two uninterrupted active seconds. | The first attempt resets. The second restores Keroppi at 30% max HP with one second of immunity. Chococat’s revive count increases once. |
| DUO-03 | Hold a revive through a global draft. Repeat in a fixture where the revive finishes on the same tick the 12-second timer expires. | A draft advances neither revive progress nor the down timer. A valid revive at the timer boundary succeeds. |
| DUO-04 | Let one down timer expire, then continue as the survivor and finally take lethal damage. Repeat with simultaneous downs. | The eliminated player spectates while the survivor continues. The final or simultaneous downs open a summary on both clients. |
| DUO-05 | Defeat the first boss and keep both players alive. Later, disconnect one player past grace while the other remains alive. | The boss clear does not end the match. The active player can continue after the disconnect. The disconnected seat is ineligible for payout. |
| ACCT-01 | Register `StarCat`, then attempt to register `starcat`. Try an invalid username and a short password. | Only the first registration succeeds. Case-insensitive duplicate and invalid entries produce visible, actionable errors. |
| ACCT-02 | Register two test accounts with the same password. Inspect stored credentials and sign-in responses. | Both stored credentials are salted Argon2id hashes with different salts. No plaintext password or hash appears in the response or application logs. |
| ACCT-03 | Sign in, refresh, then sign out and reuse the former session. Attempt to fetch another account’s history. | Refresh preserves the valid session. The revoked session and access to the other account’s history are rejected. |
| ACCT-04 | Try logging in with an unknown username and with a known username plus the wrong password. Exceed the configured attempt limit. | The first two cases use the same error message. Excess attempts are throttled and never create a session. |
| META-01 | Give an account 5 Charms. Buy rank 1 Familiar Vitality, reload, and start a new Saved Solo run. | Balance becomes 0, rank 1 remains after reload, and the new run starts at 110/110 HP. |
| META-02 | With 5 Charms, submit two concurrent 5-Charm purchases for different upgrades. Retry the successful purchase ID. | Exactly one rank increases. Balance ends at 0. The retry returns the original outcome without another charge or rank increase. |
| META-03 | Finalize the same 185-second, one-boss Solo victory twice and reload the summary. | The summary reports 11 Charms. There is one run record, one reward ledger entry, and one 11-Charm balance increase. |
| META-04 | Disconnect a Saved Solo run and return before 15 seconds. Repeat with no reconnect. | The first run resumes from the frozen state. The second records abandonment and pays zero. |
| NET-01 | Send a draft pick for the wrong draft, a duplicate sequence number, and client-supplied damage or reward fields. | The server ignores or rejects unsupported data. No health, result, balance, or draft selection changes from invalid messages. |
| NET-02 | Interrupt result saving after the database commits but before the client receives confirmation. Refresh and retry by run ID. | One committed record and one payout remain. The UI transitions from pending to the confirmed result without duplicating the reward. |
| PERF-01 | Use a two-player fixture at configured entity caps on a 60 Hz desktop browser for 60 seconds. | Both clients remain responsive, controls and telegraphs remain visible, and entity counts stay within caps. Record frame rate and server tick timing; target at least 50 rendered FPS and a server tick processing p95 under 16.7 ms on the declared reference hardware. |

## 10. Release checklist

A launch build is ready when a new user can create an account, complete a saved run, see the correct reward, buy an upgrade, and use it in the next eligible run. Two people on separate browsers must also be able to join by room code, play a full duel with identical drafts, and play a Duo run through at least one successful revive and a team wipe.

Record the build version, browser versions, hardware used for performance tests, match seed, and pass or fail for every case above. Save the duel and Duo results alongside screenshots of the title screen, lobby, active run, upgrade draft, and summary.

### Security references

- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
