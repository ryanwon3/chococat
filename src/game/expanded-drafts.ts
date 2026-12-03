import {
  GENERAL_IDS, GENERALS, PACT_IDS, PACTS, WEAPON_IDS, WEAPONS, attackInterval, generalAmount, hasLingering, hasPact,
  projectileBonus, type Branch, type CardId, type GeneralId, type Loadout, type PactId, type WeaponId,
} from './arsenal';
import type { Draft, RunState } from './types';
import { nextRandom } from './rng';

function pick<T>(run: RunState, choices: readonly T[]): T | undefined {
  if (!choices.length) return undefined;
  const random = nextRandom(run.draftRng);
  run.draftRng = random.state;
  return choices[Math.floor(random.value * choices.length)];
}

const SUPPORT_WEAPONS = ['ward', 'bell', 'snare'] as const;
const SUPPORTS: Partial<Record<WeaponId, WeaponId[]>> = {
  comet: ['prism', 'moth'], orbit: ['fork', 'frost'], starfall: ['frost', 'fork'],
  prism: ['comet'], frost: ['starfall', 'mine'], moth: ['comet', 'frost'],
  mine: ['fork', 'frost', 'snare'], fork: ['orbit', 'mine', 'starfall'],
  ward: ['orbit', 'starfall'], bell: ['snare', 'moth'], snare: ['starfall', 'mine'],
};

function show(run: RunState, options: CardId[], kind: Draft['kind'] = 'level', replacing?: PactId) {
  run.status = 'draft';
  run.draft = { id: run.nextDraftId++, options, kind, replacing };
}

function pactChoices(loadout: Loadout) {
  const { weapons, pacts } = loadout;
  const owns = (id: WeaponId) => weapons.some(weapon => weapon.id === id);
  const area = owns('starfall') || owns('mine');
  const eligible: Partial<Record<PactId, boolean>> = {
    compass: weapons.some(weapon => WEAPONS[weapon.id].projectile),
    pressure: area,
    winter: area && owns('frost'),
    whistle: owns('moth'),
    night: weapons.some(hasLingering),
  };
  const aligned: Partial<Record<PactId, boolean>> = {
    ...eligible,
    close: owns('orbit') || owns('fork'),
    afterimage: (loadout.general.paws ?? 0) > 0 || owns('fork') || owns('orbit'),
    orrery: weapons.filter(weapon => WEAPONS[weapon.id].cadence).length >= 2,
  };
  const available = PACT_IDS.filter(id => !pacts.includes(id) && eligible[id] !== false);
  return { available, aligned: available.filter(id => aligned[id]),
    broad: available.filter(id => id === 'afterimage' || id === 'close' || id === 'orrery' || id === 'compass') };
}

export function openExpandedDraft(run: RunState) {
  const expansion = run.expansion!;
  if (run.status !== 'playing') return;
  const { loadout } = expansion;
  if (expansion.pactDue) {
    expansion.pactDue = false;
    const { available, aligned, broad } = pactChoices(loadout);
    const pacts: PactId[] = [];
    for (const pool of [aligned.length ? aligned : broad, broad, available, available, available]) {
      if (pacts.length === 3) break;
      const id = pick(run, pool.filter(candidate => !pacts.includes(candidate)));
      if (id) pacts.push(id);
    }
    show(run, [...pacts.map((id): CardId => `pact:${id}`), 'supplies'], 'pact');
    return;
  }
  if (!run.queuedDrafts) return;
  run.queuedDrafts--;
  const openSlots = loadout.weapons.length < 3;
  const availableWeapons = WEAPON_IDS.filter(id => openSlots && !loadout.weapons.some(weapon => weapon.id === id));
  const newWeapons = availableWeapons.filter(id => !SUPPORT_WEAPONS.some(support => support === id));
  const owned = loadout.weapons.filter(weapon => weapon.rank < 5);
  const generals = GENERAL_IDS.filter(id => {
    if ((loadout.general[id] ?? 0) >= GENERALS[id].cap) return false;
    if (id === 'fuse') return loadout.weapons.some(hasLingering);
    if (id === 'aperture') return loadout.weapons.some(weapon => WEAPONS[weapon.id].area);
    return true;
  });
  const normal: CardId[] = [];
  const add = (id: CardId | undefined) => { if (id && !normal.includes(id)) normal.push(id); };
  const tryUnlock = () => {
    const eligible = newWeapons.filter(id => !normal.includes(id));
    const supporting = eligible.filter(id => loadout.weapons.some(weapon => (weapon.id !== 'comet' || weapon.rank >= 3) && SUPPORTS[weapon.id]?.includes(id)));
    add(pick(run, [...eligible, ...supporting]));
  };
  const general = pick(run, generals);
  const upcoming = run.nextDraftId;
  const needsUnlock = newWeapons.length > 0 && upcoming - expansion.lastUnlockOffer >= 2;
  if (!expansion.lastUnlockOffer) {
    tryUnlock();
    tryUnlock();
    add(general);
  } else {
    const upgrade = pick(run, owned);
    if (upgrade?.rank === 2 && !needsUnlock) {
      add(`${upgrade.id}:a`);
      add(`${upgrade.id}:b`);
    } else if (upgrade?.rank !== 2 && upgrade) add(upgrade.id);
    add(general);
    if (needsUnlock || (normal.length < 3 && openSlots && pick(run, [false, true]))) tryUnlock();
  }
  const pool: CardId[] = [...newWeapons, ...owned.filter(weapon => weapon.rank !== 2).map(weapon => weapon.id), ...generals];
  while (normal.length < 3) {
    const option = pick(run, pool.filter(id => !normal.includes(id)));
    if (!option) break;
    add(option);
  }
  if (!normal.length) add('supplies');
  if (normal.some(id => newWeapons.includes(id as WeaponId))) expansion.lastUnlockOffer = upcoming;
  if (upcoming > 1) {
    const support = SUPPORT_WEAPONS.filter(id => availableWeapons.includes(id));
    if (support.length) {
      // The extra offer has its own roll so it doesn't displace core options or change future drafts.
      const random = nextRandom(run.draftRng ^ 0x48eceac7).value;
      normal.push(support[Math.floor(random * support.length)]);
    }
  }
  show(run, normal);
}

function changePact(run: RunState, next: PactId, previous?: PactId) {
  const { pacts } = run.expansion!.loadout;
  const before = pacts.includes('afterimage');
  if (previous) pacts[pacts.indexOf(previous)] = next;
  else pacts.push(next);
  const hpDelta = (Number(before) - Number(pacts.includes('afterimage'))) * 15;
  if (hpDelta) {
    run.player.maxHp += hpDelta;
    run.player.hp = Math.min(run.player.maxHp, run.player.hp);
  }
}

export function chooseExpanded(run: RunState, id: CardId) {
  const expansion = run.expansion!;
  const { loadout } = expansion;
  if (id.startsWith('pact:')) {
    const pact = id.slice(5) as PactId;
    if (loadout.pacts.length >= 2) {
      expansion.replacing = pact;
      show(run, [...loadout.pacts.map((held): CardId => `replace:${held}`), 'keep'], 'replace', pact);
      return;
    }
    changePact(run, pact);
  } else if (id.startsWith('replace:')) {
    changePact(run, expansion.replacing!, id.slice(8) as PactId);
    expansion.replacing = undefined;
  } else if (id === 'keep' || id === 'supplies') {
    expansion.replacing = undefined;
    run.player.hp = Math.min(run.player.maxHp, run.player.hp + 15);
  } else {
    const [key, branch] = id.split(':') as [WeaponId | GeneralId, Branch | undefined];
    if (key in GENERALS) {
      const general = key as GeneralId;
      loadout.general[general] = (loadout.general[general] ?? 0) + 1;
      if (general === 'heart') {
        run.player.maxHp += 10;
        run.player.hp = Math.min(run.player.maxHp, run.player.hp + 10);
      }
    } else {
      const weapon = loadout.weapons.find(held => held.id === key);
      if (!weapon) loadout.weapons.push({ id: key as WeaponId, rank: 1 });
      else {
        weapon.rank++;
        if (branch) weapon.branch = branch;
      }
    }
  }
  run.draft = null;
  run.status = 'playing';
  openExpandedDraft(run);
}

export function describeCard(id: CardId, loadout: Loadout, replacing?: PactId) {
  if (id === 'keep' || id === 'supplies') {
    return { name: id === 'keep' ? 'Keep current Pacts' : 'Take Supplies', category: 'Supplies', description: 'Heal up to 15 HP.' };
  }
  if (id.startsWith('pact:') || id.startsWith('replace:')) {
    const isReplacement = id.startsWith('replace:');
    const pact = PACTS[(isReplacement ? replacing : id.slice(5)) as PactId];
    const removed = isReplacement ? PACTS[id.slice(8) as PactId] : undefined;
    let detail = pact.upside;
    if (id === 'pact:compass') detail = `+${Math.min(3, projectileBonus(loadout) + 1) - projectileBonus(loadout)} bonus projectiles and +2 pierce`;
    return {
      name: removed ? 'Replace ' + removed.name : pact.name, category: 'Pact',
      description: removed ? `Gain ${pact.name}. ${detail}. Lose ${removed.upside.toLowerCase()} and remove its drawback.` : detail,
      drawback: pact.downside,
    };
  }
  if (id in GENERALS) {
    const key = id as GeneralId;
    const card = GENERALS[key];
    const rank = (loadout.general[key] ?? 0) + 1;
    let detail = card.description + '.';
    if (key === 'wick') {
      const next: Loadout = { ...loadout, general: { ...loadout.general, wick: rank } };
      const gains = loadout.weapons.filter(weapon => WEAPONS[weapon.id].cadence).map(({ id: weapon }) =>
        `${WEAPONS[weapon].name} ${(attackInterval(loadout, weapon) / 60).toFixed(2)}s → ${(attackInterval(next, weapon) / 60).toFixed(2)}s`);
      detail += ' ' + gains.join(' · ');
    } else if (key === 'split' || key === 'guides') {
      detail += ' Applies to ' + loadout.weapons.filter(weapon => WEAPONS[weapon.id].projectile).map(weapon => WEAPONS[weapon.id].name).join(', ') + '.';
    } else if (key === 'feet') {
      const pact = hasPact(loadout, 'pressure') ? .82 : 1;
      detail += ` ${Math.round(180 * pact * (1 + generalAmount(loadout, 'feet')))} → ${Math.round(180 * pact * (1 + rank * card.amount))} speed.`;
    }
    return { name: card.name, category: `General · ${rank}/${card.cap}`, description: detail };
  }
  const [weapon, branch] = id.split(':') as [WeaponId, Branch | undefined];
  const card = WEAPONS[weapon];
  const current = loadout.weapons.find(item => item.id === weapon);
  const rank = (current?.rank ?? 0) + 1;
  const path = branch ?? current?.branch;
  const text = path ? card.branches[path] : undefined;
  return {
    name: branch && text ? text[0] : card.name,
    category: current ? `Weapon upgrade · ${rank}/5` : 'New weapon · 1/5',
    description: rank === 1 ? card.description : rank === 3 ? text![1] : rank === 5 ? text![2] : card.reinforcement ?? '+20% base damage.',
  };
}
