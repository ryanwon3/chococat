import { ARENA_HEIGHT, ARENA_WIDTH, PLAYER_HP, VERSION } from './config';
import { fireComet, movePlayer, resolveContact, resolveDeaths, updateOrbit, updateProjectiles } from './combat';
import { spawnScheduledBatch, updateEnemies } from './enemies';
import { nextRandom } from './rng';
import type { Outcome, RunInput, RunState } from './types';
import { openDraft, updatePickups } from './upgrades';

export function createRun(seed: number): RunState {
  return {
    version: VERSION, tick: 0, status: 'playing', outcome: null,
    player: {
      x: ARENA_WIDTH / 2, y: ARENA_HEIGHT / 2, hp: PLAYER_HP, maxHp: PLAYER_HP,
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
  run.summary = Object.freeze({
    ...run.stats, tick: run.tick, outcome, level: run.level,
    ranks: Object.freeze({ ...run.ranks }),
  });
}

export function abandonRun(run: RunState) {
  finish(run, 'abandoned');
}

export function getSummary(run: RunState) {
  return run.summary;
}

export function stepRun(run: RunState, input: RunInput) {
  if (run.status !== 'playing') return;
  run.tick++;
  spawnScheduledBatch(run);
  movePlayer(run, input);
  updateEnemies(run);
  fireComet(run);
  updateOrbit(run);
  updateProjectiles(run, true);
  updateProjectiles(run, false);
  resolveContact(run);
  resolveDeaths(run);
  if (run.player.hp <= 0) finish(run, 'defeat');
  else {
    updatePickups(run);
    openDraft(run);
  }
}
