import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import argon2 from 'argon2';
import { transaction } from './db';

const week = 7 * 24 * 60 * 60;
const attemptWindow = 15 * 60_000;
const badLogin = { error: 'Username or password is incorrect.' };
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export interface Identity { accountId: string; sessionId: string; username: string; expiresAt: number }

export function canonicalUsername(value: string) {
  return /^[A-Za-z0-9_]{3,20}$/.test(value) ? value.toLowerCase() : null;
}
export function validPassword(value: string) {
  const length = Array.from(value).length;
  return length >= 12 && length <= 128;
}
function passwordHash(value: string) {
  return argon2.hash(value, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
}
function reserve(pool: Pool, login: boolean, ip: string, username: string | null, now: number) {
  const limits: Array<[string, number]> = [[(login ? 'login:' : 'signup:') + digest(ip), login ? 30 : 10]];
  if (login && username) limits.push(['name:' + username, 5]);
  return transaction(pool, async client => {
    for (const [scope, limit] of limits) {
      const { rowCount } = await client.query(
        'INSERT INTO credential_attempts VALUES ($1,$2,1) ON CONFLICT (scope) DO UPDATE SET ' +
        'started_at=CASE WHEN credential_attempts.started_at <= $3 THEN $2 ELSE credential_attempts.started_at END,' +
        'attempts=CASE WHEN credential_attempts.started_at <= $3 THEN 1 ELSE credential_attempts.attempts+1 END ' +
        'WHERE credential_attempts.started_at <= $3 OR credential_attempts.attempts < $4 RETURNING scope',
        [scope, new Date(now), new Date(now - attemptWindow), limit],
      );
      if (!rowCount) return false;
    }
    return true;
  });
}

export function createAuth(pool: Pool, secure: boolean, now = Date.now) {
  const name = secure ? '__Host-observatory_session' : 'observatory_dev_session';
  const options = { secure, httpOnly: true, sameSite: 'lax' as const, path: '/' };
  let inFlight = 0;
  let dummy: Promise<string> | undefined;

  async function authenticate(request: FastifyRequest): Promise<Identity | null> {
    const token = request.cookies[name];
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const { rows } = await pool.query<{ id: string; account_id: string; username: string; expires_at: Date }>(
      'SELECT s.id,s.account_id,a.username,s.expires_at FROM sessions s JOIN accounts a ON a.id=s.account_id ' +
      'WHERE s.token_digest=$1 AND s.expires_at>$2', [digest(token), new Date(now())],
    );
    const row = rows[0];
    return row ? { accountId: row.account_id, sessionId: row.id, username: row.username, expiresAt: row.expires_at.getTime() } : null;
  }
  async function issue(reply: FastifyReply, accountId: string) {
    const token = randomBytes(32).toString('base64url');
    await pool.query('INSERT INTO sessions(account_id,token_digest,expires_at) VALUES ($1,$2,$3)',
      [accountId, digest(token), new Date(now() + week * 1000)]);
    reply.setCookie(name, token, { ...options, maxAge: week });
  }
  function register(app: FastifyInstance, revoke: (sessionId: string) => void) {
    for (const login of [false, true]) {
      app.post<{ Body: { username?: unknown; password?: unknown } }>(login ? '/api/login' : '/api/signup', async (request, reply) => {
        const username = typeof request.body?.username === 'string' ? request.body.username : '';
        const password = typeof request.body?.password === 'string' ? request.body.password : '';
        const canonical = canonicalUsername(username);
        const valid = validPassword(password);
        if (!login && !canonical) return reply.code(400).send({ error: 'Use 3–20 letters, numbers, or underscores.' });
        if (!login && !valid) return reply.code(400).send({ error: 'Use 12–128 characters for your password.' });
        if (!await reserve(pool, login, request.ip, canonical, now())) return reply.code(429).header('Retry-After', '900')
          .send({ error: 'Too many attempts. Try again in 15 minutes.' });
        if (!canonical || !valid) return reply.code(401).send(badLogin);
        if (inFlight >= 4) return reply.code(503).send({ error: 'Sign-in is busy. Try again shortly.' });
        inFlight++;
        try {
          if (login) {
            const { rows } = await pool.query<{ id: string; username: string; password_hash: string }>(
              'SELECT id,username,password_hash FROM accounts WHERE canonical_username=$1', [canonical]);
            dummy ??= passwordHash(randomBytes(24).toString('base64url')).catch(error => { dummy = undefined; throw error; });
            const fallback = await dummy;
            const valid = await argon2.verify(rows[0]?.password_hash ?? fallback, password);
            if (!rows[0] || !valid) return reply.code(401).send(badLogin);
            await issue(reply, rows[0].id);
            return { username: rows[0].username };
          }
          const { rows } = await pool.query<{ id: string }>(
            'INSERT INTO accounts(username,canonical_username,password_hash) VALUES ($1,$2,$3) ' +
            'ON CONFLICT (canonical_username) DO NOTHING RETURNING id', [username, canonical, await passwordHash(password)]);
          if (!rows[0]) return reply.code(409).send({ error: 'That username is already taken.' });
          await issue(reply, rows[0].id);
          return reply.code(201).send({ username });
        } finally { inFlight--; }
      });
    }
    app.get('/api/me', async (req, reply) => {
      const user = await authenticate(req);
      return user ? { username: user.username } : reply.code(401).send({ error: 'Sign in to continue.' });
    });
    app.post('/api/logout', async (req, reply) => {
      const user = await authenticate(req);
      if (user) {
        await pool.query('DELETE FROM sessions WHERE id=$1', [user.sessionId]);
        revoke(user.sessionId);
      }
      return reply.clearCookie(name, options).code(204).send();
    });
  }
  return { authenticate, register };
}
