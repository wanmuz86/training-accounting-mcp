import { expenseSummary, INCLUDED_STATUSES, EXCLUDED_STATUSES } from '../database/repositories/index.js';
import { AppError } from '../utils/errors.js';
import type { SummaryArgs } from '../schemas/index.js';
import { blank, dateRange, meta, resolveFromDb, type ToolRun } from './_shared.js';

export const getExpenseSummary: ToolRun<SummaryArgs> = async (db, a) => {
  dateRange(a.date_from, a.date_to);
  const currency = a.currency ?? 'MYR';
  const groupBy = a.group_by ?? 'category';
  const limit = Math.min(a.limit ?? 20, 50);
  const { m, md } = await meta(db);
  let supplierCode: string | null = null;
  if (!blank(a.supplier_name)) {
    const { res } = await resolveFromDb(db, { name: a.supplier_name });
    if (res.outcome === 'AMBIGUOUS') throw new AppError('SUPPLIER_AMBIGUOUS', 'Supplier name is ambiguous; clarify with get_supplier_details.', { candidates: res.candidates.map((c) => c.supplier_name) });
    if (res.outcome === 'NOT_FOUND') throw new AppError('SUPPLIER_NOT_FOUND', 'Supplier not found in the supplier master.');
    supplierCode = res.supplier.supplier_code;
  }
  const s = await expenseSummary(db, { from: a.date_from ?? null, to: a.date_to ?? null, category: a.category_code ?? null, supplierCode, currency }, groupBy, limit);
  return {
    status: 'success',
    currency,
    reporting_period: { date_from: a.date_from ?? null, date_to: a.date_to ?? null },
    total_expenditure: s.totals.total,        // decimal string computed by PostgreSQL NUMERIC; never floating point
    invoice_count: s.totals.invoice_count,
    group_by: groupBy,
    groups: s.groups,
    groups_truncated: s.groups.length === limit,
    included_statuses: [...INCLUDED_STATUSES],
    excluded_statuses: [...EXCLUDED_STATUSES],
    excluded_invoices_by_status: s.excluded,
    other_currency_invoices_not_included: s.otherCcy,
    basis: 'Recorded invoices in the Existing Invoice Register only. Historical classification examples are never counted as expenditure. Currencies are not converted.',
    data_source: 'Existing Invoice Register', dataset_version: m.dataset_version, metadata: md,
  };
};
export const summaryDescription =
  'Aggregate synthetic expenditure from RECORDED invoices in the existing invoice register (status Recorded included; Cancelled and Draft excluded), ' +
  'grouped by category, supplier or month, for one currency at a time (default MYR; no conversion). Returns decimal-safe total, invoice count, groups, ' +
  'reporting period, included/excluded statuses and source. Historical classification records are never summed as expenditure. Read-only.';
