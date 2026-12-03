import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { createOnlineMatch } from '../src/game/online-match';
import { neutralInput, type RoomSnapshot } from '../src/shared/online';
import { ZERO_RANKS } from '../src/shared/workshop';
import type { Identity } from './auth';
import { migrate } from './db';
import { onlineRooms, type OnlineWire } from './online-rooms';
import { createStore } from './store';
import { testDatabase } from './test-db';

function client() {
  let last: RoomSnapshot | undefined;
  const wire: OnlineWire = { send(message) { last = message; }, close() {} };
  return { wire, view: () => last };
}
const person = (username: string): Identity => ({ accountId: randomUUID(), sessionId: randomUUID(), username, expiresAt: Infinity });

test('room capacity, ready countdown, locked draft, reconnect and forfeit', async () => {
  let now = 10_000;
  const rooms = onlineRooms({
    now: () => now, clock: () => now,
    async startOnline(_mode, _id, seed) { return [0, 1].map(() => ({ runId: randomUUID(), seed, ranks: ZERO_RANKS })) as
      [{ runId: string; seed: number; ranks: typeof ZERO_RANKS }, { runId: string; seed: number; ranks: typeof ZERO_RANKS }]; },
    simulation(mode, seed, ranks) {
      const match = createOnlineMatch(mode, seed, ranks);
      for (const run of match.arenas) run.player.hp = run.player.maxHp = 1000;
      for (let i = 0; i < 1799; i++) match.step([{ ...neutralInput }, { ...neutralInput }]);
      return match;
    },
    async finishOnline(_accounts, ids, reports) {
      const ready = (index: 0 | 1) => ({ status: 'ready' as const, runId: ids[index], award: 0, balanceAfter: 0,
        summary: reports[index], finishedAt: new Date(now).toISOString() });
      return [ready(0), ready(1)];
    },
  });
  const host = person('Host');
  const guest = person('Guest');
  const left = client();
  const right = client();
  const created = rooms.create(host, 'duel');
  if (!created.code) throw new Error(created.error);
  const code = created.code;
  expect(rooms.attach(host, code, left.wire)).toBe(0);
  expect(rooms.join(guest, code)).toEqual({ code });
  expect(rooms.attach(guest, code, right.wire)).toBe(1);
  expect(rooms.join(person('Third'), code)).toEqual({ error: 'That room is full.' });
  rooms.command(code, 0, left.wire, { kind: 'ready', value: true, seq: 1 });
  rooms.command(code, 1, right.wire, { kind: 'ready', value: true, seq: 1 });
  rooms.command(code, 0, left.wire, { kind: 'start', seq: 2 });
  expect(left.view()?.phase).toBe('countdown');
  rooms.command(code, 1, right.wire, { kind: 'ready', value: false, seq: 2 });
  expect(left.view()?.phase).toBe('lobby');
  rooms.command(code, 1, right.wire, { kind: 'ready', value: true, seq: 3 });
  rooms.command(code, 0, left.wire, { kind: 'start', seq: 3 });
  now += 3000;
  rooms.tick();
  await Promise.resolve();
  await Promise.resolve();
  now += 60;
  rooms.tick();
  if (left.view()?.phase !== 'draft') throw new Error('Expected the first duel draft, received ' + left.view()?.phase + ' at tick ' + left.view()?.arenas?.[0].tick);
  const draft = left.view()!.draft!.offer!;
  expect(right.view()?.draft?.offer?.options).toEqual(draft.options);
  rooms.command(code, 0, left.wire, { kind: 'pick', draftId: draft.id, upgradeId: draft.options[1], seq: 4 });
  rooms.command(code, 0, left.wire, { kind: 'pick', draftId: draft.id, upgradeId: draft.options[0], seq: 5 });
  expect(left.view()?.draft?.selected).toBe(draft.options[1]);
  rooms.detach(code, 0, left.wire);
  const reconnected = client();
  expect(rooms.attach(host, code, reconnected.wire)).toBe(0);
  expect(reconnected.view()?.draft?.selected).toBe(draft.options[1]);
  rooms.command(code, 1, right.wire, { kind: 'leave', seq: 9 });
  now += 60;
  rooms.tick();
  await Promise.resolve();
  const result = reconnected.view()?.result;
  expect(result).toMatchObject({ status: 'ready', award: 0, summary: { online: { result: 'win', reason: 'forfeit' } } });
});

test('both online payouts are committed once and the same results open in each account history', async () => {
  const db = await testDatabase();
  try {
    await migrate(db.pool);
    const store = createStore(db.pool);
    const accounts: [string, string] = [randomUUID(), randomUUID()];
    for (let index = 0; index < 2; index++) await db.pool.query(
      'INSERT INTO accounts(id,username,canonical_username,password_hash) VALUES ($1,$2,$2,$3)',
      [accounts[index], 'player' + index, 'unused'],
    );
    const match = createOnlineMatch('duo', 123, [ZERO_RANKS, ZERO_RANKS]);
    for (const arena of match.arenas) arena.player.hp = 0;
    match.step([{ ...neutralInput }, { ...neutralInput }]);
    const summaries = match.reports(['player0', 'player1']);
    summaries.forEach(summary => { summary.tick = 1800; summary.online!.team.bossKills = 1; });
    const [one, two] = await store.startOnline('duo', randomUUID(), 123, accounts);
    const ids: [string, string] = [one.runId, two.runId];
    const results = await Promise.all([
      store.finishOnline(accounts, ids, summaries, [true, true]),
      store.finishOnline(accounts, ids, summaries, [true, true]),
    ]);
    expect(results[0]).toEqual(results[1]);
    expect(results[0].map(result => result.award)).toEqual([3, 3]);
    expect((await store.history(accounts[1], null)).records[0]).toEqual(results[0][1]);
    expect(await store.result(accounts[0], two.runId)).toBeNull();
    expect((await db.pool.query('SELECT * FROM reward_ledger')).rowCount).toBe(2);
  } finally { await db.close(); }
});
