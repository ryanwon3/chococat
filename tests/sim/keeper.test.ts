import { expect, test } from 'vitest';
import { abandonRun, createPrototypeRun as createRun, getSummary, stepRun } from '../../src/game/run';
import { enterKeeper, updateKeeper } from '../../src/game/keeper';
import { emitProjectile } from '../../src/game/combat';
import { idle, mite } from './fixture';

test('keeper_replaces_regular_batch_at_7200', () => {
  const run = createRun(2);
  run.tick = 7198;
  run.player.x = 650;
  mite(run, 200, 300);
  emitProjectile(run, false, 100, 100, 1, 0, 5, 9);
  stepRun(run, idle);
  expect(run.keeper).toBeNull();
  stepRun(run, idle);
  expect(run.keeper?.hp).toBe(432);
  expect(run.enemies).toHaveLength(0);
  expect(run.projectiles.filter(shot => !shot.friendly)).toHaveLength(0);
  expect(run.stats.regularKills).toBe(0);
  expect(run.pickups).toHaveLength(0);
  run.tick = 7379;
  stepRun(run, idle);
  expect(run.enemies).toHaveLength(5);
});

test('ring_has_three_missing_slots_and_reverses', () => {
  const run = createRun(2);
  enterKeeper(run);
  const keeper = run.keeper!;
  run.tick = 59;
  updateKeeper(run);
  expect(keeper.cue).toBeNull();
  run.tick = 60;
  updateKeeper(run);
  expect(keeper.cue).toBe('gap');
  for (run.tick = 61; run.tick < 96; run.tick++) {
    updateKeeper(run);
    expect(keeper.cue).toBe('gap');
  }
  updateKeeper(run);
  expect(keeper.cue).toBeNull();
  expect(run.projectiles).toHaveLength(15);
  expect(run.projectiles.every(shot => shot.damage === 14)).toBe(true);
  const slots = run.projectiles.map(shot => {
    const angle = Math.atan2(shot.vy, shot.vx);
    return (Math.round(angle * 18 / (2 * Math.PI)) + 18) % 18;
  });
  expect(slots).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
  expect(keeper.gap).toBe(1);
  run.tick = 192;
  keeper.hp = keeper.maxHp / 2;
  updateKeeper(run);
  expect(keeper.cue).toBe('reverse');
  expect(run.projectiles).toHaveLength(15);
  run.tick = 239;
  updateKeeper(run);
  expect(keeper.direction).toBe(1);
  run.tick = 240;
  updateKeeper(run);
  expect(keeper.direction).toBe(-1);
  expect(keeper.nextVolley).toBe(336);
  run.tick = 336;
  updateKeeper(run);
  expect(keeper.gap).toBe(0);
  expect(run.projectiles).toHaveLength(30);
});

test('simultaneous_lethal_hits_end_in_defeat', () => {
  for (const dies of [false, true]) {
    const run = createRun(2);
    enterKeeper(run);
    run.player.x = 660;
    run.keeper!.hp = 12;
    emitProjectile(run, true, 480, 320, 1, 0, 3, 12);
    if (dies) {
      run.player.hp = 14;
      emitProjectile(run, false, 660, 320, 0, 0, 5, 14);
    }
    stepRun(run, idle);
    expect(getSummary(run)).toMatchObject({ outcome: dies ? 'defeat' : 'victory', bossKills: 1 });
  }
});

test('completed summaries are snapshots', () => {
  const run = createRun(2);
  abandonRun(run);
  run.stats.damageDealt = 7;
  run.ranks.comet = 5;
  stepRun(run, idle);
  abandonRun(run);
  expect(getSummary(run)).toMatchObject({
    outcome: 'abandoned', tick: 0, damageDealt: 0, ranks: { comet: 0 },
  });
});
