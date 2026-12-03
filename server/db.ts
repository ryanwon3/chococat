import { readFile } from 'node:fs/promises';
import { Pool, type PoolClient } from 'pg';

export function databaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Configure DATABASE_URL.');
  return url;
}

export function createPool(connectionString: string) {
  return new Pool({ connectionString, connectionTimeoutMillis: 5000 });
}

export async function transaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function migrate(pool: Pool) {
  const migrations = ['schema.sql', 'online-schema.sql'];
  await transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(8172001)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations(version integer PRIMARY KEY)');
    for (const [index, name] of migrations.entries()) {
      const version = index + 1;
      if ((await client.query('SELECT 1 FROM schema_migrations WHERE version=$1', [version])).rowCount) continue;
      await client.query(await readFile(new URL(name, import.meta.url), 'utf8'));
      await client.query('INSERT INTO schema_migrations(version) VALUES ($1)', [version]);
    }
  });
}
