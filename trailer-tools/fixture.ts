import { createApp } from '../server/app';
import { testDatabase } from '../server/test-db';
import { createRun } from '../src/game/run';
import { enterEncounter } from '../src/game/encounters';
import { spawnEnemy } from '../src/game/enemies';
import { emitProjectile } from '../src/game/combat';
import { createOnlineMatch } from '../src/game/online-match';
import type { RunState } from '../src/game/types';
import { openDraft } from '../src/game/upgrades';
import { neutralInput } from '../src/shared/online';

const db = await testDatabase();
let solo: RunState | undefined;
let match: ReturnType<typeof createOnlineMatch> | undefined;

function surroundingEnemies(run: RunState, x: number, y: number) {
  spawnEnemy(run, 'mite', { x: x - 155, y: y - 58 });
  spawnEnemy(run, 'moth', { x: x + 112, y: y - 128 });
  spawnEnemy(run, 'beetle', { x: x + 154, y: y + 80 });
  spawnEnemy(run, 'owl', { x: x - 108, y: y + 141 });
  spawnEnemy(run, 'bud', { x: x + 36, y: y - 150 });
}

const app = createApp({
  pool: db.pool, origin: 'http://127.0.0.1:5173',
  simulation(seed, ranks) {
    const run = createRun(seed, ranks);
    run.tick = 4340;
    run.player.hp = 79;
    run.player.immuneUntil = run.tick + 30;
    run.expansion!.loadout.weapons = [{ id: 'comet', rank: 3, branch: 'b' }, { id: 'snare', rank: 3, branch: 'a' }];
    surroundingEnemies(run, run.player.x, run.player.y);
    run.level = 5;
    run.status = 'draft';
    run.draft = { id: 3, options: ['moth', 'heart', 'wick', 'bell'], kind: 'level' };
    run.nextDraftId = 4;
    solo = run;
    return run;
  },
  onlineSimulation(mode, _seed, ranks) {
    const current = createOnlineMatch(mode, 56, ranks);
    match = current;
    if (mode === 'duel') {
      for (const run of current.arenas) run.player.immuneUntil = 1260;
      for (let tick = 0; tick < 1070; tick++) current.step([{ ...neutralInput }, { ...neutralInput }]);
      for (const run of current.arenas) {
        run.enemies.length = 0;
        surroundingEnemies(run, run.player.x, run.player.y);
        run.player.hp = run.player.maxHp;
      }
    } else {
      const [cat, frog] = current.arenas;
      cat.expansion!.loadout.weapons = [{ id: 'comet', rank: 3, branch: 'a' }, { id: 'frost', rank: 3, branch: 'b' }];
      frog.expansion!.loadout.weapons = [{ id: 'comet', rank: 3, branch: 'b' }, { id: 'ward', rank: 3, branch: 'b' }];
      frog.player.x = cat.player.x + 58;
      frog.player.hp = 0;
      cat.player.immuneUntil = 130;
      current.step([{ ...neutralInput }, { ...neutralInput }]);
    }
    return current;
  },
});

app.post<{ Body: { cue: string } }>('/_trailer/cue', async (request, reply) => {
  const cue = request.body.cue;
  if (cue === 'pact' && solo) {
    solo.expansion!.pactDue = true;
    openDraft(solo);
    if (solo.draft?.kind !== 'pact') return reply.code(409).send({ status: solo.status, draft: solo.draft?.kind });
  } else if (cue === 'solo-end' && solo) {
    solo.player.hp = 0;
  } else if (cue === 'duel-end' && match?.mode === 'duel') {
    const guest = match.arenas[1];
    guest.player.immuneUntil = 0;
    guest.player.dashUntil = 0;
    emitProjectile(guest, false, guest.player.x, guest.player.y, 0, 0, 7, 150);
  } else if (cue === 'duo-boss' && match?.mode === 'duo') {
    const [cat, frog] = match.arenas;
    const center = { x: 480, y: 340 };
    Object.assign(cat.player, { x: 340, y: 410, hp: 71, immuneUntil: match.tick + 120 });
    Object.assign(frog.player, { x: 620, y: 410, hp: 61, immuneUntil: match.tick + 120 });
    cat.expansion!.nextMajor = 6;
    enterEncounter(cat, 'moon');
    const moon = cat.expansion!.encounter!.parts[0];
    moon.x = center.x;
    moon.y = center.y - 70;
    moon.hp = Math.floor(moon.maxHp * .82);
    surroundingEnemies(cat, center.x, center.y);
    for (const enemy of cat.enemies) enemy.xp = 0;
    cat.level = frog.level = 3;
    cat.xp = frog.xp = 0;
    cat.pickups.push({ ...center, kind: 'xp', value: 1, expiresAt: Infinity });
  } else if (cue === 'duo-draft' && match?.mode === 'duo') {
    for (const run of match.arenas) {
      run.level++;
      run.queuedDrafts++;
      openDraft(run);
    }
  } else if (cue === 'duo-end' && match?.mode === 'duo') {
    for (const run of match.arenas) run.player.hp = 0;
  } else {
    return reply.code(409).send({ error: 'No match for this cue' });
  }
  return { ok: true };
});
await app.listen({ host: '127.0.0.1', port: 3000 });
