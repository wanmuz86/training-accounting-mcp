import { findPurchaseOrders } from '../database/repositories/index.js';
import { AppError } from '../utils/errors.js';
import type { PoArgs } from '../schemas/index.js';
import { blank, meta, resolveFromDb, type ToolRun } from './_shared.js';

export const getPurchaseOrder: ToolRun<PoArgs> = async (db, a) => {
  if (blank(a.po_number) && blank(a.supplier_name) && blank(a.status)) throw new AppError('MISSING_INPUT', 'Provide at least one of: po_number, supplier_name, status.');
  const limit = Math.min(a.limit ?? 10, 20);
  const { m, md } = await meta(db);
  let supplierCodes: string[] | null = null;
  if (!blank(a.supplier_name)) {
    const { res } = await resolveFromDb(db, { name: a.supplier_name });
    if (res.outcome === 'AMBIGUOUS') {
      return { status: 'success', verification_status: 'AMBIGUOUS', clarification_required: true, candidates: res.candidates.map((c) => ({ supplier_id: c.supplier_code, supplier_name: c.supplier_name })), data_source: md.data_source, metadata: md };
    }
    if (res.outcome === 'NOT_FOUND') return { status: 'success', verification_status: 'NOT_FOUND', results: [], result_count: 0, data_source: md.data_source, metadata: md };
    supplierCodes = [res.supplier.supplier_code];
  }
  const rows = await findPurchaseOrders(db, { po: blank(a.po_number) ? null : a.po_number!.trim(), supplierCodes, status: a.status ?? null, limit });
  return {
    status: 'success',
    results: rows.map((r) => ({ po_number: r.po_number, supplier_id: r.supplier_code, supplier_name: r.supplier_name, description: r.description, amount: r.amount, currency: r.currency, issue_date: r.issue_date, status: r.status })),
    result_count: rows.length, data_source: md.data_source, dataset_version: m.dataset_version, metadata: md,
  };
};
export const poDescription =
  'Look up synthetic purchase orders by po_number, supplier (name/alias) and/or status (Open, Closed, Cancelled, Pending Approval, Partially Received). ' +
  'Requires at least one criterion. Returns PO number, supplier, description, amount, currency, issue date and status. Read-only: no creating or approving purchase orders.';
