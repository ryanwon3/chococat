import { CHARACTERS, SEATS, otherSeat, type EndReason, type OnlineInput, type OnlineMode,
  type OnlineResult, type Pair, type SeatIndex } from '../shared/online';
import { toRunFrame } from '../shared/saved-solo';
import { ZERO_RANKS, type WorkshopRanks } from '../shared/workshop';
import { GENERAL_IDS, GENERALS, WEAPON_IDS, type CardId, type Loadout } from './arsenal';
import { arenaWidth } from './arena';
import { overlaps } from './combat';
import { TICKS_PER_SECOND } from './config';
import { nextRandom } from './rng';
import { createRun, finishOnlineArena, tickExpandedArena } from './run';
import type { RunState, RunSummary, RunStats } from './types';
import { chooseUpgrade, openDraft, updatePickups } from './upgrades';

interface Fighter {
  state: 'alive' | 'down' | 'out';
  downUntil: number;
  reviveTicks: number;
  revives: number;
  survived: number;
  left: boolean;
}
interface Ending { reason: EndReason; result: Pair<OnlineResult> }
const freshFighter = (): Fighter => ({ state: 'alive', downUntil: 0, reviveTicks: 0, revives: 0, survived: 0, left: false });
const seconds = TICKS_PER_SECOND;

function commonCards(a: Loadout, b: Loadout) {
  const pool: CardId[] = [];
  for (const id of WEAPON_IDS) {
    const x = a.weapons.find(weapon => weapon.id === id);
    const y = b.weapons.find(weapon => weapon.id === id);
    if ((!x && a.weapons.length === 3) || (!y && b.weapons.length === 3) || x?.rank === 5 || y?.rank === 5) continue;
    if (x?.rank === 2 || y?.rank === 2) {
      if (x?.rank === 2 && y?.rank === 2) pool.push(`${id}:a`, `${id}:b`);
    } else pool.push(id);
  }
  for (const id of GENERAL_IDS) {
    if (id !== 'magnet' && (a.general[id] ?? 0) < GENERALS[id].cap && (b.general[id] ?? 0) < GENERALS[id].cap) pool.push(id);
  }
  // A very long stalemate can exhaust the common capped deck. Three small repeatable stat picks keep drafts playable.
  for (const reserve of ['heart', 'filament', 'feet'] as const) {
    if (pool.length >= 3) break;
    if (!pool.includes(reserve)) pool.push(reserve);
  }
  return pool;
}

export function createOnlineMatch(mode: OnlineMode, seed: number, ranks: Pair<WorkshopRanks>) {
  const arenas: Pair<RunState> = [
    createRun(seed, mode === 'duo' ? ranks[0] : ZERO_RANKS),
    createRun(seed, mode === 'duo' ? ranks[1] : ZERO_RANKS),
  ];
  const fighters: Pair<Fighter> = [freshFighter(), freshFighter()];
  for (const seat of SEATS) {
    const run = arenas[seat];
    run.mode = mode;
    run.player.x = arenaWidth(run) / 2 + (mode === 'duo' ? seat === 0 ? -40 : 40 : 0);
  }
  if (mode === 'duo') {
    arenas[0].partner = arenas[1];
    arenas[1].actor = 1;
  }
  let tick = 0;
  let draftRandom = nextRandom(seed ^ 0x81ac7322).state;
  let ending: Ending | null = null;
  const drafting = () => arenas.some((run, seat) => Boolean(run.draft) && fighters[seat].state !== 'out');

  function openDuelDraft() {
    const deck = commonCards(arenas[0].expansion!.loadout, arenas[1].expansion!.loadout);
    const options: CardId[] = [];
    while (options.length < 3) {
      const random = nextRandom(draftRandom);
      draftRandom = random.state;
      options.push(deck.splice(Math.floor(random.value * deck.length), 1)[0]);
    }
    for (const run of arenas) {
      run.level++;
      run.status = 'draft';
      run.draft = { id: run.nextDraftId++, options, kind: 'level' };
    }
  }

  function stepDuo(inputs: Pair<OnlineInput>) {
    const [run, partner] = arenas;
    const before: Pair<number> = [run.player.hp, partner.player.hp];
    tickExpandedArena(run, inputs[0], inputs[1]);
    for (const seat of SEATS) {
      const fighter = fighters[seat];
      if (fighter.state !== 'alive') continue;
      fighter.survived = tick;
      if (arenas[seat].player.hp > 0) continue;
      fighter.state = 'down';
      fighter.downUntil = tick + 12 * seconds;
    }
    if (!fighters.some(fighter => fighter.state === 'alive')) {
      ending = { reason: 'combat', result: ['defeat', 'defeat'] };
      return;
    }
    for (const seat of SEATS) {
      const fighter = fighters[seat];
      if (fighter.state !== 'down') continue;
      const other = otherSeat(seat);
      const fallen = arenas[seat].player;
      const reviver = arenas[other].player;
      const eligible = fighters[other].state === 'alive' && inputs[other].revive
        && reviver.hp >= before[other] && overlaps(reviver, fallen, 64);
      fighter.reviveTicks = eligible ? fighter.reviveTicks + 1 : 0;
      if (fighter.reviveTicks === 2 * seconds) {
        fallen.hp = Math.ceil(fallen.maxHp * .3);
        fallen.immuneUntil = tick + seconds;
        fighter.state = 'alive';
        fighter.reviveTicks = 0;
        fighters[other].revives++;
      } else if (tick >= fighter.downUntil) {
        fighter.state = 'out';
        fighter.reviveTicks = 0;
      }
    }
    updatePickups(run);
    if (run.level === 1 && tick === 25 * seconds) {
      run.level++;
      run.queuedDrafts++;
    }
    partner.level = run.level;
    partner.xp = run.xp;
    partner.queuedDrafts = run.queuedDrafts;
    for (const seat of SEATS) {
      const actor = arenas[seat];
      if (fighters[seat].state === 'out') {
        actor.queuedDrafts = 0;
        actor.expansion!.pactDue = false;
      }
      openDraft(actor);
    }
  }

  return {
    mode, arenas, fighters,
    get tick() { return tick; },
    get ending() { return ending; },
    drafting,
    step(inputs: Pair<OnlineInput>) {
      if (ending || drafting()) return;
      tick++;
      for (const run of arenas) run.tick = tick;
      if (mode === 'duo') { stepDuo(inputs); return; }
      tickExpandedArena(arenas[0], inputs[0]);
      tickExpandedArena(arenas[1], { ...inputs[1], moveX: -inputs[1].moveX });
      for (const seat of SEATS) fighters[seat].survived = tick;
      const firstDown = arenas[0].player.hp <= 0;
      const secondDown = arenas[1].player.hp <= 0;
      if (firstDown || secondDown) {
        if (firstDown) fighters[0].state = 'out';
        if (secondDown) fighters[1].state = 'out';
        ending = { reason: 'combat', result: firstDown && secondDown ? ['draw', 'draw'] : firstDown ? ['loss', 'win'] : ['win', 'loss'] };
      } else if (tick % (30 * seconds) === 0) openDuelDraft();
    },
    choice(seat: SeatIndex, id: CardId) {
      const actor = arenas[seat];
      if (!actor.draft || fighters[seat].state === 'out') return;
      const down = actor.player.hp <= 0;
      if (chooseUpgrade(actor, actor.draft.id, id) && down) actor.player.hp = 0;
    },
    depart(seat: SeatIndex, bothAbsent = false) {
      if (ending) return;
      const fighter = fighters[seat];
      fighter.left = true;
      fighter.state = 'out';
      fighter.reviveTicks = 0;
      const run = arenas[seat];
      run.player.hp = 0;
      run.status = 'playing';
      run.draft = null;
      run.queuedDrafts = 0;
      run.expansion!.pactDue = false;
      run.expansion!.areas = run.expansion!.areas.filter(area => area.kind === 'web');
      if (mode === 'duo') {
        const stage = arenas[0];
        stage.projectiles = stage.projectiles.filter(shot => !shot.friendly || (shot.actor ?? 0) !== seat);
      }
      if (bothAbsent) ending = { reason: 'abandoned', result: ['abandoned', 'abandoned'] };
      else if (mode === 'duel') ending = { reason: 'forfeit', result: seat === 0 ? ['loss', 'win'] : ['win', 'loss'] };
      else if (!fighters.some(player => player.state === 'alive')) ending = { reason: 'combat', result: ['defeat', 'defeat'] };
    },
    frames() {
      const first = toRunFrame(arenas[0]);
      const second = toRunFrame(arenas[1]);
      if (mode === 'duel') return [first, second] satisfies Pair<typeof first>;
      // Keep the shared stage on the first frame and the second player's personal effects on the second.
      return [first, { ...second, enemies: [], keeper: null, projectiles: [], pickups: [],
        expansion: second.expansion && { ...second.expansion, encounter: null } }] satisfies Pair<typeof first>;
    },
    reports(usernames: Pair<string>): Pair<RunSummary> {
      if (!ending) throw new Error('The match is still active.');
      const final = ending;
      const report = (seat: SeatIndex) => finishOnlineArena(arenas[seat],
        final.result[seat] === 'win' ? 'victory' : final.result[seat] === 'abandoned' ? 'abandoned' : 'defeat');
      const base = [report(0), report(1)] as const;
      const team: RunStats = {
        regularKills: base[0].regularKills + base[1].regularKills,
        bossKills: base[0].bossKills + base[1].bossKills,
        damageDealt: base[0].damageDealt + base[1].damageDealt,
      };
      const player = (seat: SeatIndex) => ({
        username: usernames[seat], character: CHARACTERS[seat], survived: fighters[seat].survived,
        stillStanding: fighters[seat].state === 'alive', revives: fighters[seat].revives, stats: {
          regularKills: base[seat].regularKills, bossKills: base[seat].bossKills, damageDealt: base[seat].damageDealt,
        }, build: base[seat].build,
      });
      const summary = (seat: SeatIndex): RunSummary => ({
        ...base[seat], online: { mode, result: final.result[seat], reason: final.reason, team,
          players: [player(0), player(1)], farthestEncounter: mode === 'duo' ? base[0].build?.farthestEncounter : undefined },
      });
      return [summary(0), summary(1)];
    },
  };
}
