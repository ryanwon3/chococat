import { setTimeout as wait } from 'node:timers/promises';
import { createOnlineMatch } from '../src/game/online-match';
import { neutralInput } from '../src/shared/online';
import { createRun } from '../src/game/run';
import { enterEncounter } from '../src/game/encounters';
import { openDraft } from '../src/game/upgrades';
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
      enterEncounter(run, 'moon');
      run.expansion!.encounter!.split = true;
      run.expansion!.nextMajor = 6;
      const target = run.expansion!.encounter!.parts[0];
      target.x = run.player.x + 35;
      target.y = run.player.y;
      target.hp = 1;
      run.expansion!.pactDue = true;
      openDraft(run);
    }
    return run;
  },
  onlineSimulation(mode, _seed, ranks) {
    const match = createOnlineMatch(mode, 56, ranks);
    if (mode === 'duo') {
      const [host, guest] = match.arenas;
      guest.player.x = host.player.x + 32;
      guest.player.hp = 0;
      match.step([{ ...neutralInput }, { ...neutralInput }]);
    }
    return match;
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
