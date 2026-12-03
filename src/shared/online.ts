import { isCardId } from '../game/arsenal';
import type { Draft, RunInput, RunSummary, RunStats, UpgradeId } from '../game/types';
import type { RunFrame, RunResultView } from './saved-solo';

export type OnlineMode = 'duel' | 'duo';
export type SeatIndex = 0 | 1;
export type Pair<T> = [T, T];
export type OnlineInput = RunInput & { revive: boolean };
export type OnlineResult = 'win' | 'loss' | 'draw' | 'defeat' | 'abandoned';
export type EndReason = 'combat' | 'forfeit' | 'abandoned';
export const MODE_NAMES = { duel: '1v1 Survival', duo: 'Duo Survival' } as const;
export const CHARACTERS = ['Chococat', 'Keroppi'] as const;
export const SEATS = [0, 1] as const;
export const ROOM_CODE = /^[A-Z2-9]{6}$/;
export const neutralInput: Readonly<OnlineInput> = { moveX: 0, moveY: 0, dashPressed: false, revive: false };
export const otherSeat = (seat: SeatIndex): SeatIndex => seat === 0 ? 1 : 0;

export interface OnlinePlayerReport {
  username: string;
  character: typeof CHARACTERS[SeatIndex];
  survived: number;
  stillStanding: boolean;
  revives: number;
  stats: RunStats;
  build?: RunSummary['build'];
}
export interface OnlineReport {
  mode: OnlineMode;
  result: OnlineResult;
  reason: EndReason;
  team: RunStats;
  players: Pair<OnlinePlayerReport>;
  farthestEncounter?: string;
}

export interface OnlineSeat {
  username: string;
  ready: boolean;
  connected: boolean;
  state: 'alive' | 'down' | 'out';
  downUntil: number;
  reviveTicks: number;
}

export interface RoomSnapshot {
  kind: 'room';
  code: string;
  mode: OnlineMode;
  seat: SeatIndex;
  phase: 'lobby' | 'countdown' | 'starting' | 'play' | 'draft' | 'result';
  players: Pair<OnlineSeat | null>;
  countdownEndsAt: number;
  serverTime: number;
  arenas?: Pair<RunFrame>;
  draft?: { offer: Draft | null; selected: UpgradeId | null; endsAt: number };
  result?: RunResultView;
}

export type OnlineCommand = ({ kind: 'input' } & OnlineInput) |
  { kind: 'ready'; value: boolean } | { kind: 'start' | 'leave' | 'rematch' } |
  { kind: 'pick'; draftId: number; upgradeId: UpgradeId };
export type OnlineMessage = OnlineCommand & { seq: number };

export function isMode(value: unknown): value is OnlineMode { return value === 'duel' || value === 'duo'; }
export function normalizeRoomCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return ROOM_CODE.test(code) ? code : null;
}
export function parseOnlineMessage(raw: string): OnlineMessage | null {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { seq, kind, moveX, moveY, dashPressed, revive, draftId, upgradeId, value: ready } = value as Record<string, unknown>;
  const size = Object.keys(value).length;
  const positiveInt = (candidate: unknown): candidate is number =>
    typeof candidate === 'number' && Number.isSafeInteger(candidate) && candidate > 0;
  const axis = (candidate: unknown): candidate is number =>
    typeof candidate === 'number' && Number.isFinite(candidate) && Math.abs(candidate) <= 1;
  if (!positiveInt(seq)) return null;
  if (kind === 'input' && size === 6 && axis(moveX) && axis(moveY)
    && typeof dashPressed === 'boolean' && typeof revive === 'boolean') return { seq, kind, moveX, moveY, dashPressed, revive };
  if (kind === 'pick' && size === 4 && positiveInt(draftId) && isCardId(upgradeId)) return { seq, kind, draftId, upgradeId };
  if (kind === 'ready' && size === 3 && typeof ready === 'boolean') return { seq, kind, value: ready };
  if (size === 2 && (kind === 'start' || kind === 'leave' || kind === 'rematch')) return { seq, kind };
  return null;
}
