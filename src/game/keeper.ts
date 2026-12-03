import {
  ARENA_HEIGHT, KEEPER_GAP_SIZE, KEEPER_HP, KEEPER_RING_RADIUS,
  KEEPER_SHOT_DAMAGE, KEEPER_SHOT_SPEED, KEEPER_SLOTS, KEEPER_TRANSITION,
  KEEPER_VOLLEY, KEEPER_WARNING, TAU, scaledHp,
} from './config';
import { arenaWidth } from './arena';
import { emitProjectile } from './combat';
import type { RunState } from './types';

export function enterKeeper(run: RunState) {
  run.enemies = [];
  run.projectiles = run.projectiles.filter(shot => shot.friendly);
  run.hostileCount = 0;
  const hp = scaledHp(KEEPER_HP, run.tick, run.mode === 'duo' ? 1.35 : 1);
  run.keeper = {
    id: run.nextEnemyId++, x: arenaWidth(run) / 2, y: ARENA_HEIGHT / 2,
    hp, maxHp: hp, radius: 38, orbitHitAt: [-Infinity, -Infinity],
    cue: null, gap: 0, direction: 1, nextVolley: run.tick + KEEPER_VOLLEY, reverseAt: null,
  };
}

export function updateKeeper(run: RunState) {
  const { keeper, tick } = run;
  if (!keeper || keeper.hp <= 0) return;
  if (keeper.reverseAt === null && keeper.direction === 1 && keeper.hp * 2 <= keeper.maxHp) {
    keeper.reverseAt = tick + KEEPER_TRANSITION;
  }
  if (keeper.reverseAt !== null) {
    if (tick < keeper.reverseAt) {
      keeper.cue = 'reverse';
      return;
    }
    keeper.reverseAt = null;
    keeper.direction = -1;
    keeper.nextVolley = tick + KEEPER_VOLLEY;
  }
  keeper.cue = tick >= keeper.nextVolley - KEEPER_WARNING ? 'gap' : null;
  if (tick < keeper.nextVolley) return;
  for (let slot = 0; slot < KEEPER_SLOTS; slot++) {
    if ((slot - keeper.gap + KEEPER_SLOTS) % KEEPER_SLOTS < KEEPER_GAP_SIZE) continue;
    const angle = TAU * slot / KEEPER_SLOTS;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    emitProjectile(run, false, keeper.x + dx * KEEPER_RING_RADIUS, keeper.y + dy * KEEPER_RING_RADIUS,
      dx * KEEPER_SHOT_SPEED, dy * KEEPER_SHOT_SPEED, 5, KEEPER_SHOT_DAMAGE);
  }
  keeper.cue = null;
  keeper.gap = (keeper.gap + keeper.direction + KEEPER_SLOTS) % KEEPER_SLOTS;
  keeper.nextVolley += KEEPER_VOLLEY;
}
