import { stepRun } from '../../src/game/run';
import type { Enemy, RunInput, RunState } from '../../src/game/types';

export const idle: RunInput = { moveX: 0, moveY: 0, dashPressed: false };

export function ticks(run: RunState, count: number, input = idle) {
  for (let i = 0; i < count; i++) stepRun(run, input);
}

export function mite(run: RunState, x = run.player.x, y = run.player.y): Enemy {
  const enemy: Enemy = {
    id: run.nextEnemyId++, kind: 'mite', x, y, hp: 20, maxHp: 20,
    radius: 8, contact: 8, xp: 2, nextAction: 0, chargeLeft: 0,
    attack: null, orbitHitAt: [-Infinity, -Infinity],
  };
  run.enemies.push(enemy);
  return enemy;
}
