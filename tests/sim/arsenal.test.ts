import { pilotRun } from './pilot';
import { expect, test } from 'vitest';
import { WEAPONS, WEAPON_IDS, attackInterval, projectileBonus } from '../../src/game/arsenal';
import { emitProjectile, updateProjectiles } from '../../src/game/combat';
import { ENCOUNTERS, enterEncounter } from '../../src/game/encounters';
import { spawnEnemy } from '../../src/game/enemies';
import { damageTarget, updateExpandedWeapons, weaponHit } from '../../src/game/expanded-weapons';
import { createRun, getSummary, stepRun } from '../../src/game/run';
import { chooseUpgrade, openDraft } from '../../src/game/upgrades';
import { parseRunMessage, toRunFrame } from '../../src/shared/saved-solo';

const neutral = { moveX: 0, moveY: 0, dashPressed: false };
const loadout = (run: ReturnType<typeof createRun>) => run.expansion!.loadout;

function level(run: ReturnType<typeof createRun>) {
  run.queuedDrafts++;
  openDraft(run);
  return run.draft!;
}

test('opening drafts offer new equipment, progress deterministically and exclude a full slot', () => {
  const a = createRun(31);
  const b = createRun(31);
  const first = level(a);
  expect(first.options).toEqual(level(b).options);
  expect(new Set(first.options).size).toBe(3);
  expect(first.options.slice(0, 2).every(id => id !== 'comet' && id in WEAPONS)).toBe(true);
  expect(chooseUpgrade(a, first.id, first.options[0])).toBe(true);
  expect(chooseUpgrade(a, first.id, first.options[1])).toBe(false);
  expect(loadout(a).weapons).toHaveLength(2);
  for (const run of [a, b]) {
    run.status = 'playing';
    run.draft = null;
    loadout(run).weapons = [{ id: 'comet', rank: 2 }, { id: 'frost', rank: 5 }, { id: 'starfall', rank: 5 }];
  }
  const fork = level(a);
  expect(fork.options.slice(0, 2)).toEqual(['comet:a', 'comet:b']);
  expect(chooseUpgrade(a, fork.id, 'comet:a')).toBe(true);
  expect(loadout(a).weapons[0]).toEqual({ id: 'comet', rank: 3, branch: 'a' });
  expect(level(a).options.some(id => id in WEAPONS && id !== 'comet')).toBe(false);
});

test('whole loadout caps and Pact tradeoffs apply to both the simulation and projected cadence', () => {
  const run = createRun(11);
  const build = loadout(run);
  build.general = { wick: 4, split: 2, heart: 3 };
  build.pacts = ['compass', 'orrery'];
  expect(attackInterval(build, 'comet')).toBe(17);
  expect(attackInterval(build, 'orbit')).toBe(27);
  expect(projectileBonus(build)).toBe(3);
  for (let i = 0; i < 10; i++) {
    const draft = level(run);
    expect(draft.options).not.toContain('heart');
    expect(draft.options).not.toContain('wick');
    expect(draft.options).not.toContain('split');
    chooseUpgrade(run, draft.id, draft.options[0]);
  }
});

test('direct-fire weapons can damage an enemy through their normal attack loop', () => {
  for (const id of WEAPON_IDS.filter(id => id !== 'ward' && id !== 'bell')) {
    const run = createRun(82);
    loadout(run).weapons = [{ id, rank: 5, branch: 'a' }];
    run.player.facing = { x: 1, y: 0 };
    spawnEnemy(run, 'mite', { x: run.player.x + (id === 'mine' ? 16 : 45), y: run.player.y });
    const enemy = run.enemies[0];
    enemy.hp = enemy.maxHp = 200;
    for (let i = 0; i < 150; i++) {
      run.tick++;
      updateExpandedWeapons(run);
      updateProjectiles(run, true);
    }
    expect(run.expansion!.damageByWeapon[id]?.damage, id).toBeGreaterThan(0);
  }
});

test('Chill and an impact Pact reward a mixed loadout, and only primary attacks consume marks', () => {
  const run = createRun(5);
  loadout(run).pacts.push('winter');
  spawnEnemy(run, 'mite', run.player);
  const enemy = run.enemies[0];
  enemy.hp = 100;
  enemy.chilledUntil = 40;
  weaponHit(run, enemy, 'starfall', 20, 'impact', run.player);
  expect(enemy.hp).toBe(73);
  enemy.mark = { source: 'comet', impactOnly: false, until: 30 };
  weaponHit(run, enemy, 'moth', 12, 'direct', run.player, true);
  expect(enemy.mark?.source).toBe('comet');
  weaponHit(run, enemy, 'moth', 12, 'direct', run.player);
  expect(enemy.mark).toBeUndefined();
  expect(enemy.hp).toBe(46);
});

test('spread projectile bonuses only hit a target once per cast and a bank enlarges the shard', () => {
  const run = createRun(1);
  spawnEnemy(run, 'mite', { x: 100, y: 100 });
  const enemy = run.enemies[0];
  enemy.hp = 100;
  for (let i = 0; i < 3; i++) {
    const shot = emitProjectile(run, true, 100, 100, 0, 0, 4, 10)!;
    Object.assign(shot, { source: 'prism', bonus: true, cast: 8, secondary: true });
  }
  updateProjectiles(run, true);
  expect(enemy.hp).toBe(90);
  const bank = emitProjectile(run, true, 959, 160, 520, 0, 4, 10)!;
  Object.assign(bank, { source: 'prism', bounces: 1, bankGrows: true });
  updateProjectiles(run, true);
  expect(bank.vx).toBeLessThan(0);
  expect(bank.radius).toBeGreaterThan(4);
});

test('Brass Crab pays out a Pact once and freezes combat while the player decides', () => {
  const run = createRun(7);
  run.tick = ENCOUNTERS[0].at - 1;
  stepRun(run, neutral);
  expect(run.expansion!.encounter?.kind).toBe('crab');
  damageTarget(run, run.expansion!.encounter!.parts[0], 1000, 'comet');
  stepRun(run, neutral);
  const draft = run.draft!;
  const tick = run.tick;
  expect(draft.kind).toBe('pact');
  expect(draft.options).toHaveLength(4);
  expect(run.expansion!.minibossKills).toBe(1);
  for (let i = 0; i < 12; i++) stepRun(run, neutral);
  expect(run.tick).toBe(tick);
  expect(chooseUpgrade(run, draft.id, 'supplies')).toBe(true);
  expect(chooseUpgrade(run, draft.id, 'supplies')).toBe(false);
  expect(toRunFrame(run).expansion?.minibossKills).toBe(1);
  expect(parseRunMessage(JSON.stringify({ kind: 'pick', seq: 1, draftId: draft.id, upgradeId: 'pact:bogus' }))).toBeNull();
  expect(parseRunMessage(JSON.stringify({ kind: 'pick', seq: 1, draftId: draft.id, upgradeId: 'prism:b' }))).toBeTruthy();
});

test('replacing Afterimage restores max HP without healing and cannot create a third Pact', () => {
  const run = createRun(3);
  loadout(run).pacts = ['afterimage', 'close'];
  run.player.maxHp = 85;
  run.player.hp = 62;
  run.status = 'draft';
  run.draft = { id: 1, kind: 'pact', options: ['pact:orrery', 'supplies'] };
  run.nextDraftId = 2;
  expect(chooseUpgrade(run, 1, 'pact:orrery')).toBe(true);
  expect(run.draft?.kind).toBe('replace');
  expect(chooseUpgrade(run, 2, 'replace:afterimage')).toBe(true);
  expect(loadout(run).pacts).toEqual(['orrery', 'close']);
  expect(run.player.maxHp).toBe(100);
  expect(run.player.hp).toBe(62);
});

test('queued encounters wait for the active fight, and the final split counts exactly one boss', () => {
  const run = createRun(4);
  run.tick = ENCOUNTERS[1].at - 1;
  run.expansion!.nextMajor = 1;
  enterEncounter(run, 'crab');
  stepRun(run, neutral);
  expect(run.expansion!.encounter?.kind).toBe('crab');
  run.expansion!.nextMajor = ENCOUNTERS.length;
  enterEncounter(run, 'moon');
  const body = run.expansion!.encounter!.parts[0];
  body.hp = 3;
  stepRun(run, neutral);
  expect(run.expansion!.encounter?.parts).toHaveLength(2);
  expect(run.stats.bossKills).toBe(0);
  damageTarget(run, run.expansion!.encounter!.parts[0], 100, 'comet');
  stepRun(run, neutral);
  expect(getSummary(run)).toBeNull();
  damageTarget(run, run.expansion!.encounter!.parts[0], 100, 'comet');
  stepRun(run, neutral);
  expect(getSummary(run)).toMatchObject({ outcome: 'victory', bossKills: 1, build: { farthestEncounter: 'Ink Moon' } });
});

test('Ink Bud splits without duplicated XP or regular kill credit', () => {
  const run = createRun(9);
  spawnEnemy(run, 'bud', { x: 400, y: 300 });
  run.enemies[0].hp = 0;
  stepRun(run, neutral);
  expect(run.enemies.map(enemy => enemy.kind)).toEqual(['droplet', 'droplet']);
  expect(run.stats.regularKills).toBe(1);
  for (const enemy of run.enemies) enemy.hp = 0;
  stepRun(run, neutral);
  expect(run.stats.regularKills).toBe(1);
  expect(run.pickups.filter(item => item.kind === 'xp')).toHaveLength(1);
});


test('three different weapon strategies clear the same seed without altering combat state', () => {
  for (const [style, required] of [['frost', 'frost'], ['mine', 'mine'], ['moth', 'moth']] as const) {
    const { run, picks, firstPick } = pilotRun(82, style);
    expect(run.summary?.outcome, style).toBe('victory');
    expect(run.summary?.bossKills, style).toBe(3);
    expect(run.summary?.build?.minibossKills, style).toBe(3);
    expect(run.summary?.build?.damageByWeapon[required]?.damage, style).toBeGreaterThan(0);
    expect(firstPick, style).toBeLessThanOrEqual(25 * 60);
    expect(picks, style).toBeGreaterThanOrEqual(15);
    expect(picks, style).toBeLessThanOrEqual(18);
  }
}, 15000);
