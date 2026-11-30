export const UPGRADE_IDS = ['vitality', 'practice', 'reach'] as const;
export type WorkshopUpgradeId = typeof UPGRADE_IDS[number];
export type WorkshopRanks = Record<WorkshopUpgradeId, number>;
export const ZERO_RANKS: Readonly<WorkshopRanks> = Object.freeze({ vitality: 0, practice: 0, reach: 0 });
export const WORKSHOP = {
  vitality: { name: 'Familiar Vitality', benefit: '+10 starting and maximum HP per rank' },
  practice: { name: 'Paw Practice', benefit: '6% shorter base dash cooldown per rank' },
  reach: { name: 'Stargazer’s Reach', benefit: '+8 units of pickup range per rank' },
};
export function nextRankPrice(rank: number) { return [5, 10, 20][rank] ?? null; }
export interface WorkshopView { balance: number; ranks: WorkshopRanks }
export interface Purchase { purchaseId: string; upgradeId: WorkshopUpgradeId; expectedRank: number }
export interface PurchaseResult {
  status: 'purchased' | 'insufficient-charms' | 'max-rank' | 'stale-rank' | 'id-conflict';
  workshop: WorkshopView;
}
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
}
