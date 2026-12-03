import { ZERO_RANKS, type WorkshopRanks } from '../shared/workshop';
import { ARENA_HEIGHT, ARENA_WIDTH, KEEPER_TICK, PLAYER_HP, TICKS_PER_SECOND, VERSION } from './config';
import { fireComet, movePlayer, resolveContact, resolveDeaths, updateOrbit, updateProjectiles } from './combat';
import { spawnEnemy, spawnScheduledBatch, updateEnemies, updateWards } from './enemies';
import { enterKeeper, updateKeeper } from './keeper';
import { createExpansion } from './expansion';
import { resolveEncounter, scheduleEncounter, updateEncounter } from './encounters';
import { updateExpandedWeapons } from './expanded-weapons';
import { nextRandom } from './rng';
import type { Outcome, RunInput, RunState } from './types';
import { openDraft, updatePickups } from './upgrades';

export function createRun(seed: number, workshopRanks: Readonly<WorkshopRanks> = ZERO_RANKS): RunState {
  const run = createPrototypeRun(seed, workshopRanks);
  run.version = VERSION;
  run.expansion = createExpansion();
  return run;
}

export function createPrototypeRun(seed: number, workshopRanks: Readonly<WorkshopRanks> = ZERO_RANKS): RunState {
  const hp = PLAYER_HP + 10 * workshopRanks.vitality;
  return {
    workshopRanks: Object.freeze({ ...workshopRanks }),
    version: '0.1.0', tick: 0, status: 'playing', outcome: null,
    player: {
      x: ARENA_WIDTH / 2, y: ARENA_HEIGHT / 2, hp, maxHp: hp,
      facing: { x: 0, y: -1 }, dashDirection: { x: 0, y: -1 },
      dashUntil: 0, dashReadyAt: 0, immuneUntil: 0, cometReadyAt: 0,
    },
    enemies: [], keeper: null, projectiles: [], hostileCount: 0, pickups: [],
    stats: { regularKills: 0, bossKills: 0, damageDealt: 0 }, summary: null,
    level: 1, xp: 0, ranks: { comet: 0, orbit: 0, wick: 0, paws: 0, magnet: 0, heart: 0 },
    draft: null, queuedDrafts: 0, nextDraftId: 1, nextEnemyId: 1,
    waveRng: nextRandom(seed ^ 0xa3c59ac3).state,
    draftRng: nextRandom(seed ^ 0x3c6ef372).state,
  };
}

export function setPaused(run: RunState, paused: boolean) {
  if (paused && run.status === 'playing') run.status = 'paused';
  if (!paused && run.status === 'paused') run.status = 'playing';
}

function finish(run: RunState, outcome: Outcome) {
  if (run.status === 'ended') return;
  run.status = 'ended';
  run.outcome = outcome;
  run.draft = null;
  run.queuedDrafts = 0;
  const expansion = run.expansion;
  const build = expansion && structuredClone({ ...expansion.loadout, damageByWeapon: expansion.damageByWeapon,
    minibossKills: expansion.minibossKills, farthestEncounter: expansion.farthestEncounter });
  run.summary = Object.freeze({
    ...run.stats, tick: run.tick, outcome, level: run.level,
    ranks: Object.freeze({ ...run.ranks }),
    ...(build ? { build } : {}),
  });
}

export function abandonRun(run: RunState) {
  finish(run, 'abandoned');
}

export function getSummary(run: RunState) {
  return run.summary;
}

export function finishOnlineArena(run: RunState, outcome: Outcome) {
  finish(run, outcome);
  return run.summary!;
}

export function stepRun(run: RunState, input: RunInput) {
  if (run.status !== 'playing') return;
  run.tick++;
  if (run.expansion) { stepExpanded(run, input); return; }
  if (run.tick === KEEPER_TICK) enterKeeper(run);
  else spawnScheduledBatch(run);
  movePlayer(run, input);
  updateEnemies(run);
  fireComet(run);
  updateOrbit(run);
  updateProjectiles(run, true);
  updateKeeper(run);
  updateProjectiles(run, false);
  resolveContact(run);
  resolveDeaths(run);
  if (run.player.hp <= 0) finish(run, 'defeat');
  else if (run.stats.bossKills > 0) finish(run, 'victory');
  else {
    updatePickups(run);
    openDraft(run);
  }
}

export function tickExpandedArena(run: RunState, input: RunInput, partnerInput?: RunInput) {
  scheduleEncounter(run);
  spawnScheduledBatch(run);
  const partner = run.partner;
  if (run.player.hp > 0) movePlayer(run, input);
  if (partner && partnerInput) {
    partner.tick = run.tick;
    partner.enemies = run.enemies;
    partner.keeper = run.keeper;
    partner.projectiles = run.projectiles;
    partner.expansion!.encounter = run.expansion!.encounter;
    const webs = run.expansion!.areas.filter(area => area.kind === 'web');
    if (webs.length) partner.expansion!.areas.push(...webs);
    if (partner.player.hp > 0) movePlayer(partner, partnerInput);
    if (webs.length) partner.expansion!.areas = partner.expansion!.areas.filter(area => area.kind !== 'web');
  }
  updateEnemies(run);
  updateWards(run);
  updateExpandedWeapons(run);
  if (partner) {
    partner.hostileCount = run.hostileCount;
    updateExpandedWeapons(partner, run.player);
  }
  updateProjectiles(run, true);
  updateEncounter(run);
  updateProjectiles(run, false);
  resolveContact(run);
  if (partner) resolveContact(partner);
  const split = run.enemies.filter(enemy => enemy.kind === 'bud' && enemy.hp <= 0);
  resolveDeaths(run);
  for (const parent of split) {
    for (const offset of [-13, 13]) spawnEnemy(run, 'droplet', { x: parent.x + offset, y: parent.y });
  }
  return resolveEncounter(run);
}

function stepExpanded(run: RunState, input: RunInput) {
  const won = tickExpandedArena(run, input);
  if (run.player.hp <= 0) finish(run, 'defeat');
  else if (won) finish(run, 'victory');
  else {
    updatePickups(run);
    if (run.level === 1 && run.tick === 25 * TICKS_PER_SECOND) {
      run.level++;
      run.queuedDrafts++;
    }
    openDraft(run);
  }
}
