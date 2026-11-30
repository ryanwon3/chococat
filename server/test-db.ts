import { randomBytes } from 'node:crypto';
import { Pool } from 'pg';
import { migrate } from './db';

export async function testDatabase() {
  const source = process.env.TEST_DATABASE_URL;
  if (!source) throw new Error('Set TEST_DATABASE_URL to a disposable PostgreSQL database.');
  if (process.env.DATABASE_URL) {
    const a = new URL(source);
    const b = new URL(process.env.DATABASE_URL);
    if (a.host === b.host && a.pathname === b.pathname) throw new Error('Use a separate test database.');
  }
  const schema = 'test_' + randomBytes(8).toString('hex');
  const admin = new Pool({ connectionString: source });
  await admin.query('CREATE SCHEMA ' + schema);
  const pool = new Pool({ connectionString: source, options: '-c search_path=' + schema });
  await migrate(pool);
  return { pool, async close() {
    await pool.end();
    try { await admin.query('DROP SCHEMA ' + schema + ' CASCADE'); }
    finally { await admin.end(); }
  } };
}
