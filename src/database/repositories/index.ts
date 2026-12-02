import type { Db } from '../types.js';
import type { SupplierRecord } from '../../domain/supplier-resolution.js';
import type { HistCandidate } from '../../domain/scoring.js';
import { AppError } from '../../utils/errors.js';

// Every statement is parameterised (no string interpolation of user values) and tagged for test dispatch.

export interface DatasetMeta { dataset_version: string; historical_record_count: number; last_updated_at: string; training_environment: string; schema_version: string }

export async function getMetadata(db: Db): Promise<DatasetMeta> {
  const rows = await db.query<DatasetMeta>(
    `/* q:metadata */ select m.dataset_version,
            (select count(*)::int from training.historical_invoices where approval_status = 'Approved') as historical_record_count,
            m.last_updated_at::text, m.training_environment, m.schema_version
       from training.training_metadata m where m.id = true`);
  if (rows.length === 0) throw new AppError('DATA_SOURCE_UNAVAILABLE', 'The training accounting data source is unavailable.');
  return rows[0];
}

export async function listSuppliers(db: Db): Promise<SupplierRecord[]> {
  return db.query<SupplierRecord>(
    `/* q:list_suppliers */ select supplier_code, supplier_name, normalised_name, aliases, normalised_aliases, supplier_type, country, status
       from training.suppliers order by supplier_code limit 5000`);
}

export async function approvedHistorical(db: Db, p: { category: string | null; supplierNames: string[] | null }): Promise<HistCandidate[]> {
  return db.query<HistCandidate>(
    `/* q:hist_candidates */ select h.historical_record_id as record_id, h.supplier_name as supplier, h.description,
            h.category_code, c.category_name, h.amount::float8 as amount, h.currency, h.approval_status, h.invoice_date::text as invoice_date
       from training.historical_invoices h
       join training.expense_categories c on c.category_code = h.category_code
      where h.approval_status = 'Approved'
        and ($1::text is null or h.category_code = $1)
        and ($2::text[] is null or h.normalised_supplier = any($2))
      order by h.historical_record_id
      limit 5000`, [p.category, p.supplierNames]);
}

export interface HistoryRow extends HistCandidate { invoice_number: string | null }
export async function supplierHistory(db: Db, p: { names: string[]; category: string | null; from: string | null; to: string | null; limit: number }) {
  const where = `h.approval_status = 'Approved' and h.normalised_supplier = any($1)
        and ($2::text is null or h.category_code = $2)
        and ($3::date is null or h.invoice_date >= $3::date)
        and ($4::date is null or h.invoice_date <= $4::date)`;
  const args = [p.names, p.category, p.from, p.to];
  const rows = await db.query<HistoryRow>(
    `/* q:supplier_history */ select h.historical_record_id as record_id, h.supplier_name as supplier, h.invoice_number, h.description,
            h.category_code, c.category_name, h.amount::float8 as amount, h.currency, h.approval_status, h.invoice_date::text as invoice_date
       from training.historical_invoices h join training.expense_categories c on c.category_code = h.category_code
      where ${where}
      order by h.invoice_date desc nulls last, h.historical_record_id asc
      limit $5`, [...args, p.limit]);
  const dist = await db.query<{ category_code: string; category_name: string; record_count: number }>(
    `/* q:supplier_history_dist */ select h.category_code, c.category_name, count(*)::int as record_count
       from training.historical_invoices h join training.expense_categories c on c.category_code = h.category_code
      where ${where} group by h.category_code, c.category_name order by record_count desc, h.category_code asc`, args);
  return { rows, dist };
}

export interface CategoryRow { category_code: string; category_name: string; description: string; is_active: boolean; requires_manual_review: boolean }
export async function listCategories(db: Db, p: { code: string | null; activeOnly: boolean }): Promise<CategoryRow[]> {
  return db.query<CategoryRow>(
    `/* q:categories */ select category_code, category_name, description, is_active, requires_manual_review
       from training.expense_categories
      where ($1::text is null or category_code = $1) and (not $2::boolean or is_active)
      order by category_code`, [p.code, p.activeOnly]);
}

export interface ExistingInvoiceRow { accounting_record_id: string; supplier_name: string; supplier_code: string; invoice_number: string; invoice_date: string | null; record_status: string; amount: string; currency: string }
export async function findExistingInvoice(db: Db, supplierCode: string, normalisedInvoiceNumber: string): Promise<ExistingInvoiceRow[]> {
  return db.query<ExistingInvoiceRow>(
    `/* q:dup_lookup */ select e.accounting_record_id, s.supplier_name, s.supplier_code, e.invoice_number, e.invoice_date::text as invoice_date,
            e.record_status, e.amount::text as amount, e.currency
       from training.existing_invoices e join training.suppliers s on s.id = e.supplier_id
      where s.supplier_code = $1 and e.normalised_invoice_number = $2`, [supplierCode, normalisedInvoiceNumber]);
}

export interface PoRow { po_number: string; supplier_name: string; supplier_code: string; description: string | null; amount: string; currency: string; issue_date: string | null; status: string }
export async function findPurchaseOrders(db: Db, p: { po: string | null; supplierCodes: string[] | null; status: string | null; limit: number }): Promise<PoRow[]> {
  return db.query<PoRow>(
    `/* q:purchase_orders */ select p.po_number, s.supplier_name, s.supplier_code, p.description, p.amount::text as amount, p.currency,
            p.issue_date::text as issue_date, p.status
       from training.purchase_orders p join training.suppliers s on s.id = p.supplier_id
      where ($1::text is null or upper(p.po_number) = upper($1))
        and ($2::text[] is null or s.supplier_code = any($2))
        and ($3::text is null or lower(p.status) = lower($3))
      order by p.issue_date desc nulls last, p.po_number asc limit $4`, [p.po, p.supplierCodes, p.status, p.limit]);
}

export const INCLUDED_STATUSES = ['Recorded'] as const;
export const EXCLUDED_STATUSES = ['Cancelled', 'Draft'] as const;

export interface SummaryFilter { from: string | null; to: string | null; category: string | null; supplierCode: string | null; currency: string }
export interface SummaryGroup { key: string; label: string; total: string; invoice_count: number }

export async function expenseSummary(db: Db, f: SummaryFilter, groupBy: 'category' | 'supplier' | 'month', limit: number) {
  const base = `from training.existing_invoices e join training.suppliers s on s.id = e.supplier_id
      left join training.expense_categories c on c.category_code = e.category_code
     where e.record_status = any($1::text[]) and e.currency = $2
       and ($3::date is null or e.invoice_date >= $3::date) and ($4::date is null or e.invoice_date <= $4::date)
       and ($5::text is null or e.category_code = $5) and ($6::text is null or s.supplier_code = $6)`;
  const args = [INCLUDED_STATUSES as unknown as string[], f.currency, f.from, f.to, f.category, f.supplierCode];
  const totals = await db.query<{ total: string; invoice_count: number }>(
    `/* q:summary_total */ select coalesce(sum(e.amount), 0)::text as total, count(*)::int as invoice_count ${base}`, args);
  const keyExpr = groupBy === 'category' ? `coalesce(e.category_code, 'UNCLASSIFIED')` : groupBy === 'supplier' ? 's.supplier_code' : `to_char(e.invoice_date, 'YYYY-MM')`;
  const labelExpr = groupBy === 'category' ? `coalesce(c.category_name, 'Unclassified')` : groupBy === 'supplier' ? 'max(s.supplier_name)' : `to_char(e.invoice_date, 'YYYY-MM')`;
  const order = groupBy === 'month' ? 'key asc' : 'sum(e.amount) desc, key asc';
  // keyExpr/labelExpr/order come from a closed set selected above (never from user text).
  const groups = await db.query<SummaryGroup>(
    `/* q:summary_groups */ select ${keyExpr} as key, ${labelExpr} as label, sum(e.amount)::text as total, count(*)::int as invoice_count
       ${base} group by ${groupBy === 'category' ? `e.category_code, c.category_name` : groupBy === 'supplier' ? 's.supplier_code' : `to_char(e.invoice_date, 'YYYY-MM')`}
      order by ${order} limit $7`, [...args, limit]);
  const excluded = await db.query<{ record_status: string; invoice_count: number }>(
    `/* q:summary_excluded */ select e.record_status, count(*)::int as invoice_count
       from training.existing_invoices e join training.suppliers s on s.id = e.supplier_id
      where e.record_status <> all($1::text[]) and e.currency = $2
        and ($3::date is null or e.invoice_date >= $3::date) and ($4::date is null or e.invoice_date <= $4::date)
        and ($5::text is null or e.category_code = $5) and ($6::text is null or s.supplier_code = $6)
      group by e.record_status order by e.record_status`, args);
  const otherCcy = await db.query<{ currency: string; invoice_count: number }>(
    `/* q:summary_other_currencies */ select e.currency, count(*)::int as invoice_count
       from training.existing_invoices e join training.suppliers s on s.id = e.supplier_id
      where e.record_status = any($1::text[]) and e.currency <> $2
        and ($3::date is null or e.invoice_date >= $3::date) and ($4::date is null or e.invoice_date <= $4::date)
        and ($5::text is null or e.category_code = $5) and ($6::text is null or s.supplier_code = $6)
      group by e.currency order by e.currency`, args);
  return { totals: totals[0], groups, excluded, otherCcy };
}
