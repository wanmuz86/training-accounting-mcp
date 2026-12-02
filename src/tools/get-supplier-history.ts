import { supplierHistory } from '../database/repositories/index.js';
import { historicalNameSet } from '../domain/supplier-resolution.js';
import { AppError } from '../utils/errors.js';
import type { HistoryArgs } from '../schemas/index.js';
import { blank, dateRange, meta, resolveFromDb, type ToolRun } from './_shared.js';

export const getSupplierHistory: ToolRun<HistoryArgs> = async (db, a) => {
  if (blank(a.supplier_name) && blank(a.supplier_id)) throw new AppError('MISSING_INPUT', 'Provide supplier_name or supplier_id.');
  dateRange(a.date_from, a.date_to);
  const limit = Math.min(a.limit ?? 10, 50);
  const { m, md } = await meta(db);
  const { res } = await resolveFromDb(db, { name: a.supplier_name, id: a.supplier_id });
  if (res.outcome === 'AMBIGUOUS') {
    return { status: 'success', verification_status: 'AMBIGUOUS', clarification_required: true, reason: res.reason,
      candidates: res.candidates.map((c) => ({ supplier_id: c.supplier_code, supplier_name: c.supplier_name })), data_source: md.data_source, metadata: md };
  }
  if (res.outcome === 'NOT_FOUND' && blank(a.supplier_name)) {
    return { status: 'success', verification_status: 'NOT_FOUND', results: [], result_count: 0, data_source: md.data_source, metadata: md };
  }
  // A supplier absent from the master can still have historical text records (e.g. HIST-201), matched on exact name.
  const names = historicalNameSet(res, a.supplier_name ?? '');
  const { rows, dist } = await supplierHistory(db, { names, category: a.category_code ?? null, from: a.date_from ?? null, to: a.date_to ?? null, limit });
  return {
    status: 'success',
    verification_status: res.outcome === 'FOUND' ? 'FOUND' : 'NOT_FOUND_IN_MASTER',
    supplier_id: res.outcome === 'FOUND' ? res.supplier.supplier_code : null,
    results: rows.map((r) => ({ record_id: r.record_id, supplier: r.supplier, invoice_number: r.invoice_number, invoice_date: r.invoice_date, description: r.description, amount: r.amount, currency: r.currency, category_code: r.category_code, category_name: r.category_name })),
    result_count: rows.length,
    category_distribution: dist,
    distinct_categories: dist.length,
    note: 'Approved historical classifications only (evidence, not current invoices). category_distribution covers all matching records, not only the returned page.',
    data_source: md.data_source, dataset_version: m.dataset_version, metadata: md,
  };
};

export const historyDescription =
  'Retrieve APPROVED historical classifications for one supplier (by name/alias or supplier_id), optionally filtered by category and invoice date range, ' +
  'with a category distribution summary. Shows that one supplier can span several expense categories (e.g. AWS: TEC hosting and TRN training). ' +
  'Historical evidence only - not current invoices. Ambiguous supplier names return AMBIGUOUS candidates. Read-only.';
