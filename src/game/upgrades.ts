import { COMET_DAMAGE, COMET_INTERVAL, DASH_COOLDOWN, PLAYER_RADIUS } from './config';
import { nextRandom } from './rng';
import type { Draft, RunState, UpgradeId } from './types';

export const UPGRADE_IDS: readonly UpgradeId[] = ['comet', 'orbit', 'wick', 'paws', 'magnet', 'heart'];

export const UPGRADES: Record<UpgradeId, { name: string; description: string }> = {
  comet: { name: 'Comet Thread', description: '+4 projectile damage per rank. Pierce more enemies at ranks 2 and 4.' },
  orbit: { name: 'Lantern Orbit', description: 'An orbiting lantern burns nearby enemies. Add a second lantern at rank 3.' },
  wick: { name: 'Quick Wick', description: 'Comet Thread fires more often. At the speed cap, extra ranks add damage.' },
  paws: { name: 'Soft Paws', description: 'Shorten the time between dashes.' },
  magnet: { name: 'Stardust Magnet', description: 'Pull stardust in from farther away.' },
  heart: { name: 'Sturdy Heart', description: '+10 max HP and heal 10 HP.' },
};

export function combatStats(run: Pick<RunState, 'ranks' | 'workshopRanks'>) {
  const { comet, orbit, wick, paws, magnet } = run.ranks;
  const wickMultiplier = Math.max(0.35, 1 / (1 + 0.12 * wick));
  const wickCapRank = Math.ceil((1 / 0.35 - 1) / 0.12);
  return {
    cometDamage: COMET_DAMAGE + 4 * comet + 2 * Math.max(0, wick - wickCapRank),
    cometInterval: Math.ceil(COMET_INTERVAL * wickMultiplier),
    cometHits: 1 + Number(comet >= 2) + Number(comet >= 4),
    dashCooldown: Math.ceil(DASH_COOLDOWN * (1 - 0.06 * run.workshopRanks.practice) / (1 + 0.16 * paws / (1 + 0.07 * paws))),
    orbitCount: Number(orbit >= 1) + Number(orbit >= 3),
    orbitDamage: 6 + 3 * orbit,
    pickupRadius: 48 + 8 * run.workshopRanks.reach + 96 * magnet / (magnet + 3),
  };
}

export function xpForLevel(level: number): number {
  return 6 + 4 * (level - 1);
}

export function updatePickups(run: RunState) {
  const { player } = run;
  const radius = combatStats(run).pickupRadius;
  run.pickups = run.pickups.filter(pickup => {
    if (run.tick >= pickup.expiresAt) return false;
    if (player.hp <= 0) return true;
    const dx = player.x - pickup.x;
    const dy = player.y - pickup.y;
    const distance = Math.hypot(dx, dy);
    if (pickup.kind === 'heart') {
      if (distance > PLAYER_RADIUS + 7 || player.hp === player.maxHp) return true;
      player.hp = Math.min(player.maxHp, player.hp + pickup.value);
      return false;
    }
    if (distance > radius) return true;
    if (distance > PLAYER_RADIUS + 5 + 4) {
      pickup.x += 4 * dx / distance;
      pickup.y += 4 * dy / distance;
      return true;
    }
    run.xp += pickup.value;
    while (run.xp >= xpForLevel(run.level)) {
      run.xp -= xpForLevel(run.level);
      run.level++;
      run.queuedDrafts++;
    }
    return false;
  });
}

export function openDraft(run: RunState) {
  if (run.status !== 'playing' || run.queuedDrafts === 0) return;
  const deck = [...UPGRADE_IDS];
  const draw = () => {
    const random = nextRandom(run.draftRng);
    run.draftRng = random.state;
    return deck.splice(Math.floor(random.value * deck.length), 1)[0];
  };
  const options: Draft['options'] = [draw(), draw(), draw()];
  run.draft = { id: run.nextDraftId++, options };
  run.queuedDrafts--;
  run.status = 'draft';
}

export function chooseUpgrade(run: RunState, draftId: number, upgradeId: UpgradeId): boolean {
  if (run.status !== 'draft' || run.draft?.id !== draftId || !run.draft.options.includes(upgradeId)) return false;
  run.ranks[upgradeId]++;
  if (upgradeId === 'heart') {
    run.player.maxHp += 10;
    run.player.hp += 10;
  }
  run.draft = null;
  run.status = 'playing';
  openDraft(run);
  return true;
}
