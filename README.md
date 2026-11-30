# Chococat’s Adventure · Midnight Observatory

Phase 1 is a desktop-browser Solo Practice game. Play as Chococat, survive three escalating enemy waves, and defeat the Orrery Keeper. The Keeper enters after 2:00 of active play and starts Wave 4.

## Run locally

Install Node.js 24 and npm, then run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open the address printed by Vite, then choose **Play** and **Solo Practice**. Use a keyboard and a desktop viewport of at least 1024 × 720.

| Input | Action |
| --- | --- |
| WASD or arrow keys | Move |
| Space | Dash in the direction you are moving or last faced |
| 1, 2, 3 or click | Choose one upgrade during a draft |
| Escape | Pause or resume the run |

Comet Thread fires automatically. Collect violet stardust to unlock upgrade choices and mint hearts to heal. Combat time freezes on pause and in drafts. **Play Again** starts a fresh run from the summary.

Guest runs live in the current page session and clear on reload. Accounts, permanent upgrades, and multiplayer are planned in [spec.md](./spec.md).

## Verify

```sh
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

| Check | Result |
| --- | --- |
| TypeScript and Vite production build | Passed after a clean `npm ci` |
| Vitest simulation suite | 24 tests passed |
| Playwright Chromium suite | 7 tests passed, including layout at 1024 × 720 and 1440 × 900 |
| Complete defeat at 1024 × 720 | 0:46 active time. The summary appeared and reloading returned to the title. |
| Complete Keeper victory at 1024 × 720 | 2:09 active time, 152 regular enemies, one boss, 4,220 damage, and a level 8 build. Both mouse and keyboard selected draft cards. Replay reset health, level, XP, and the clock. |

The recorded runs use build 0.1.0, Node.js 24.22.3, npm 11.19.1, and Chromium 159.0.8154.6. Playwright drove both complete runs through the production UI with seed 56 and accelerated frame delivery. Timing and results are browser regression evidence. Human playtesting remains pending.
