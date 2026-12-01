import { expect, test } from 'vitest';
import { createRun } from '../../src/game/run';
import { combatStats } from '../../src/game/upgrades';

test('Workshop ranks apply only to the new run and are independent of draft upgrades', () => {
  const ranks = { vitality: 1, practice: 1, reach: 1 };
  const run = createRun(7, ranks);
  ranks.vitality = 3;
  expect(run.player).toMatchObject({ hp: 110, maxHp: 110 });
  expect(combatStats(run)).toMatchObject({ dashCooldown: 181, pickupRadius: 56 });
  run.expansion!.loadout.general = { paws: 1, magnet: 1 };
  expect(combatStats(run)).toMatchObject({ dashCooldown: 157, pickupRadius: 76 });
  const guest = createRun(7);
  expect(guest.player).toMatchObject({ hp: 100, maxHp: 100 });
  expect(combatStats(guest)).toMatchObject({ dashCooldown: 192, pickupRadius: 48 });
});
