import { parseCsv } from '../utils/csv.js';
import { normaliseInvoiceNumber, normaliseName } from '../domain/normalise.js';
import { resolveSupplier, type SupplierRecord } from '../domain/supplier-resolution.js';

/**
 * Explicit import mapping (documented in docs/TRAINER_GUIDE.md):
 *   Lab 1A CSV column   -> historical_invoices column
 *   record_id           -> historical_record_id   (alt header: historical_record_id)
 *   supplier            -> supplier_name          (alt: supplier_name)
 *   total               -> amount                 (alt: amount)    [subtotal, tax kept in their own nullable columns]
 *   invoice_number, invoice_date, description, currency, category_code, approval_status -> same names
 *   classification_reason -> classification_reason
 *   approved_category   -> NOT stored; category names come from expense_categories (checked for consistency)
 * Nothing is invented: absent optional fields become NULL. Mandatory fields that are missing abort the import.
 */
export interface HistoricalRow {
  historical_record_id: string; supplier_name: string; invoice_number: string | null; invoice_date: string | null;
  description: string; amount: string; subtotal: string | null; tax: string | null; currency: string;
  category_code: string; approval_status: string; classification_reason: string | null; data_source: string;
}
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const pick = (r: Record<string, string>, ...keys: string[]) => { for (const k of keys) if (r[k] !== undefined && r[k].trim() !== '') return r[k].trim(); return null; };

export function mapHistoricalRows(csv: string, dataSource: string, validCategories: Set<string>): HistoricalRow[] {
  const seen = new Set<string>();
  return parseCsv(csv).map((r, i) => {
    const id = pick(r, 'record_id', 'historical_record_id');
    const where = `row ${i + 2}${id ? ` (${id})` : ''}`;
    const supplier = pick(r, 'supplier', 'supplier_name');
    const description = pick(r, 'description');
    const amount = pick(r, 'total', 'amount');
    const currency = pick(r, 'currency');
    const category = pick(r, 'category_code');
    const status = pick(r, 'approval_status');
    if (!id || !/^HIST-\d+$/.test(id)) throw new Error(`Invalid or missing record id at ${where}`);
    if (seen.has(id)) throw new Error(`Duplicate historical record id ${id}`);
    seen.add(id);
    if (!supplier || !description || !amount || !currency || !category || !status) throw new Error(`Missing mandatory field at ${where}`);
    if (!MONEY.test(amount)) throw new Error(`Invalid amount at ${where}`);
    if (!/^[A-Z]{3}$/.test(currency)) throw new Error(`Invalid currency at ${where}`);
    if (!validCategories.has(category)) throw new Error(`Unknown category code at ${where}`);
    if (!['Approved', 'Pending', 'Rejected'].includes(status)) throw new Error(`Unknown approval status at ${where}`);
    const sub = pick(r, 'subtotal'); const tax = pick(r, 'tax');
    if ((sub && !MONEY.test(sub)) || (tax && !MONEY.test(tax))) throw new Error(`Invalid subtotal/tax at ${where}`);
    const date = pick(r, 'invoice_date');
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Invalid invoice_date at ${where}`);
    return { historical_record_id: id, supplier_name: supplier, invoice_number: pick(r, 'invoice_number'), invoice_date: date, description, amount, subtotal: sub, tax, currency, category_code: category, approval_status: status, classification_reason: pick(r, 'classification_reason'), data_source: dataSource };
  });
}

export interface SupplierRow { supplier_code: string; supplier_name: string; normalised_name: string; aliases: string[]; normalised_aliases: string[]; supplier_type: string | null; country: string | null; status: string }
export function mapSupplierRows(csv: string): SupplierRow[] {
  return parseCsv(csv).map((r) => {
    const aliases = (r.aliases ?? '').split('|').map((s) => s.trim()).filter(Boolean);
    if (!/^SUP-\d{3,}$/.test(r.supplier_code ?? '') || !r.supplier_name?.trim()) throw new Error(`Invalid supplier row ${r.supplier_code ?? '?'}`);
    return { supplier_code: r.supplier_code, supplier_name: r.supplier_name.trim(), normalised_name: normaliseName(r.supplier_name), aliases, normalised_aliases: aliases.map(normaliseName), supplier_type: r.supplier_type || null, country: r.country || null, status: r.status || 'Active' };
  });
}

export function linkHistoricalSupplier(suppliers: SupplierRecord[], supplierName: string): string | null {
  const r = resolveSupplier(suppliers, { name: supplierName });
  return r.outcome === 'FOUND' && normaliseName(supplierName) === r.supplier.normalised_name ? r.supplier.supplier_code : null; // link only exact canonical-name matches
}

export function normaliseExisting(invoiceNumber: string) { return normaliseInvoiceNumber(invoiceNumber); }
