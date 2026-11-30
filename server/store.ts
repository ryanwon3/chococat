import { randomInt } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { VERSION } from '../src/game/config';
import type { RunSummary } from '../src/game/types';
import type { HistoryPage, RunResultView, SavedResult, StoredRun } from '../src/shared/saved-solo';
import { ZERO_RANKS, nextRankPrice, type Purchase, type PurchaseResult, type WorkshopRanks, type WorkshopView } from '../src/shared/workshop';
import { transaction } from './db';

async function lockAccount(client: PoolClient, id: string) {
  const { rows } = await client.query<{ balance: number }>('SELECT balance FROM accounts WHERE id = $1 FOR UPDATE', [id]);
  if (!rows[0]) throw new Error('Account is unavailable.');
  return rows[0].balance;
}
async function workshop(db: Pick<Pool, 'query'>, id: string): Promise<WorkshopView> {
  const { rows } = await db.query<{ balance: number; ranks: Partial<WorkshopRanks> | null }>(
    'SELECT a.balance, (SELECT jsonb_object_agg(upgrade_id, rank) FROM workshop_ranks WHERE account_id=a.id) AS ranks FROM accounts a WHERE a.id=$1', [id],
  );
  if (!rows[0]) throw new Error('Account is unavailable.');
  return { balance: rows[0].balance, ranks: { ...ZERO_RANKS, ...rows[0].ranks } };
}

interface ResultRow {
  id: string;
  status: 'active' | 'finalized' | 'interrupted';
  finished_at: Date;
  summary: RunSummary;
  award: number;
  balance_after: number;
}
export interface SavedStart { runId: string; seed: number; ranks: WorkshopRanks }
export interface HistoryCursor { finishedAt: string; runId: string }
const selectResult = 'SELECT r.id,r.status,r.finished_at,s.summary,s.award,s.balance_after ' +
  'FROM runs r LEFT JOIN run_results s ON s.run_id=r.id AND s.account_id=r.account_id ';
function resultView(row: ResultRow): RunResultView {
  if (row.status === 'active') return { status: 'active', runId: row.id };
  const finishedAt = row.finished_at.toISOString();
  return row.status === 'interrupted' ? { status: 'interrupted', runId: row.id, finishedAt } :
    { status: 'ready', runId: row.id, finishedAt, summary: row.summary, award: row.award, balanceAfter: row.balance_after };
}
export function soloReward(summary: Readonly<RunSummary>) {
  return summary.outcome === 'abandoned' ? 0 :
    Math.floor(summary.tick / 1800) + 2 * summary.bossKills + (summary.outcome === 'victory' ? 3 : 0);
}

export function createStore(pool: Pool) {
  return {
    workshop: (id: string) => workshop(pool, id),
    purchase(id: string, input: Purchase): Promise<PurchaseResult> {
      return transaction(pool, async client => {
        await lockAccount(client, id);
        const current = await workshop(client, id);
        const prior = (await client.query<{ upgrade_id: string; expected_rank: number; result: PurchaseResult }>(
          'SELECT upgrade_id,expected_rank,result FROM purchases WHERE account_id=$1 AND id=$2', [id, input.purchaseId],
        )).rows[0];
        if (prior) return prior.upgrade_id === input.upgradeId && prior.expected_rank === input.expectedRank ?
          prior.result : { status: 'id-conflict', workshop: current };
        const rank = current.ranks[input.upgradeId];
        const cost = nextRankPrice(rank);
        let status: PurchaseResult['status'];
        if (input.expectedRank !== rank) status = 'stale-rank';
        else if (cost === null) status = 'max-rank';
        else if (current.balance < cost) status = 'insufficient-charms';
        else {
          await client.query('UPDATE accounts SET balance=balance-$2 WHERE id=$1', [id, cost]);
          await client.query('INSERT INTO workshop_ranks VALUES ($1,$2,$3) ON CONFLICT (account_id,upgrade_id) DO UPDATE SET rank=EXCLUDED.rank',
            [id, input.upgradeId, rank + 1]);
          current.balance -= cost;
          current.ranks[input.upgradeId]++;
          status = 'purchased';
        }
        const reply = { status, workshop: current };
        await client.query('INSERT INTO purchases VALUES ($1,$2,$3,$4,$5)',
          [id, input.purchaseId, input.upgradeId, input.expectedRank, reply]);
        return reply;
      });
    },
    start(id: string): Promise<SavedStart> {
      return transaction(pool, async client => {
        await lockAccount(client, id);
        const live = (await client.query<{ id: string; seed: string; workshop_ranks: WorkshopRanks }>(
          "SELECT id,seed,workshop_ranks FROM runs WHERE account_id=$1 AND status='active'", [id],
        )).rows[0];
        if (live) return { runId: live.id, seed: Number(live.seed), ranks: live.workshop_ranks };
        const { ranks } = await workshop(client, id);
        const seed = randomInt(2 ** 32);
        const { rows } = await client.query<{ id: string }>(
          'INSERT INTO runs(account_id,seed,workshop_ranks,engine_version) VALUES ($1,$2,$3,$4) RETURNING id',
          [id, seed, ranks, VERSION],
        );
        return { runId: rows[0].id, seed, ranks };
      });
    },
    async active(id: string) {
      const { rows } = await pool.query<{ id: string }>("SELECT id FROM runs WHERE account_id=$1 AND status='active'", [id]);
      return rows[0]?.id ?? null;
    },
    async result(accountId: string, runId: string) {
      const { rows } = await pool.query<ResultRow>(selectResult + 'WHERE r.account_id=$1 AND r.id=$2', [accountId, runId]);
      return rows[0] ? resultView(rows[0]) : null;
    },
    finish(runId: string, accountId: string, summary: Readonly<RunSummary>): Promise<SavedResult> {
      return transaction(pool, async client => {
        const balance = await lockAccount(client, accountId);
        const row = (await client.query<ResultRow>(selectResult + 'WHERE r.account_id=$1 AND r.id=$2 FOR UPDATE OF r',
          [accountId, runId])).rows[0];
        if (!row || row.status === 'interrupted') throw new Error('Run is unavailable.');
        const old = resultView(row);
        if (old.status === 'ready') return old;
        const award = soloReward(summary);
        const balanceAfter = balance + award;
        await client.query('INSERT INTO run_results VALUES ($1,$2,$3,$4,$5)', [runId, accountId, summary, award, balanceAfter]);
        if (award) {
          await client.query('INSERT INTO reward_ledger VALUES ($1,$2,$3)', [runId, accountId, award]);
          await client.query('UPDATE accounts SET balance=$2 WHERE id=$1', [accountId, balanceAfter]);
        }
        const { rows } = await client.query<{ finished_at: Date }>(
          "UPDATE runs SET status='finalized',finished_at=date_trunc('milliseconds',now()) WHERE id=$1 RETURNING finished_at", [runId]);
        return { status: 'ready', runId, summary, award, balanceAfter, finishedAt: rows[0].finished_at.toISOString() };
      });
    },
    async history(id: string, cursor: HistoryCursor | null): Promise<HistoryPage> {
      const { rows } = await pool.query<ResultRow>(selectResult +
        'WHERE r.account_id=$1 AND r.finished_at IS NOT NULL AND ' +
        '($2::timestamptz IS NULL OR (r.finished_at,r.id)<($2::timestamptz,$3::uuid)) ORDER BY r.finished_at DESC,r.id DESC LIMIT 21',
        [id, cursor?.finishedAt ?? null, cursor?.runId ?? null],
      );
      const records = rows.slice(0, 20).map(row => resultView(row) as StoredRun);
      const last = records.at(-1);
      const nextCursor = rows.length > 20 && last ? Buffer.from(JSON.stringify({ finishedAt: last.finishedAt, runId: last.runId })).toString('base64url') : null;
      return { records, nextCursor };
    },
  };
}
export type GameStore = ReturnType<typeof createStore>;
