# Chococat’s Adventure · Paper Moon Theatre

**Solo Practice** runs in your browser. **Saved Solo** plays the same game on the server and saves signed-in players’ results, Star Charms, and Workshop ranks.

**1v1 Survival** puts two signed-in players in mirrored arenas. Both select from the same timed cards, and the player who lasts longer wins. **Duo Survival** gives the team one stage and shared XP, with separate weapons and Workshop ranks.

Choose either online mode, create a private room, and share the invite link or six-character code. Both players select **Ready**, then the host selects **Start match**. The host plays Chococat and the guest plays Keroppi. Hold **E** near a downed teammate for two seconds to revive them in Duo. Both players can find saved results in **Run History**.

## The feature I’m most proud of

The feature I'm most proud of is the multiplayer with friends. I've always wanted to be able to share and experience my projects together with my friends, so this was something I spent a lot of time working on.

## Combat and builds

Start with Comet Thread and up to two additional weapon slots. Stardust drafts offer new weapons, five-rank weapon paths, and general upgrades. Defeat a miniboss to choose a Pact with a lasting tradeoff or take supplies to heal. The expanded run culminates in the Ink Moon encounter. Both Solo modes use the same combat rules.

| Weapon | Effect | Upgrade paths |
| --- | --- | --- |
| Moonveil Ward | A rechargeable ward absorbs part of one hit. | Layered Paper absorbs more and recharges sooner. Thorn Lining retaliates and sets up impact attacks. |
| Mending Bell | Periodically restores HP, prioritizing the most wounded living player nearby in Duo. | Restorative Peal heals more and can reach both Duo players. Brisk Refrain rings more often. |
| Silk Tether | Casts a slowing net under a nearby enemy. | Lockstitch pins regular enemies and sets up impact attacks. Wide Weave catches more enemies and slows them longer. |

Ward and Bell use dedicated recharge times. All three options take a weapon slot. After the opening draft, Solo and Duo offer a fourth card for one of these weapons while a slot is open. In 1v1 they join the shared three-card pool.

## Run locally

Install Node.js 24 and PostgreSQL. Create separate application and test databases, copy [.env.example](./.env.example) to `.env`, and set the database URLs. Then run:

```sh
npm ci
npm --prefix server install --no-package-lock
npm run db:migrate
npm run dev:server
```

In a second terminal, run `npm run dev` and open **http://127.0.0.1:5173**. Use the same address as `APP_ORIGIN`. Use port 3000 for the local server so the Vite proxy reaches it. For Solo Practice alone, `npm ci` and `npm run dev` are enough.

| Input | Action |
| --- | --- |
| WASD or arrow keys | Move |
| Space | Dash |
| 1–4 or click | Choose an offered upgrade or Pact |
| E (Duo) | Hold near a downed teammate to revive |
| Escape | Pause in Solo or open the online match menu |

Sign up from the title screen, then choose **Play → Saved Solo**. Earn Star Charms from completed runs and use them in the **Workshop**. **Run History** opens past results.

## Verify

Set `TEST_DATABASE_URL` for the server and browser integration tests. The database tests use their own schemas. Export `TEST_DATABASE_URL` in the terminal for Playwright.

```sh
npm run build
npm --prefix server run check
npm test
npm run test:server
npx playwright install chromium
npm run test:e2e
```

- [Test results and verification history](./testing.md)
- [Game specification](./spec.md)
- [Multiplayer implementation plan](./docs/multiplayer-plan.md)
- [Project prompt log](./prompt_log.md)
- [Project reflection](./reflection.md)

## Deploy to Railway

Deploy this branch as one Railway service. The Dockerfile builds the client and runs Node, which serves HTTPS content through Railway’s ingress on the same origin as the API and WebSocket.

- Add Railway PostgreSQL in the same project and set `DATABASE_URL` to its private connection URL.
- Generate a public app domain. Railway supplies `RAILWAY_PUBLIC_DOMAIN` and `PORT`. Set `APP_ORIGIN` to the exact HTTPS origin if using a custom domain.
- Use one replica with Serverless disabled. Startup applies migrations. The container health check is `/healthz`, and `/api/health` reports whether the run worker is ready.
- Completed runs stay in PostgreSQL across a release. A stopped process marks still-active runs as interrupted when its replacement acquires the worker lock.
