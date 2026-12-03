import { ARENA_WIDTH } from './config';
import type { Player, Point, RunState } from './types';

export function arenaWidth(run: Pick<RunState, 'mode'>): number {
  return run.mode === 'duel' ? ARENA_WIDTH / 2 : ARENA_WIDTH;
}

export function liveClosest(run: RunState, to: Point): Player {
  const first = run.player;
  const second = run.partner?.player;
  if (!second || second.hp <= 0) return first;
  if (first.hp <= 0) return second;
  const distance = (player: Point) => (player.x - to.x) ** 2 + (player.y - to.y) ** 2;
  return distance(second) < distance(first) ? second : first;
}
