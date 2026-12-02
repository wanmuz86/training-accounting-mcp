import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { loadAdminConfig, type AdminConfig } from '../../src/config.js';
import { parseCsv } from '../../src/utils/csv.js';
import { mapHistoricalRows, mapSupplierRows, linkHistoricalSupplier } from '../../src/services/import-mapping.js';
import { normaliseInvoiceNumber } from '../../src/domain/normalise.js';
import { resolveSupplier } from '../../src/domain/supplier-resolution.js';

// Trainer scripts read .env themselves (existing shell variables win). Needs Node >= 20.12.
try { process.loadEnvFile(new URL('../../.env', import.meta.url)); } catch { /* no .env file: rely on the shell environment */ }

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const BASELINE_VERSION = 'v1';
export const HIST_SOURCE = 'Lab 1A Historical_Invoices (v1 baseline import)';
pg.types.setTypeParser(1700, (v: string) => v);

export function adminPool(cfg: AdminConfig) {
  return new pg.Pool({ connectionString: cfg.adminDatabaseUrl, max: 1, ssl: cfg.databaseSsl === 'disable' ? false : { rejectUnauthorized: cfg.databaseSsl === 'verify' } });
}
export const readData = (name: string) => readFileSync(join(ROOT, 'data', name), 'utf8');
export function adminConfig() { return loadAdminConfig(); }

/** Idempotent baseline load of all five datasets (ON CONFLICT DO NOTHING). Runs inside the caller's transaction. */
export async function importBaseline(c: pg.PoolClient): Promise<Record<string, number>> {
  const cats = parseCsv(readData('Expense_Categories.csv'));
  for (const r of cats) {
    await c.query(`insert into training.expense_categories (category_code, category_name, description, is_active, requires_manual_review)
                   values ($1,$2,$3,$4,$5) on conflict (category_code) do nothing`,
      [r.category_code, r.category_name, r.description, r.is_active === 'true', r.requires_manual_review === 'true']);
  }
  const sups = mapSupplierRows(readData('Supplier_Master.csv'));
  for (const s of sups) {
    await c.query(`insert into training.suppliers (supplier_code, supplier_name, normalised_name, aliases, normalised_aliases, supplier_type, country, status)
                   values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (supplier_code) do nothing`,
      [s.supplier_code, s.supplier_name, s.normalised_name, s.aliases, s.normalised_aliases, s.supplier_type, s.country, s.status]);
  }
  const idByCode = new Map((await c.query('select id, supplier_code from training.suppliers')).rows.map((r) => [r.supplier_code as string, r.id as string]));
  const records = sups.map((s) => ({ ...s }));
  const hist = mapHistoricalRows(readData('Historical_Invoices_v1.csv'), HIST_SOURCE, new Set(cats.map((r) => r.category_code)));
  for (const h of hist) {
    const code = linkHistoricalSupplier(records, h.supplier_name);
    await c.query(`insert into training.historical_invoices (historical_record_id, supplier_id, supplier_name, invoice_number, invoice_date, description, amount, subtotal, tax, currency, category_code, approval_status, classification_reason, data_source)
                   values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) on conflict (historical_record_id) do nothing`,
      [h.historical_record_id, code ? idByCode.get(code) : null, h.supplier_name, h.invoice_number, h.invoice_date, h.description, h.amount, h.subtotal, h.tax, h.currency, h.category_code, h.approval_status, h.classification_reason, h.data_source]);
  }
  const inv = parseCsv(readData('Existing_Invoice_Register.csv'));
  for (const r of inv) {
    const sid = idByCode.get(r.supplier_code);
    if (!sid) throw new Error(`Existing invoice ${r.accounting_record_id}: unknown supplier_code`);
    await c.query(`insert into training.existing_invoices (accounting_record_id, supplier_id, invoice_number, normalised_invoice_number, invoice_date, description, amount, currency, category_code, record_status)
                   values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (accounting_record_id) do nothing`,
      [r.accounting_record_id, sid, r.invoice_number, normaliseInvoiceNumber(r.invoice_number), r.invoice_date || null, r.description, r.amount, r.currency, r.category_code || null, r.record_status]);
  }
  const pos = parseCsv(readData('Purchase_Orders.csv'));
  for (const r of pos) {
    const sid = idByCode.get(r.supplier_code);
    if (!sid) throw new Error(`PO ${r.po_number}: unknown supplier_code`);
    await c.query(`insert into training.purchase_orders (po_number, supplier_id, description, amount, currency, issue_date, status)
                   values ($1,$2,$3,$4,$5,$6,$7) on conflict (po_number) do nothing`, [r.po_number, sid, r.description, r.amount, r.currency, r.issue_date || null, r.status]);
  }
  return { categories: cats.length, suppliers: sups.length, historical: hist.length, existing_invoices: inv.length, purchase_orders: pos.length };
}

export async function setMetadata(c: pg.PoolClient, version: string, env: string) {
  await c.query(`insert into training.training_metadata (id, dataset_version, last_updated_at, training_environment, schema_version)
                 values (true, $1, now(), $2, '1')
                 on conflict (id) do update set dataset_version = excluded.dataset_version, last_updated_at = now(), training_environment = excluded.training_environment`, [version, env]);
}
export { resolveSupplier };
