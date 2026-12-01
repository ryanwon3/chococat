import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { createRun } from '../src/game/run';
import type { RunSummary } from '../src/game/types';
import { parseRunMessage, type SavedFrame } from '../src/shared/saved-solo';
import { ZERO_RANKS } from '../src/shared/workshop';
import { createApp } from './app';
import { migrate } from './db';
import { liveRuns } from './live';
import { createStore, soloReward } from './store';
import { testDatabase } from './test-db';

const victory: RunSummary = {
  outcome: 'victory', tick: 185 * 60, regularKills: 8, bossKills: 1, damageDealt: 900, level: 3,
  ranks: { comet: 2, orbit: 0, wick: 0, paws: 0, magnet: 0, heart: 0 },
};

test('auth normalizes usernames, salts passwords, expires sessions, and requires a trusted origin', async () => {
  const db = await testDatabase();
  let now = Date.now();
  const origin = 'https://game.example';
  const app = createApp({ pool: db.pool, origin, now: () => now });
  const password = '  Unique test password 🐈 ';
  const auth = (path: string, username: string, value = password, from = origin) => app.inject({
    method: 'POST', url: '/api/' + path, headers: { origin: from }, payload: { username, password: value },
  });
  try {
    await migrate(db.pool);
    const variants = await Promise.all([auth('signup', 'StarCat'), auth('signup', 'starcat')]);
    expect(variants.map(x => x.statusCode).sort()).toEqual([201, 409]);
    expect((await auth('signup', 'OtherCat', '🐈'.repeat(11))).statusCode).toBe(400);
    expect((await auth('signup', 'OtherCat', password, 'https://elsewhere.example')).statusCode).toBe(403);
    expect((await auth('signup', 'OtherCat')).statusCode).toBe(201);
    const hashes: Array<{ password_hash: string }> = (await db.pool.query('SELECT password_hash FROM accounts')).rows;
    expect(hashes[0].password_hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(hashes[0].password_hash).not.toBe(hashes[1].password_hash);
    const unknown = await auth('login', 'Nobody', 'A missing password');
    for (let i = 0; i < 5; i++) {
      const wrong = await auth('login', 'STARCAT', password.trim());
      expect(wrong.statusCode).toBe(401);
      expect(wrong.body).toBe(unknown.body);
    }
    expect((await auth('login', 'STARCAT')).statusCode).toBe(429);
    now += 15 * 60_000;
    const login = await auth('login', 'STARCAT');
    expect(login.statusCode).toBe(200);
    const session = login.cookies[0];
    expect(session).toMatchObject({ name: '__Host-observatory_session', secure: true, httpOnly: true, sameSite: 'Lax', path: '/' });
    expect(session.domain).toBeUndefined();
    const cookie = session.name + '=' + session.value;
    expect((await app.inject({ url: '/api/me', headers: { cookie } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/api/logout', headers: { cookie, origin } })).statusCode).toBe(204);
    expect((await app.inject({ url: '/api/me', headers: { cookie } })).statusCode).toBe(401);
    const session2 = (await auth('login', 'STARCAT')).cookies[0];
    now += 7 * 24 * 60 * 60_000;
    expect((await app.inject({ url: '/api/me', headers: { cookie: session2.name + '=' + session2.value } })).statusCode).toBe(401);
  } finally { await app.close(); await db.close(); }
});

test('database rollback, double finalization, simultaneous purchases, and frozen rank snapshots', async () => {
  const db = await testDatabase();
  try {
    const id = (await db.pool.query("INSERT INTO accounts(username,canonical_username,password_hash) VALUES ('Tester','tester','unused') RETURNING id")).rows[0].id;
    const other = (await db.pool.query("INSERT INTO accounts(username,canonical_username,password_hash) VALUES ('Other','other','unused') RETURNING id")).rows[0].id;
    const store = createStore(db.pool);
    const { runId } = await store.start(id);
    expect(await store.result(other, runId)).toBeNull();
    expect(soloReward(victory)).toBe(11);
    expect(soloReward({ ...victory, outcome: 'defeat' })).toBe(8);
    expect(soloReward({ ...victory, outcome: 'abandoned' })).toBe(0);
    await db.pool.query('ALTER TABLE reward_ledger ADD CONSTRAINT test_fail_write CHECK (amount < 10)');
    await expect(store.finish(runId, id, victory)).rejects.toBeDefined();
    expect(await store.result(id, runId)).toEqual({ status: 'active', runId });
    expect((await store.workshop(id)).balance).toBe(0);
    await db.pool.query('ALTER TABLE reward_ledger DROP CONSTRAINT test_fail_write');
    const [a, b] = await Promise.all([store.finish(runId, id, victory), store.finish(runId, id, victory)]);
    expect(a).toEqual(b);
    expect(a).toMatchObject({ award: 11, balanceAfter: 11 });
    expect((await db.pool.query('SELECT * FROM reward_ledger')).rowCount).toBe(1);
    expect((await store.history(id, null)).records).toEqual([a]);

    await db.pool.query('UPDATE accounts SET balance=5 WHERE id=$1', [id]);
    const start = await store.start(id);
    const left = { purchaseId: randomUUID(), upgradeId: 'vitality' as const, expectedRank: 0 };
    const right = { purchaseId: randomUUID(), upgradeId: 'reach' as const, expectedRank: 0 };
    const pair = await Promise.all([store.purchase(id, left), store.purchase(id, right)]);
    expect(pair.map(result => result.status).sort()).toEqual(['insufficient-charms', 'purchased']);
    expect(await store.purchase(id, left)).toEqual(pair[0]);
    expect((await store.workshop(id)).balance).toBe(0);
    expect(await store.start(id)).toEqual(start);
    expect(start.ranks).toEqual(ZERO_RANKS);
    await store.finish(start.runId, id, { ...victory, outcome: 'abandoned' });
    const next = await store.start(id);
    const earned = pair[0].status === 'purchased' ? 'vitality' : 'reach';
    expect(next.ranks[earned]).toBe(1);
  } finally { await db.close(); }
});

test('reconnect restores the same draft, rejects invalid commands, and respects expiry', async () => {
  let now = 0;
  const saved: string[] = [];
  const state = createRun(56);
  const service = liveRuns({
    start: async () => ({ runId: 'run', seed: 56, ranks: { ...ZERO_RANKS } }),
    finish: async (_id, _name, summary) => {
      saved.push(summary.outcome);
      return { status: 'ready', runId: 'run', award: 0, balanceAfter: 0, finishedAt: new Date(0).toISOString(), summary };
    },
    simulation: () => state, clock: () => now, wall: () => now,
  });
  const frames: SavedFrame[] = [];
  const owner = { accountId: 'owner', sessionId: 'session', username: 'Cat', expiresAt: 9e5 };
  const wire = { send: (frame: SavedFrame) => frames.push(structuredClone(frame)), close() {} };
  await service.start(owner.accountId);
  expect(service.attach({ ...owner, accountId: 'outsider' }, 'run', wire)).toBe(false);
  expect(service.attach(owner, 'run', wire)).toBe(true);
  state.status = 'draft';
  state.draft = { id: 8, options: ['paws', 'heart', 'magnet'] };
  service.detach('run', wire);
  now = 14_000;
  const fresh = { ...wire };
  expect(service.attach(owner, 'run', fresh)).toBe(true);
  expect(frames.at(-1)?.frame).toMatchObject({ tick: 0, draft: { id: 8 } });
  expect(parseRunMessage('{"kind":"input","seq":2,"moveX":2,"moveY":0,"dashPressed":false}')).toBeNull();
  service.command('run', wire, { kind: 'pick', seq: 1, draftId: 8, upgradeId: 'heart' });
  expect((state.expansion!.loadout.general.heart ?? 0)).toBe(0);
  service.command('run', fresh, { kind: 'pick', seq: 1, draftId: 8, upgradeId: 'heart' });
  expect((state.expansion!.loadout.general.heart ?? 0)).toBe(1);
  service.detach('run', fresh);
  now += 15_000;
  service.tick();
  expect(saved).toEqual(['abandoned']);
});
