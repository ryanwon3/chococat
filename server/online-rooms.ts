import { randomInt, randomUUID } from 'node:crypto';
import { createOnlineMatch } from '../src/game/online-match';
import { TICKS_PER_SECOND } from '../src/game/config';
import type { UpgradeId, RunSummary } from '../src/game/types';
import { neutralInput, otherSeat, SEATS, type OnlineInput, type OnlineMessage,
  type OnlineMode, type Pair, type RoomSnapshot, type SeatIndex } from '../src/shared/online';
import type { RunResultView, SavedResult } from '../src/shared/saved-solo';
import type { Identity } from './auth';
import type { GameStore } from './store';

export interface OnlineWire {
  send(snapshot: RoomSnapshot): void;
  close(code: number, reason: string): void;
}
interface Member {
  identity: Identity;
  wire: OnlineWire | null;
  seq: number;
  ready: boolean;
  input: OnlineInput;
  inputAt: number;
  returnBy: number;
}
interface DraftControl {
  endsAt: number;
  picks: Pair<UpgradeId | null>;
}
interface Room {
  code: string;
  mode: OnlineMode;
  members: Pair<Member | null>;
  touched: number;
  countdown: number;
  starting: boolean;
  match?: ReturnType<typeof createOnlineMatch>;
  runIds?: Pair<string>;
  accountIds?: Pair<string>;
  draft?: DraftControl;
  lastTick: number;
  accumulated: number;
  nextFrame: number;
  summaries?: Pair<RunSummary>;
  results?: Pair<SavedResult>;
  saving?: boolean;
  retryAt: number;
  endedAt?: number;
}
type Dependencies = Pick<GameStore, 'startOnline' | 'finishOnline'> & {
  now?: () => number;
  clock?: () => number;
  simulation?: typeof createOnlineMatch;
  onSaveFailure?: () => void;
};
const COLLISION_FREE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GRACE = 15_000;
const LOBBY_IDLE = 10 * 60_000;
const STEP = 1000 / TICKS_PER_SECOND;

export function onlineRooms(deps: Dependencies) {
  const rooms = new Map<string, Room>();
  const membership = new Map<string, Room>();
  const wall = deps.now ?? Date.now;
  const clock = deps.clock ?? (() => performance.now());
  let stopping = false;
  const connected = (member: Member | null) => Boolean(member?.wire);
  const memberFor = (identity: Identity, now: number): Member =>
    ({ identity, wire: null, seq: 0, ready: false, input: { ...neutralInput }, inputAt: -Infinity, returnBy: now + GRACE });
  const ready = (room: Room) => room.members.every(member => member?.wire && member.ready);
  const positions = (room: Room) => room.members.map((member, seat) => member?.identity.accountId === room.accountIds?.[seat]);
  function forget(room: Room, seat: SeatIndex) {
    const member = room.members[seat];
    if (member && membership.get(member.identity.accountId) === room) membership.delete(member.identity.accountId);
  }
  function dissolve(room: Room, reason: string) {
    rooms.delete(room.code);
    for (const seat of SEATS) {
      forget(room, seat);
      room.members[seat]?.wire?.close(4404, reason);
    }
  }

  function send(room: Room, now = clock()) {
    room.nextFrame = now + 50;
    const match = room.match;
    const phase = room.summaries ? 'result' : room.starting ? 'starting' : room.draft ? 'draft' :
      match ? 'play' : room.countdown ? 'countdown' : 'lobby';
    const player = (seat: SeatIndex) => {
      const member = room.members[seat];
      if (!member) return null;
      const fighter = match?.fighters[seat];
      return { username: member.identity.username, ready: member.ready, connected: connected(member),
        state: fighter?.state ?? 'alive' as const, downUntil: fighter?.downUntil ?? 0, reviveTicks: fighter?.reviveTicks ?? 0 };
    };
    const players: RoomSnapshot['players'] = [player(0), player(1)];
    const arenas = match && phase !== 'result' && room.members.some(connected) ? match.frames() : undefined;
    const serverTime = wall();
    for (const seat of SEATS) {
      const wire = room.members[seat]?.wire;
      if (!wire) continue;
      const summary = room.summaries?.[seat];
      const result: RunResultView | undefined = room.results?.[seat] ??
        (summary ? { status: 'saving', runId: room.runIds![seat], summary } : undefined);
      const draft = room.draft && {
        offer: match!.arenas[seat].draft, selected: room.draft.picks[seat], endsAt: serverTime + Math.max(0, room.draft.endsAt - now),
      };
      wire.send({ kind: 'room', code: room.code, seat, mode: room.mode, phase, players, arenas, draft, result,
        countdownEndsAt: room.countdown ? serverTime + Math.max(0, room.countdown - now) : 0, serverTime });
    }
  }

  function begin(room: Room) {
    const seats = room.members as Pair<Member>;
    const accounts: Pair<string> = [seats[0].identity.accountId, seats[1].identity.accountId];
    const seed = randomInt(2 ** 32);
    room.starting = true;
    room.countdown = 0;
    room.accountIds = accounts;
    void deps.startOnline(room.mode, randomUUID(), seed, accounts).then(records => {
      room.match = (deps.simulation ?? createOnlineMatch)(room.mode, seed, [records[0].ranks, records[1].ranks]);
      room.runIds = [records[0].runId, records[1].runId];
      room.lastTick = clock();
      room.accumulated = 0;
      room.starting = false;
      if (stopping || !positions(room).every(Boolean)) room.match.depart(0, true);
      send(room);
    }).catch(() => {
      room.starting = false;
      deps.onSaveFailure?.();
      room.members.forEach(member => { if (member) member.ready = false; });
      room.members.forEach(member => member?.wire?.close(1013, 'Could not start the match. Reconnect to try again.'));
    });
  }

  function save(room: Room, now: number) {
    const match = room.match!;
    if (!room.summaries) {
      room.endedAt = now;
      room.draft = undefined;
      const [first, second] = room.members as Pair<Member>;
      room.summaries = match.reports([first.identity.username, second.identity.username]);
    }
    if (room.saving || room.results || now < room.retryAt) return;
    room.saving = true;
    void deps.finishOnline(room.accountIds!, room.runIds!, room.summaries, [!match.fighters[0].left, !match.fighters[1].left])
      .then(results => { room.results = results; send(room); })
      .catch(() => { deps.onSaveFailure?.(); room.retryAt = clock() + 2000; })
      .finally(() => { room.saving = false; });
  }

  function disconnect(room: Room, seat: SeatIndex, wire: OnlineWire, now: number) {
    const member = room.members[seat];
    if (!member || member.wire !== wire) return;
    member.wire = null;
    member.returnBy = now + GRACE;
    member.input = { ...neutralInput };
    member.inputAt = -Infinity;
    if (!room.match && !room.starting) {
      member.ready = false;
      room.countdown = 0;
    }
    send(room, now);
  }

  function drop(room: Room, seat: SeatIndex, now: number) {
    const member = room.members[seat]!;
    if (!room.match) {
      if (room.starting) { if (member.wire) disconnect(room, seat, member.wire, now); member.returnBy = now; return; }
      if (seat === 0) { dissolve(room, 'The host left the room.'); return; }
      forget(room, 1);
      room.members[1] = null;
      room.countdown = 0;
      room.touched = now;
      member.wire?.close(4404, 'You left the room.');
    } else if (room.match.ending) {
      forget(room, seat);
      member.wire?.close(4404, 'You left the room.');
      member.wire = null;
      member.returnBy = -Infinity;
    } else {
      const peer = room.members[otherSeat(seat)]!;
      const pairAbsent = room.match.fighters[otherSeat(seat)].left || (!peer.wire && peer.returnBy <= now);
      room.match.depart(seat, pairAbsent);
      forget(room, seat);
    }
  }

  function settleDraft(room: Room, now: number) {
    const match = room.match!;
    const draft = room.draft!;
    const eligible = SEATS.filter(seat => match.arenas[seat].draft && match.fighters[seat].state !== 'out');
    if (now < draft.endsAt && eligible.some(seat => draft.picks[seat] === null)) return;
    for (const seat of eligible) {
      const offer = match.arenas[seat].draft!;
      match.choice(seat, draft.picks[seat] ?? offer.options[0]);
    }
    room.draft = undefined;
    room.accumulated = 0;
    room.lastTick = now;
  }

  function tickRoom(room: Room, now: number) {
    for (const seat of SEATS) {
      const member = room.members[seat];
      if (member?.wire && member.identity.expiresAt <= wall()) {
        const wire = member.wire;
        disconnect(room, seat, wire, now);
        wire.close(4401, 'Sign in to continue.');
      }
    }
    if (!room.match) {
      if (room.starting) return;
      if (now - room.touched >= LOBBY_IDLE || (!room.members[0]?.wire && now >= room.members[0]!.returnBy)) {
        dissolve(room, 'The room expired.'); return;
      }
      const peer = room.members[1];
      if (peer && !peer.wire && now >= peer.returnBy) drop(room, 1, now);
      if (room.countdown && ready(room) && now >= room.countdown) begin(room);
    } else {
      const match = room.match;
      for (const seat of SEATS) {
        const member = room.members[seat]!;
        const peer = room.members[otherSeat(seat)]!;
        if (room.mode === 'duel' && !peer.wire && now < peer.returnBy) continue;
        if (!member.wire && now >= member.returnBy && !match.fighters[seat].left && !match.ending) drop(room, seat, now);
      }
      if (!match.ending) {
        if (room.draft) settleDraft(room, now);
        if (!room.draft && !match.drafting()) {
          room.accumulated += Math.min(200, now - room.lastTick);
          while (room.accumulated >= STEP && !match.ending && !match.drafting()) {
            const input = (seat: SeatIndex) => {
              const member = room.members[seat]!;
              const value = member.wire && now - member.inputAt <= 250 ? { ...member.input } : { ...neutralInput };
              member.input.dashPressed = false;
              return value;
            };
            match.step([input(0), input(1)]);
            room.accumulated -= STEP;
          }
        }
        room.lastTick = now;
        if (match.drafting() && !room.draft) {
          for (const member of room.members) if (member) member.input = { ...neutralInput };
          room.draft = { endsAt: now + 8000, picks: [null, null] };
        }
      }
      if (match.ending) {
        save(room, now);
        if (room.results && now - room.endedAt! >= LOBBY_IDLE) { dissolve(room, 'The completed room expired.'); return; }
      }
    }
    if (now >= room.nextFrame) send(room, now);
  }

  return {
    create(identity: Identity, mode: OnlineMode) {
      const existing = membership.get(identity.accountId);
      if (existing && !existing.match?.ending) return { error: 'Leave your current room before creating another.' };
      if (rooms.size >= 200 || stopping) return { error: 'All rooms are busy. Try again soon.' };
      let code: string;
      do {
        code = Array.from({ length: 6 }, () => COLLISION_FREE_CHARS[randomInt(COLLISION_FREE_CHARS.length)]).join('');
      } while (rooms.has(code));
      const now = clock();
      const room: Room = { code, mode, members: [memberFor(identity, now), null], touched: now,
        countdown: 0, starting: false, lastTick: now, accumulated: 0, nextFrame: now, retryAt: now };
      rooms.set(code, room);
      membership.set(identity.accountId, room);
      return { code };
    },
    join(identity: Identity, code: string) {
      const room = rooms.get(code);
      if (!room || stopping) return { error: 'That room code is invalid or expired.' };
      const same = room.members.findIndex(member => member?.identity.accountId === identity.accountId);
      if (same === 0 || same === 1) {
        const member = room.members[same]!;
        if (!room.match?.ending && ((!member.wire && clock() >= member.returnBy) || room.match?.fighters[same].left)) {
          return { error: 'Your seat has expired.' };
        }
        return { code };
      }
      if (room.match || room.starting) return { error: 'That match has already started.' };
      if (room.members[1]) return { error: 'That room is full.' };
      const previous = membership.get(identity.accountId);
      if (previous && !previous.match?.ending) return { error: 'Leave your current room before joining another.' };
      room.members[1] = memberFor(identity, clock());
      room.touched = clock();
      membership.set(identity.accountId, room);
      send(room);
      return { code };
    },
    attach(identity: Identity, code: string, wire: OnlineWire) {
      const room = rooms.get(code);
      const seat = room?.members.findIndex(member => member?.identity.accountId === identity.accountId);
      if (!room || stopping || (seat !== 0 && seat !== 1)) { wire.close(4404, 'Room or seat unavailable.'); return null; }
      const member = room.members[seat]!;
      if (!room.match?.ending && ((!member.wire && clock() >= member.returnBy) || room.match?.fighters[seat].left)) {
        wire.close(4404, 'Your seat has expired.'); return null;
      }
      const previous = member.wire;
      member.identity = identity;
      member.wire = wire;
      member.seq = 0;
      member.input = { ...neutralInput };
      member.inputAt = -Infinity;
      previous?.close(4409, 'This seat opened in another tab.');
      send(room);
      return seat;
    },
    detach(code: string, seat: SeatIndex, wire: OnlineWire) {
      const room = rooms.get(code);
      if (room) disconnect(room, seat, wire, clock());
    },
    command(code: string, seat: SeatIndex, wire: OnlineWire, command: OnlineMessage) {
      const room = rooms.get(code);
      const member = room?.members[seat];
      if (!room || !member || member.wire !== wire || stopping || command.seq <= member.seq) return;
      member.seq = command.seq;
      const now = clock();
      if (member.identity.expiresAt <= wall()) return;
      if (command.kind === 'leave') { drop(room, seat, now); return; }
      if (!room.match && !room.starting) {
        if (command.kind === 'ready') {
          member.ready = command.value;
          room.touched = now;
          if (!command.value) room.countdown = 0;
        }
        if (command.kind === 'start' && seat === 0 && ready(room) && !room.countdown) room.countdown = now + 3000;
        send(room, now);
        return;
      }
      const match = room.match;
      if (!match) return;
      if (command.kind === 'rematch' && seat === 0 && room.results &&
        room.members.every(player => player?.wire && (membership.get(player.identity.accountId) ?? room) === room)) {
        for (const player of room.members as Pair<Member>) {
          player.ready = false;
          membership.set(player.identity.accountId, room);
        }
        room.match = undefined;
        room.results = undefined;
        room.summaries = undefined;
        room.endedAt = undefined;
        room.runIds = undefined;
        room.accountIds = undefined;
        room.touched = now;
        send(room, now);
      }
      if (match.ending || match.fighters[seat].left) return;
      if (command.kind === 'input' && !room.draft && match.fighters[seat].state === 'alive') {
        member.input = { moveX: command.moveX, moveY: command.moveY, revive: command.revive,
          dashPressed: command.dashPressed || (now - member.inputAt <= 250 && member.input.dashPressed) };
        member.inputAt = now;
      } else if (command.kind === 'pick' && room.draft && now < room.draft.endsAt && room.draft.picks[seat] === null) {
        const offer = match.arenas[seat].draft;
        if (offer?.id === command.draftId && offer.options.includes(command.upgradeId) && match.fighters[seat].state !== 'out') {
          room.draft.picks[seat] = command.upgradeId;
          send(room, now);
        }
      }
    },
    tick() {
      const now = clock();
      for (const room of rooms.values()) tickRoom(room, now);
    },
    revokeSession(sessionId: string) {
      const now = clock();
      for (const room of rooms.values()) for (const seat of SEATS) {
        const member = room.members[seat];
        if (!member?.wire || member.identity.sessionId !== sessionId) continue;
        const wire = member.wire;
        disconnect(room, seat, wire, now);
        wire.close(4401, 'Sign in to continue.');
      }
    },
    shutdown() {
      stopping = true;
      for (const room of rooms.values()) for (const member of room.members) member?.wire?.close(1012, 'The game worker is restarting.');
    },
  };
}
