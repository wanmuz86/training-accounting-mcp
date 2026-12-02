import { adminConfig, adminPool } from './lib/admin.js';

const pool = adminPool(adminConfig());
try {
  const q = async (s: string) => (await pool.query(s)).rows;
  const [meta] = await q('select dataset_version, last_updated_at, training_environment, schema_version from training.training_metadata where id = true');
  const [n] = await q(`select (select count(*) from training.historical_invoices)::int as historical,
                              (select count(*) from training.suppliers)::int as suppliers,
                              (select count(*) from training.existing_invoices)::int as existing_invoices,
                              (select count(*) from training.purchase_orders)::int as purchase_orders,
                              exists(select 1 from training.historical_invoices where historical_record_id = 'HIST-201') as hist_201_present,
                              exists(select 1 from training.suppliers where normalised_name = 'nusantara digital solutions') as nds_in_supplier_master,
                              exists(select 1 from training.existing_invoices where normalised_invoice_number = 'NDS-2026-001') as nds_invoice_in_register`);
  console.log(JSON.stringify({ metadata: meta, counts: n }, null, 2));
} catch (e) { console.error('Status failed:', (e as Error).message); process.exitCode = 1; } finally { await pool.end(); }
