import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { adminConfig, adminPool, ROOT } from './lib/admin.js';

// Applies database/migrations/*.sql in order. Every file is idempotent; applied versions are also recorded.
const pool = adminPool(adminConfig());
const dir = join(ROOT, 'database', 'migrations');
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
try {
  for (const f of files) {
    await pool.query(readFileSync(join(dir, f), 'utf8'));
    await pool.query('insert into training.schema_migrations (version) values ($1) on conflict do nothing', [f]);
    console.log(`applied ${f}`);
  }
  await pool.query(readFileSync(join(ROOT, 'database', 'seed.sql'), 'utf8'));
  console.log('applied seed.sql');
} finally { await pool.end(); }
