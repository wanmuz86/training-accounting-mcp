import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { adminConfig, adminPool, ROOT } from './lib/admin.js';

// Inserts fixtures/HIST-201.json. Idempotent. Touches ONLY historical_invoices and training_metadata.
// Suppliers and the existing invoice register are deliberately left unchanged.
const cfg = adminConfig();
const f = JSON.parse(readFileSync(join(ROOT, 'fixtures', 'HIST-201.json'), 'utf8'));
const pool = adminPool(cfg);
const c = await pool.connect();
try {
  await c.query('begin');
  const cat = await c.query('select 1 from training.expense_categories where category_code = $1', [f.category_code]);
  if (cat.rowCount === 0) throw new Error('Fixture category_code not found');
  const r = await c.query(
    `insert into training.historical_invoices (historical_record_id, supplier_id, supplier_name, invoice_number, description, amount, currency, category_code, approval_status, data_source)
     values ($1, null, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (historical_record_id) do nothing`,
    [f.historical_record_id, f.supplier_name, f.invoice_number, f.description, String(f.amount), f.currency, f.category_code, f.approval_status, f.data_source]);
  await c.query(`update training.training_metadata set dataset_version = $1, last_updated_at = now() where id = true`, [`v1+${f.historical_record_id}`]);
  await c.query('commit');
  console.log(r.rowCount === 1 ? `Inserted ${f.historical_record_id}.` : `${f.historical_record_id} already present; no change (idempotent).`);
} catch (e) {
  await c.query('rollback'); console.error('Insert failed and was rolled back:', (e as Error).message); process.exitCode = 1;
} finally { c.release(); await pool.end(); }
