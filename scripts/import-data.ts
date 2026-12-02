import { adminConfig, adminPool, importBaseline, setMetadata, BASELINE_VERSION } from './lib/admin.js';

const cfg = adminConfig();
const pool = adminPool(cfg);
const c = await pool.connect();
try {
  await c.query('begin');
  const counts = await importBaseline(c);
  await setMetadata(c, BASELINE_VERSION, cfg.trainingEnvironment);
  await c.query('commit');
  console.log('Baseline import complete (idempotent):', counts);
} catch (e) {
  await c.query('rollback');
  console.error('Import failed and was rolled back:', (e as Error).message);
  process.exitCode = 1;
} finally { c.release(); await pool.end(); }
