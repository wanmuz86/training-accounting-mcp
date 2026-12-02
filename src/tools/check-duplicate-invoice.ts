import { findExistingInvoice } from '../database/repositories/index.js';
import { normaliseInvoiceNumber } from '../domain/normalise.js';
import { AppError } from '../utils/errors.js';
import type { DuplicateArgs } from '../schemas/index.js';
import { blank, meta, resolveFromDb, type ToolRun } from './_shared.js';

const SRC = 'Existing Invoice Register';

export const checkDuplicateInvoice: ToolRun<DuplicateArgs> = async (db, a) => {
  const { md } = await meta(db); // DB failure here surfaces as DATA_SOURCE_UNAVAILABLE - never CLEAR
  const notChecked = (reason: string, extra: Record<string, unknown> = {}) => ({
    status: 'success', duplicate_status: 'NOT_CHECKED', duplicate: null, matched_record: null, reason, ...extra, data_source: SRC, metadata: md,
  });
  if (blank(a.invoice_number)) return notChecked('invoice_number is missing or blank.');
  if (blank(a.supplier_name) && blank(a.supplier_id)) return notChecked('A supplier identifier or resolvable supplier name is required.');

  const { res } = await resolveFromDb(db, { name: a.supplier_name, id: a.supplier_id });
  if (res.outcome === 'AMBIGUOUS') {
    return notChecked('Supplier identity is ambiguous; clarify the supplier before checking.', { candidates: res.candidates.map((c) => ({ supplier_id: c.supplier_code, supplier_name: c.supplier_name })) });
  }
  if (res.outcome === 'NOT_FOUND') return notChecked('Supplier not found in the supplier master, so the invoice register could not be checked.');

  const norm = normaliseInvoiceNumber(a.invoice_number!);
  if (norm.length === 0) throw new AppError('INVALID_INPUT', 'invoice_number is blank.');
  const rows = await findExistingInvoice(db, res.supplier.supplier_code, norm);
  if (rows.length === 0) {
    return { status: 'success', duplicate_status: 'CLEAR', duplicate: false, matched_record: null, supplier_checked: res.supplier.supplier_code, normalised_invoice_number: norm, data_source: SRC, metadata: md };
  }
  const r = rows[0];
  return {
    status: 'success', duplicate_status: 'DUPLICATE', duplicate: true,
    matched_record: { accounting_record_id: r.accounting_record_id, supplier_id: r.supplier_code, supplier_name: r.supplier_name, invoice_number: r.invoice_number, invoice_date: r.invoice_date, amount: r.amount, currency: r.currency, record_status: r.record_status },
    note: 'A record with this supplier and invoice number exists in the register (any status, including Cancelled).',
    data_source: SRC, metadata: md,
  };
};

export const duplicateDescription =
  'Check whether an invoice already exists in the accounting register (Existing Invoice Register), using BOTH supplier identity and invoice number. ' +
  'Invoice numbers are normalised for case and surrounding whitespace only; punctuation and leading zeros are preserved. ' +
  'Returns duplicate_status DUPLICATE, CLEAR, or NOT_CHECKED (missing invoice number, unresolved/ambiguous supplier). CLEAR is returned only after a valid, successful search. ' +
  'Historical classification records are never used for duplicate detection; the same number under a different supplier is not a duplicate. Read-only.';
