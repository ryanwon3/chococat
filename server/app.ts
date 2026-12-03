import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import serveStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import type { Pool } from 'pg';
import { type RunSummary } from '../src/game/types';
import type { createRun } from '../src/game/run';
import { isMode, normalizeRoomCode, parseOnlineMessage } from '../src/shared/online';
import { parseRunMessage, type SavedResult } from '../src/shared/saved-solo';
import { isUuid, UPGRADE_IDS, type WorkshopUpgradeId } from '../src/shared/workshop';
import { createAuth, type Identity } from './auth';
import { liveRuns, type Wire } from './live';
import { onlineRooms, type OnlineWire } from './online-rooms';
import type { createOnlineMatch } from '../src/game/online-match';
import { createStore, type HistoryCursor } from './store';

interface Options {
  pool: Pool;
  origin: string;
  staticRoot?: string;
  isOwner?: () => boolean;
  trustedProxy?: boolean;
  now?: () => number;
  simulation?: typeof createRun;
  onlineSimulation?: typeof createOnlineMatch;
  finish?: (id: string, accountId: string, summary: Readonly<RunSummary>) => Promise<SavedResult>;
}
function cursorFor(encoded: unknown): HistoryCursor | null {
  if (typeof encoded !== 'string' || encoded.length > 200 || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  try {
    const value = JSON.parse(Buffer.from(encoded, 'base64url').toString());
    return isUuid(value?.runId) && typeof value?.finishedAt === 'string' &&
      new Date(value.finishedAt).toISOString() === value.finishedAt ? value : null;
  } catch { return null; }
}

export function createApp(options: Options) {
  const app = Fastify({ bodyLimit: 8192, trustProxy: options.trustedProxy ? (_address, index) => index === 0 : false });
  const isOwner = options.isOwner ?? (() => true);
  const store = createStore(options.pool);
  const auth = createAuth(options.pool, options.origin.startsWith('https:'), options.now);
  const live = liveRuns({ start: store.start, finish: options.finish ?? store.finish, wall: options.now,
    simulation: options.simulation, onSaveFailure: () => app.log.warn('Saved Solo result write will retry') });
  const online = onlineRooms({ startOnline: store.startOnline, finishOnline: store.finishOnline, now: options.now,
    simulation: options.onlineSimulation, onSaveFailure: () => app.log.warn('Online match database operation will retry or reopen the lobby') });
  const tick = setInterval(() => { if (isOwner()) { live.tick(); online.tick(); } }, 8);
  tick.unref();
  app.register(cookie);
  app.addHook('preClose', async () => { clearInterval(tick); live.shutdown(); online.shutdown(); });
  app.addHook('onRequest', async (request, reply) => {
    if (!request.url.startsWith('/api/')) return;
    reply.header('Cache-Control', 'no-store');
    if (request.method === 'POST' && request.headers.origin !== options.origin) {
      return reply.code(403).send({ error: 'This request must come from the game origin.' });
    }
  });
  app.setErrorHandler((error, request, reply) => {
    const status = error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number' ? error.statusCode : 500;
    request.log.warn({ status }, 'Request failed');
    return reply.code(status).send({ error: status >= 500 ? 'The game service is unavailable.' : 'Invalid request.' });
  });
  auth.register(app, sessionId => { live.revokeSession(sessionId); online.revokeSession(sessionId); });

  const notSignedIn = { error: 'Sign in to continue.' };
  const unavailable = { error: 'Run is unavailable.' };
  app.get('/api/workshop', async (req, reply) => {
    const user = await auth.authenticate(req);
    return user ? store.workshop(user.accountId) : reply.code(401).send(notSignedIn);
  });
  app.post<{ Body: { purchaseId?: unknown; expectedRank?: unknown; upgradeId?: unknown } }>(
    '/api/workshop/purchases', async (req, reply) => {
      const user = await auth.authenticate(req);
      if (!user) return reply.code(401).send(notSignedIn);
      const { purchaseId, expectedRank, upgradeId } = req.body ?? {};
      if (!isUuid(purchaseId) || typeof expectedRank !== 'number' || !Number.isInteger(expectedRank) ||
          expectedRank < 0 || expectedRank > 3 || !UPGRADE_IDS.includes(upgradeId as WorkshopUpgradeId)) {
        return reply.code(400).send({ error: 'Invalid Workshop purchase.' });
      }
      const result = await store.purchase(user.accountId, { purchaseId, expectedRank, upgradeId: upgradeId as WorkshopUpgradeId });
      return reply.code(result.status === 'purchased' ? 200 : 409).send(result);
    },
  );
  app.post('/api/saved-solo', async (req, reply) => {
    const user = await auth.authenticate(req);
    if (!user) return reply.code(401).send(notSignedIn);
    if (!isOwner()) return reply.code(503).send({ error: 'Saved Solo is starting. Try again shortly.' });
    return live.start(user.accountId);
  });
  app.get('/api/saved-solo/active', async (req, reply) => {
    const user = await auth.authenticate(req);
    return user ? { runId: await store.active(user.accountId) } : reply.code(401).send(notSignedIn);
  });
  app.post<{ Body: { mode?: unknown } }>('/api/online/rooms', async (req, reply) => {
    const user = await auth.authenticate(req);
    if (!user) return reply.code(401).send(notSignedIn);
    if (!isOwner()) return reply.code(503).send({ error: 'The room service is starting.' });
    if (!isMode(req.body?.mode)) return reply.code(400).send({ error: 'Choose an online mode.' });
    const result = online.create(user, req.body.mode);
    return 'error' in result ? reply.code(409).send(result) : result;
  });
  app.post<{ Body: { code?: unknown } }>('/api/online/join', async (req, reply) => {
    const user = await auth.authenticate(req);
    if (!user) return reply.code(401).send(notSignedIn);
    if (!isOwner()) return reply.code(503).send({ error: 'The room service is starting.' });
    const code = normalizeRoomCode(req.body?.code);
    if (!code) return reply.code(400).send({ error: 'Enter a six-character room code.' });
    const result = online.join(user, code);
    return 'error' in result ? reply.code(409).send(result) : result;
  });
  app.get<{ Params: { id: string } }>('/api/runs/:id', async (req, reply) => {
    const user = await auth.authenticate(req);
    if (!user) return reply.code(401).send(notSignedIn);
    const id = req.params.id;
    const row = isUuid(id) ? await store.result(user.accountId, id) : null;
    if (!row) return reply.code(404).send(unavailable);
    return row.status === 'active' ? live.status(user.accountId, id) ?? row : row;
  });
  app.get<{ Querystring: { cursor?: unknown } }>('/api/runs', async (req, reply) => {
    const user = await auth.authenticate(req);
    if (!user) return reply.code(401).send(notSignedIn);
    const cursor = cursorFor(req.query.cursor);
    if (req.query.cursor !== undefined && !cursor) return reply.code(400).send({ error: 'Invalid history cursor.' });
    return store.history(user.accountId, cursor);
  });

  app.register(async scoped => {
    await scoped.register(websocket, { options: { maxPayload: 4096, perMessageDeflate: false } });
    const authorized = new WeakMap<object, Identity>();
    scoped.get<{ Params: { id: string } }>('/ws/saved-solo/:id', {
      websocket: true,
      preValidation: async (request, reply) => {
        if (request.headers.origin !== options.origin) return reply.code(403).send({ error: 'Invalid game origin.' });
        const user = await auth.authenticate(request);
        if (!user) return reply.code(401).send(notSignedIn);
        if (!isUuid(request.params.id)) return reply.code(404).send(unavailable);
        if (!isOwner()) return reply.code(503).send({ error: 'Saved Solo is starting.' });
        authorized.set(request, user);
      },
    }, (socket, request) => {
      const id = request.params.id;
      const wire: Wire = {
        send(frame) {
          if (socket.bufferedAmount > 512 * 1024) socket.terminate();
          else if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(frame));
        },
        close(code, reason) { socket.close(code, reason); },
      };
      socket.on('error', () => socket.terminate());
      if (!live.attach(authorized.get(request)!, id, wire)) return;
      let lastPong = performance.now();
      let windowStart = lastPong;
      let received = 0;
      const heartbeat = setInterval(() => {
        if (performance.now() - lastPong >= 10_000) socket.terminate();
        else if (socket.readyState === socket.OPEN) socket.ping();
      }, 5000);
      heartbeat.unref();
      socket.on('pong', () => { lastPong = performance.now(); });
      socket.on('close', () => { clearInterval(heartbeat); live.detach(id, wire); });
      socket.on('message', (raw, binary) => {
        const now = performance.now();
        if (now - windowStart >= 1000) { windowStart = now; received = 0; }
        if (++received > 120) return socket.close(4408, 'Input rate exceeded');
        const command = !binary && parseRunMessage(raw.toString());
        if (command) live.command(id, wire, command);
      });
    });
    const onlineAuth = new WeakMap<object, Identity>();
    scoped.get<{ Params: { code: string } }>('/ws/online/:code', {
      websocket: true,
      preValidation: async (request, reply) => {
        if (request.headers.origin !== options.origin) return reply.code(403).send({ error: 'Invalid game origin.' });
        const user = await auth.authenticate(request);
        if (!user) return reply.code(401).send(notSignedIn);
        if (!normalizeRoomCode(request.params.code)) return reply.code(404).send({ error: 'Room unavailable.' });
        if (!isOwner()) return reply.code(503).send({ error: 'The room service is starting.' });
        onlineAuth.set(request, user);
      },
    }, (socket, request) => {
      const code = normalizeRoomCode(request.params.code)!;
      const wire: OnlineWire = {
        send(snapshot) {
          if (socket.bufferedAmount > 512 * 1024) socket.terminate();
          else if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(snapshot));
        },
        close(status, reason) { socket.close(status, reason); },
      };
      socket.on('error', () => socket.terminate());
      const seat = online.attach(onlineAuth.get(request)!, code, wire);
      if (seat === null) return;
      let lastPong = performance.now();
      let windowStart = lastPong;
      let received = 0;
      const heartbeat = setInterval(() => {
        if (performance.now() - lastPong >= 10_000) socket.terminate();
        else if (socket.readyState === socket.OPEN) socket.ping();
      }, 5000);
      heartbeat.unref();
      socket.on('pong', () => { lastPong = performance.now(); });
      socket.on('close', () => { clearInterval(heartbeat); online.detach(code, seat, wire); });
      socket.on('message', (raw, binary) => {
        const now = performance.now();
        if (now - windowStart >= 1000) { windowStart = now; received = 0; }
        if (++received > 120) return socket.close(4408, 'Input rate exceeded');
        const command = !binary && parseOnlineMessage(raw.toString());
        if (command) online.command(code, seat, wire, command);
      });
    });
  });

  async function healthy() {
    try { await options.pool.query('SELECT 1'); return true; }
    catch { return false; }
  }
  app.get('/healthz', async (_req, reply) => await healthy() ? { status: 'ok' } : reply.code(503).send({ status: 'unavailable' }));
  app.get('/api/health', async (_req, reply) => isOwner() && await healthy() ? { status: 'ok' } : reply.code(503).send({ status: 'unavailable' }));
  if (options.staticRoot) {
    app.register(serveStatic, { root: options.staticRoot, index: false, wildcard: false });
    app.get('/', (_req, reply) => reply.header('Cache-Control', 'no-cache').sendFile('index.html'));
  }
  return app;
}
