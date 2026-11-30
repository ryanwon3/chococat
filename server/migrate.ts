import { createPool, databaseUrl, migrate } from './db';

const pool = createPool(databaseUrl());
try { await migrate(pool); }
finally { await pool.end(); }
