import { expect, test } from 'vitest';
import { emitProjectile } from '../../src/game/combat';
import { spawnEnemy } from '../../src/game/enemies';
import { createOnlineMatch } from '../../src/game/online-match';
import { neutralInput, parseOnlineMessage } from '../../src/shared/online';
import { ZERO_RANKS } from '../../src/shared/workshop';

const idle = [{ ...neutralInput }, { ...neutralInput }] as const;
const fresh = (mode: 'duel' | 'duo') => createOnlineMatch(mode, 41,
  [{ ...ZERO_RANKS, vitality: 2 }, { ...ZERO_RANKS }]);

test('duel ignores Workshop ranks and mirrors its inputs, walls and seeded opponents', () => {
  const duel = fresh('duel');
  expect(duel.arenas.map(run => run.player.hp)).toEqual([100, 100]);
  for (let step = 0; step < 180; step++) duel.step([{ ...idle[0], moveX: 1 }, { ...idle[1], moveX: -1 }]);
  for (const run of duel.arenas) expect(run.player.x).toBe(468);
  expect(duel.arenas[0].enemies).toEqual(duel.arenas[1].enemies);
  expect(duel.arenas[0].enemies.length).toBe(2);
});

test('the two duel arenas get one identical offer and combat waits until both choose', () => {
  const duel = fresh('duel');
  while (duel.tick < 1800 && !duel.ending) duel.step([...idle]);
  const [left, right] = duel.arenas;
  expect(left.draft?.options).toHaveLength(3);
  expect(right.draft?.options).toEqual(left.draft?.options);
  expect(new Set(left.draft?.options).size).toBe(3);
  expect(left.pickups).toHaveLength(0);
  const [first, second] = left.draft!.options;
  duel.choice(0, first);
  const start = duel.tick;
  duel.step([...idle]);
  expect(duel.tick).toBe(start);
  duel.choice(1, second);
  expect(left.expansion!.loadout).not.toEqual(right.expansion!.loadout);
  duel.step([...idle]);
  expect(duel.tick).toBe(start + 1);
});

test('the duel judges both sides after the same tick and records a draw', () => {
  const duel = fresh('duel');
  for (const arena of duel.arenas) {
    arena.player.hp = 1;
    emitProjectile(arena, false, arena.player.x, arena.player.y, 0, 0, 7, 2);
  }
  duel.step([...idle]);
  expect(duel.ending?.result).toEqual(['draw', 'draw']);
  expect(duel.reports(['Host', 'Guest'])[0].online?.players.map(player => player.survived)).toEqual([1, 1]);
});

test('Duo uses personal Workshop ranks and awards a collected pickup to the team once', () => {
  const duo = fresh('duo');
  const [host, guest] = duo.arenas;
  expect([host.player.hp, guest.player.hp]).toEqual([120, 100]);
  host.pickups.push({ x: guest.player.x, y: guest.player.y, kind: 'xp', value: 6, expiresAt: Infinity });
  duo.step([...idle]);
  expect(duo.arenas.map(run => run.level)).toEqual([2, 2]);
  expect(host.pickups).toHaveLength(0);
  expect(host.draft).toBeTruthy();
  expect(guest.draft).toBeTruthy();
});

test('Duo enemies target Keroppi when closer and damage can down either player', () => {
  const duo = fresh('duo');
  const [host, guest] = duo.arenas;
  spawnEnemy(host, 'mite', { x: guest.player.x + 35, y: guest.player.y + 20 });
  const enemy = host.enemies[0];
  guest.player.y -= 42;
  const start = enemy.x;
  guest.player.hp = 1;
  emitProjectile(host, false, guest.player.x, guest.player.y, 0, 0, 5, 2);
  duo.step([...idle]);
  expect(enemy.x).toBeLessThan(start);
  expect(duo.fighters[1].state).toBe('down');
  expect(host.player.hp).toBe(120);
});

test('Duo revives with an uninterrupted hold and recovery immunity', () => {
  const duo = fresh('duo');
  const [host, guest] = duo.arenas;
  guest.player.x = host.player.x + 32;
  guest.player.hp = 0;
  duo.step([...idle]);
  const revive = { ...neutralInput, revive: true };
  for (let step = 0; step < 50; step++) duo.step([revive, idle[1]]);
  expect(duo.fighters[1].reviveTicks).toBe(50);
  duo.step([...idle]);
  expect(duo.fighters[1].reviveTicks).toBe(0);
  for (let step = 0; step < 120; step++) duo.step([revive, idle[1]]);
  expect(guest.player.hp).toBe(30);
  expect(guest.player.immuneUntil).toBe(duo.tick + 60);
  expect(duo.fighters[0].revives).toBe(1);
});

test('the protocol accepts only input, room controls and authorized choice identifiers', () => {
  expect(parseOnlineMessage(JSON.stringify({ ...neutralInput, seq: 1, kind: 'input' }))).toBeTruthy();
  expect(parseOnlineMessage(JSON.stringify({ ...neutralInput, seq: 2, kind: 'input', damage: 400 }))).toBeNull();
  expect(parseOnlineMessage(JSON.stringify({ seq: 2, kind: 'pick', draftId: 1, upgradeId: 'not-an-upgrade' }))).toBeNull();
});
