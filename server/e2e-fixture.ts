import { setTimeout as wait } from 'node:timers/promises';
import { createRun } from '../src/game/run';
import { enterKeeper } from '../src/game/keeper';
import { createApp } from './app';
import { createStore } from './store';
import { testDatabase } from './test-db';

const db = await testDatabase();
const store = createStore(db.pool);
const app = createApp({ pool: db.pool, origin: 'http://127.0.0.1:5173',
  simulation(_seed, ranks) {
    const run = createRun(56, ranks);
    if (!ranks?.vitality) {
      run.tick = 185 * 60 - 1;
      enterKeeper(run);
      run.keeper!.x += 80;
      run.keeper!.hp = 1;
      run.status = 'draft';
      run.draft = { id: 1, options: ['comet', 'orbit', 'heart'] };
    }
    return run;
  },
  async finish(id, accountId, summary) {
    await wait(350);
    return store.finish(id, accountId, summary);
  },
});
await app.listen({ host: '127.0.0.1', port: 3000 });
async function stop() { await app.close(); await db.close(); }
process.once('SIGTERM', () => { void stop(); });
process.once('SIGINT', () => { void stop(); });
