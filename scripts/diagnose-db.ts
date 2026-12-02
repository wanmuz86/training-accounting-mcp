import pg from 'pg';

// LOCAL diagnostic: shows the real database error that the MCP server deliberately hides from clients.
// Uses DATABASE_URL (the read-only runtime URL). Never deploy output of this script anywhere public.
try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch { /* shell env */ }
const url = process.env.DATABASE_URL;
if (!url) { console.log('DATABASE_URL is empty'); process.exit(1); }
const u = new URL(url);
console.log(`connecting as user "${decodeURIComponent(u.username)}" to ${u.hostname}:${u.port || '5432'}${u.pathname}`);
const ssl = process.env.DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: false };
const c = new pg.Client({ connectionString: url, ssl });
try {
  await c.connect();
  console.log('connected OK');
  for (const sql of [
    'select current_user, current_setting(\'transaction_read_only\') as read_only',
    'select dataset_version from training.training_metadata',
    'select count(*)::int as historical from training.historical_invoices',
    'select count(*)::int as suppliers from training.suppliers',
    'select count(*)::int as existing from training.existing_invoices',
  ]) {
    try { console.log('OK  ', sql, '->', JSON.stringify((await c.query(sql)).rows[0])); }
    catch (e) { console.log('FAIL', sql, '->', (e as { code?: string }).code, (e as Error).message); }
  }
} catch (e) {
  console.log('CONNECT FAILED:', (e as { code?: string }).code, (e as Error).message);
} finally { await c.end().catch(() => {}); }
