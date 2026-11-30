import { abandonRun, createRun, getSummary, setPaused, stepRun } from '../src/game/run';
import type { RunInput, RunState, RunSummary } from '../src/game/types';
import { chooseUpgrade } from '../src/game/upgrades';
import { toRunFrame, type RunMessage, type RunResultView, type SavedFrame, type SavedResult } from '../src/shared/saved-solo';
import type { Identity } from './auth';
import type { SavedStart } from './store';

const tickMs = 1000 / 60;
const neutral: Readonly<RunInput> = { moveX: 0, moveY: 0, dashPressed: false };
export interface Wire {
  send(frame: SavedFrame): void;
  close(code: number, reason: string): void;
}
interface Client { wire: Wire; identity: Identity; seq: number }
interface Room {
  id: string;
  owner: string;
  run: RunState;
  client: Client | null;
  deadline: number;
  last: number;
  accumulated: number;
  nextFrame: number;
  input: RunInput;
  lastInput: number;
  result: RunResultView;
  saving: boolean;
  retryAt: number;
  retryDelay: number;
}
interface Dependencies {
  start(id: string): Promise<SavedStart>;
  finish(runId: string, id: string, summary: Readonly<RunSummary>): Promise<SavedResult>;
  simulation?: typeof createRun;
  clock?: () => number;
  wall?: () => number;
  onSaveFailure?: () => void;
}

export function liveRuns(deps: Dependencies) {
  const rooms = new Map<string, Room>();
  const clock = deps.clock ?? (() => performance.now());
  const wall = deps.wall ?? Date.now;
  let stopped = false;
  function clear(room: Room, now: number) {
    room.input = { ...neutral };
    room.lastInput = -Infinity;
    room.last = now;
    room.accumulated = 0;
  }
  function send(room: Room) {
    room.client?.wire.send({ kind: 'frame', ack: room.client.seq, frame: toRunFrame(room.run), result: room.result });
  }
  function detach(id: string, wire: Wire) {
    const room = rooms.get(id);
    if (!room || room.client?.wire !== wire) return;
    room.client = null;
    const now = clock();
    room.deadline = now + 15_000;
    clear(room, now);
  }
  function revoke(room: Room, client: Client) {
    detach(room.id, client.wire);
    client.wire.close(4401, 'Sign in to reconnect');
  }
  function save(room: Room, now: number) {
    const summary = getSummary(room.run);
    if (!summary || room.saving || room.result.status === 'ready' || now < room.retryAt) return;
    room.result = { status: 'saving', runId: room.id, summary };
    room.saving = true;
    void deps.finish(room.id, room.owner, summary).then(result => { room.result = result; }).catch(() => {
      deps.onSaveFailure?.();
      room.retryAt = clock() + room.retryDelay;
      room.retryDelay = Math.min(5000, room.retryDelay * 2);
    }).finally(() => { room.saving = false; });
  }
  return {
    async start(accountId: string) {
      if (stopped) throw new Error('Game server is stopping.');
      const { runId, seed, ranks } = await deps.start(accountId);
      if (stopped) throw new Error('Game server is stopping.');
      if (!rooms.has(runId)) {
        const now = clock();
        rooms.set(runId, {
          id: runId, owner: accountId, run: (deps.simulation ?? createRun)(seed, ranks),
          client: null, deadline: now + 15_000, last: now, accumulated: 0, nextFrame: now,
          input: { ...neutral }, lastInput: -Infinity, result: { status: 'active', runId },
          saving: false, retryAt: now, retryDelay: 250,
        });
      }
      return { runId };
    },
    attach(identity: Identity, id: string, wire: Wire) {
      const room = rooms.get(id);
      const now = clock();
      if (stopped || !room || room.owner !== identity.accountId || room.run.status === 'ended' ||
          identity.expiresAt <= wall() || (!room.client && now >= room.deadline)) {
        wire.close(4404, 'Run is unavailable');
        return false;
      }
      if (room.client) {
        wire.close(4409, 'Already playing in another tab');
        return false;
      }
      room.client = { identity, wire, seq: 0 };
      room.nextFrame = now + 50;
      clear(room, now);
      send(room);
      return true;
    },
    detach,
    revokeSession(id: string) {
      for (const room of rooms.values()) if (room.client?.identity.sessionId === id) revoke(room, room.client);
    },
    command(id: string, wire: Wire, action: RunMessage) {
      const room = rooms.get(id);
      const client = room?.client;
      if (stopped || !room || !client || client.wire !== wire || action.seq <= client.seq ||
          client.identity.expiresAt <= wall() || room.run.status === 'ended') return;
      client.seq = action.seq;
      const now = clock();
      if (action.kind === 'input' && room.run.status === 'playing') {
        room.input = { moveX: action.moveX, moveY: action.moveY, dashPressed: room.input.dashPressed || action.dashPressed };
        room.lastInput = now;
      } else if (action.kind === 'pick') {
        if (chooseUpgrade(room.run, action.draftId, action.upgradeId)) clear(room, now);
      } else if (action.kind === 'pause' || action.kind === 'resume') {
        const before = room.run.status;
        setPaused(room.run, action.kind === 'pause');
        if (before !== room.run.status) clear(room, now);
      } else if (action.kind === 'abandon') abandonRun(room.run);
    },
    status(accountId: string, id: string) {
      const room = rooms.get(id);
      return room?.owner === accountId ? room.result : null;
    },
    tick() {
      if (stopped) return;
      const now = clock();
      for (const room of rooms.values()) {
        if (room.client && room.client.identity.expiresAt <= wall()) revoke(room, room.client);
        if (!room.client && now >= room.deadline && room.run.status !== 'ended') abandonRun(room.run);
        if (room.client && room.run.status === 'playing') {
          room.accumulated = Math.min(5 * tickMs, room.accumulated + Math.max(0, now - room.last));
          while (room.accumulated + 1e-8 >= tickMs && room.run.status === 'playing') {
            room.accumulated = Math.max(0, room.accumulated - tickMs);
            stepRun(room.run, now - room.lastInput < 250 ? room.input : neutral);
            room.input.dashPressed = false;
          }
        } else room.accumulated = 0;
        room.last = now;
        save(room, now);
        if (now < room.nextFrame) continue;
        send(room);
        room.nextFrame = now + 50;
        if (room.result.status === 'ready') {
          room.client?.wire.close(1000, 'Run saved');
          rooms.delete(room.id);
        }
      }
    },
    shutdown() {
      stopped = true;
      for (const room of rooms.values()) room.client?.wire.close(1012, 'Game server restarting');
      rooms.clear();
    },
  };
}
