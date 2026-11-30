import atlasUrl from '../assets/player-avatars.png';
import { HIT_IMMUNITY, TICKS_PER_SECOND } from '../game/config';
import type { Outcome } from '../game/types';

export const PLAYER_AVATAR = { 1: 'chococat', 2: 'keroppi' } as const;
type Avatar = (typeof PLAYER_AVATAR)[keyof typeof PLAYER_AVATAR];

const frameSize = 313;
const origins = [0, 313, 627, 940] as const;
const firstRow: Record<Avatar, 0 | 2> = { chococat: 0, keroppi: 2 };
const cells = {
  neutral: [0, 0], stepA: [1, 0], stepB: [2, 0], cheer: [3, 0],
  blink: [0, 1], hit: [1, 1], knockout: [2, 1], hop: [3, 1],
} as const;
export type AvatarPose = keyof typeof cells;

const atlas = new Image();
atlas.src = atlasUrl;

export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function arenaAvatarPose(tick: number, walkStartedAt: number | null, immuneUntil: number): AvatarPose {
  const tickMs = 1000 / TICKS_PER_SECOND;
  const sinceHit = (tick - (immuneUntil - HIT_IMMUNITY)) * tickMs;
  if (immuneUntil > 0 && sinceHit >= 0 && sinceHit < 130) return 'hit';
  if (reducedMotion.matches) return 'neutral';
  if (walkStartedAt !== null) {
    const walkMs = ((tick - walkStartedAt) * tickMs) % 390;
    if (walkMs < 120) return 'stepA';
    if (walkMs >= 195 && walkMs < 315) return 'stepB';
    return 'neutral';
  }
  return (tick * tickMs) % 2500 >= 2400 ? 'blink' : 'neutral';
}

export function outcomeAvatarPose(outcome: Outcome, elapsedMs: number): AvatarPose {
  if (outcome === 'defeat') return 'knockout';
  if (outcome === 'abandoned') return 'neutral';
  return !reducedMotion.matches && elapsedMs >= 120 && elapsedMs < 300 ? 'hop' : 'cheer';
}

export function drawAvatar(
  ctx: CanvasRenderingContext2D, avatar: Avatar, pose: AvatarPose,
  x: number, y: number, size: number,
) {
  if (!atlas.complete || atlas.naturalWidth === 0) return false;
  const [column, row] = cells[pose];
  ctx.drawImage(atlas, origins[column], origins[firstRow[avatar] + row], frameSize, frameSize,
    x - size / 2, y - size / 2, size, size);
  return true;
}
