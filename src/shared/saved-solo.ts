import type { RunInput, RunState, RunSummary, UpgradeId } from '../game/types';
import { isCardId } from '../game/arsenal';
import type { OnlineMode } from './online';
import type { ExpansionView } from '../game/expansion';

export type RunFrame = Pick<RunState, 'tick' | 'status' | 'player' | 'enemies' | 'keeper' | 'projectiles' | 'pickups' |
  'level' | 'xp' | 'ranks' | 'draft' | 'workshopRanks'> & { expansion?: ExpansionView };

export type RunCommand = ({ kind: 'input' } & RunInput) |
  { kind: 'pick'; draftId: number; upgradeId: UpgradeId } | { kind: 'pause' | 'resume' | 'abandon' };
export type RunMessage = RunCommand & { seq: number };

export interface SavedResult {
  status: 'ready';
  runId: string;
  summary: Readonly<RunSummary>;
  award: number;
  balanceAfter: number;
  finishedAt: string;
}
export type StoredRun = SavedResult | { status: 'interrupted'; runId: string; finishedAt: string; mode?: OnlineMode };
export type RunResultView = StoredRun | { status: 'active'; runId: string } |
  { status: 'saving'; runId: string; summary: Readonly<RunSummary> };
export interface HistoryPage { records: StoredRun[]; nextCursor: string | null }
export interface SavedFrame { kind: 'frame'; ack: number; frame: RunFrame; result: RunResultView }

export function toRunFrame({ tick, status, player, enemies, keeper, projectiles, pickups, level, xp, ranks, draft, workshopRanks, expansion }: RunState): RunFrame {
  return { tick, status, player, enemies, keeper, projectiles, pickups, level, xp, ranks, draft, workshopRanks,
    expansion: expansion && { loadout: expansion.loadout, encounter: expansion.encounter, areas: expansion.areas,
      flashes: expansion.flashes, minibossKills: expansion.minibossKills } };
}

function isSequence(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
function isAxis(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1;
}
export function parseRunMessage(raw: string): RunMessage | null {
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return null; }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { kind, seq, moveX, moveY, dashPressed, draftId, upgradeId } = body as Record<string, unknown>;
  const length = Object.keys(body).length;
  if (!isSequence(seq)) return null;
  if (kind === 'input' && length === 5 && isAxis(moveX) && isAxis(moveY) && typeof dashPressed === 'boolean') {
    return { kind, seq, moveX, moveY, dashPressed };
  }
  if (kind === 'pick' && length === 4 && isSequence(draftId) && isCardId(upgradeId)) {
    return { kind, seq, draftId, upgradeId };
  }
  if (length === 2 && (kind === 'pause' || kind === 'resume' || kind === 'abandon')) return { kind, seq };
  return null;
}
