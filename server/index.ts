import { fileURLToPath } from 'node:url';
import type { PoolClient } from 'pg';
import { createApp } from './app';
import { createPool, databaseUrl, migrate } from './db';

const production = process.env.NODE_ENV === 'production';
const railwayDomain = process.env.RAILWAY_PUBLIC_DOMAIN;
const origin = new URL(process.env.APP_ORIGIN ?? (railwayDomain ? 'https://' + railwayDomain : 'http://127.0.0.1:5173'));
if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash ||
    (origin.protocol !== 'https:' && (production || origin.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)))) {
  throw new Error('APP_ORIGIN must be an HTTPS origin, or a loopback HTTP origin for development.');
}
const port = Number(process.env.PORT ?? '3000');
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535.');
const pool = createPool(databaseUrl());
pool.on('error', () => console.error('An idle database connection closed.'));
await migrate(pool);

let owner: PoolClient | null = null;
let stopping = false;
let taking: Promise<void> | null = null;
const app = createApp({
  pool, origin: origin.origin, isOwner: () => owner !== null && !stopping,
  staticRoot: production ? fileURLToPath(new URL('../dist', import.meta.url)) : undefined,
  trustedProxy: Boolean(process.env.RAILWAY_SERVICE_ID),
});

async function claim() {
  let client: PoolClient | undefined;
  const lost = () => { if (owner === client) void shutdown(1); };
  try {
    client = await pool.connect();
    client.on('error', lost);
    const lock = await client.query<{ owned: boolean }>('SELECT pg_try_advisory_lock(8172002) AS owned');
    if (!lock.rows[0].owned) { client.removeListener('error', lost); client.release(); return; }
    await client.query("UPDATE runs SET status='interrupted',finished_at=date_trunc('milliseconds',now()) WHERE status='active'");
    owner = client;
  } catch {
    client?.removeListener('error', lost);
    client?.release(true);
    console.error('Waiting for Saved Solo ownership.');
  }
}
function tryClaim() {
  if (!stopping && !owner && !taking) taking = claim().finally(() => { taking = null; });
}
const timer = setInterval(tryClaim, 500);
timer.unref();
tryClaim();
async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  try { await app.close(); } catch { code = 1; }
  await taking;
  owner?.release(true);
  await pool.end();
  process.exitCode = code;
}
process.once('SIGTERM', () => { void shutdown(); });
process.once('SIGINT', () => { void shutdown(); });
try {
  await app.listen({ port, host: production ? '0.0.0.0' : '127.0.0.1' });
} catch (error) {
  await shutdown(1);
  throw error;
}
