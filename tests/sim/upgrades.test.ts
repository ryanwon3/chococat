import { expect, test } from 'vitest';
import { createPrototypeRun as createRun } from '../../src/game/run';
import { chooseUpgrade, combatStats, openDraft, UPGRADE_IDS, updatePickups } from '../../src/game/upgrades';
import { ticks } from './fixture';

function offer(run: ReturnType<typeof createRun>, xp: number) {
  run.pickups.push({ kind: 'xp', x: 480, y: 320, value: xp, expiresAt: Infinity });
  updatePickups(run);
  openDraft(run);
}

test('collects_thirty_xp_then_offers_three_drafts', () => {
  const run = createRun(1);
  offer(run, 30);
  expect([run.level, run.xp, run.pickups.length]).toEqual([4, 0, 0]);
  ticks(run, 600);
  expect(run.tick).toBe(0);
  for (let id = 1; id <= 3; id++) {
    expect(run.draft?.id).toBe(id);
    expect(chooseUpgrade(run, id, run.draft!.options[0])).toBe(true);
  }
  expect(run.status).toBe('playing');
  expect(run.draft).toBeNull();
});

test('offer_contains_three_distinct_replayable_cards', () => {
  const first = createRun(17);
  const second = createRun(17);
  offer(first, 30);
  offer(second, 30);
  for (let id = 1; id <= 3; id++) {
    const options = first.draft!.options;
    expect(new Set(options).size).toBe(3);
    expect(options.every(card => UPGRADE_IDS.some(id => id === card))).toBe(true);
    expect(second.draft?.options).toEqual(options);
    chooseUpgrade(first, id, options[0]);
    chooseUpgrade(second, id, options[2]);
  }
});

test('stale_or_double_choice_cannot_apply_twice', () => {
  const run = createRun(1);
  offer(run, 16);
  const { id, options } = run.draft!;
  const unavailable = UPGRADE_IDS.find(card => !options.includes(card))!;
  expect(chooseUpgrade(run, id, unavailable)).toBe(false);
  expect(chooseUpgrade(run, id, options[0])).toBe(true);
  expect(chooseUpgrade(run, id, options[0])).toBe(false);
  expect(run.ranks[options[0] as keyof typeof run.ranks]).toBe(1);
  expect(run.draft?.id).toBe(id + 1);
});

test('upgrade_ranks_change_combat_stats', () => {
  const run = createRun(1);
  expect(combatStats(run).cometDamage).toBe(12);
  Object.assign(run.ranks, { comet: 1, orbit: 3, wick: 1, paws: 1, magnet: 1 });
  expect(combatStats(run)).toMatchObject({
    cometDamage: 16, orbitCount: 2, cometInterval: Math.ceil(33 / 1.12),
    dashCooldown: Math.ceil(192 / (1 + 0.16 / 1.07)), pickupRadius: 72,
  });
  offer(run, 6);
  run.player.hp = 95;
  run.draft!.options = ['heart', 'orbit', 'comet'];
  expect(chooseUpgrade(run, run.draft!.id, 'heart')).toBe(true);
  expect([run.player.hp, run.player.maxHp]).toEqual([105, 110]);
});

test('hearts_only_heal_a_living_injured_player', () => {
  const run = createRun(1);
  const heart = { kind: 'heart', x: 480, y: 320, value: 20, expiresAt: 1200 } as const;
  run.pickups.push(heart);
  updatePickups(run);
  expect(run.pickups).toHaveLength(1);
  run.player.hp = 0;
  updatePickups(run);
  expect(run.player.hp).toBe(0);
  expect(run.pickups).toHaveLength(1);
  run.player.hp = 95;
  updatePickups(run);
  expect(run.player.hp).toBe(100);
  expect(run.pickups).toHaveLength(0);
  run.pickups.push(heart);
  run.tick = 1200;
  updatePickups(run);
  expect(run.pickups).toHaveLength(0);
});
