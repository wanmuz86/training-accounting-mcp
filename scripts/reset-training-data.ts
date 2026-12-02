import { adminConfig, adminPool, importBaseline, setMetadata, BASELINE_VERSION } from './lib/admin.js';

// DESTRUCTIVE: truncates the training schema tables and reloads the baseline. Guarded four ways.
const cfg = adminConfig();
const problems: string[] = [];
if (!process.argv.includes('--confirm-reset')) problems.push('missing --confirm-reset flag');
if (!cfg.resetAllowed) problems.push('TRAINING_RESET_ALLOWED is not "true"');
if (process.env.NODE_ENV === 'production') problems.push('NODE_ENV=production');
if (!['classroom', 'development', 'test'].includes(cfg.trainingEnvironment)) problems.push('TRAINING_ENVIRONMENT must be classroom|development|test');
if (problems.length) { console.error(`Reset refused: ${problems.join('; ')}`); process.exit(2); }

const pool = adminPool(cfg);
const c = await pool.connect();
try {
  await c.query('begin');
  const m = await c.query('select training_environment from training.training_metadata where id = true');
  if (m.rowCount === 1 && !['classroom', 'development', 'test'].includes(m.rows[0].training_environment)) throw new Error('Database metadata does not mark this as a training environment');
  await c.query(`truncate training.purchase_orders, training.existing_invoices, training.historical_invoices, training.suppliers, training.expense_categories restart identity cascade`);
  const counts = await importBaseline(c);
  await setMetadata(c, BASELINE_VERSION, cfg.trainingEnvironment);
  await c.query('commit');
  console.log('Reset complete. Baseline restored:', counts);
} catch (e) {
  await c.query('rollback'); console.error('Reset failed and was rolled back:', (e as Error).message); process.exitCode = 1;
} finally { c.release(); await pool.end(); }
