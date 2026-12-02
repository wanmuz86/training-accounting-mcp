import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCsv } from '../../src/utils/csv.js';
import { mapSupplierRows } from '../../src/services/import-mapping.js';
import { normaliseInvoiceNumber, normaliseName } from '../../src/domain/normalise.js';
import { AppError } from '../../src/utils/errors.js';
import type { Db } from '../../src/database/types.js';

const root = join(import.meta.dirname ?? '.', '..', '..');
const csv = (n: string) => parseCsv(readFileSync(join(root, 'data', n), 'utf8'));
const money = (s: string) => Math.round(Number(s) * 100); // integer cents for the test oracle

/**
 * In-memory stand-in for PostgreSQL. It interprets repository statements by their q:<tag> comment marker.
 * It validates tool/domain logic, NOT the SQL text. SQL is verified only by integration tests against a real database.
 */
export function createFakeDb() {
  const cats = csv('Expense_Categories.csv');
  const suppliers = mapSupplierRows(readFileSync(join(root, 'data', 'Supplier_Master.csv'), 'utf8'));
  const hist = csv('Historical_Invoices_v1.csv').map((r) => ({ ...r }));
  const existing = csv('Existing_Invoice_Register.csv');
  const pos = csv('Purchase_Orders.csv');
  const state = { datasetVersion: 'v1', failing: false, queries: [] as string[], extraHist: [] as Record<string, string>[] };
  const allHist = () => [...hist, ...state.extraHist];
  const catName = (c: string) => cats.find((x) => x.category_code === c)?.category_name ?? '';
  const supByCode = (c: string) => suppliers.find((s) => s.supplier_code === c)!;

  const db: Db = {
    async query<T>(sql: string, p: unknown[] = []): Promise<T[]> {
      if (state.failing) throw new AppError('DATA_SOURCE_UNAVAILABLE', 'The training accounting data source is unavailable.');
      const tag = /q:(\w+)/.exec(sql)?.[1] ?? '';
      state.queries.push(tag);
      const rows: unknown[] = (() => {
        switch (tag) {
          case 'metadata': return [{ dataset_version: state.datasetVersion, historical_record_count: allHist().length, last_updated_at: 'now', training_environment: 'classroom', schema_version: '1' }];
          case 'list_suppliers': return suppliers;
          case 'hist_candidates': {
            const [cat, names] = p as [string | null, string[] | null];
            return allHist().filter((r) => r.approval_status === 'Approved' && (!cat || r.category_code === cat) && (!names || names.includes(normaliseName(r.supplier ?? r.supplier_name))))
              .map((r) => ({ record_id: r.record_id ?? r.historical_record_id, supplier: r.supplier ?? r.supplier_name, description: r.description, category_code: r.category_code, category_name: catName(r.category_code), amount: Number(r.total ?? r.amount), currency: r.currency, approval_status: r.approval_status, invoice_date: r.invoice_date || null }));
          }
          case 'supplier_history':
          case 'supplier_history_dist': {
            const [names, cat, from, to, limit] = p as [string[], string | null, string | null, string | null, number | undefined];
            const m = allHist().filter((r) => r.approval_status === 'Approved' && names.includes(normaliseName(r.supplier ?? r.supplier_name)) && (!cat || r.category_code === cat) && (!from || (r.invoice_date && r.invoice_date >= from)) && (!to || (r.invoice_date && r.invoice_date <= to)));
            if (tag === 'supplier_history_dist') {
              const c = new Map<string, number>(); m.forEach((r) => c.set(r.category_code, (c.get(r.category_code) ?? 0) + 1));
              return [...c].map(([category_code, record_count]) => ({ category_code, category_name: catName(category_code), record_count })).sort((a, b) => b.record_count - a.record_count || a.category_code.localeCompare(b.category_code));
            }
            return m.sort((a, b) => (b.invoice_date ?? '').localeCompare(a.invoice_date ?? '') || (a.record_id ?? '').localeCompare(b.record_id ?? '')).slice(0, limit)
              .map((r) => ({ record_id: r.record_id ?? r.historical_record_id, supplier: r.supplier ?? r.supplier_name, invoice_number: r.invoice_number || null, invoice_date: r.invoice_date || null, description: r.description, category_code: r.category_code, category_name: catName(r.category_code), amount: Number(r.total ?? r.amount), currency: r.currency, approval_status: r.approval_status }));
          }
          case 'categories': {
            const [code, activeOnly] = p as [string | null, boolean];
            return cats.filter((c) => (!code || c.category_code === code) && (!activeOnly || c.is_active === 'true')).map((c) => ({ ...c, is_active: c.is_active === 'true', requires_manual_review: c.requires_manual_review === 'true' }));
          }
          case 'dup_lookup': {
            const [code, norm] = p as [string, string];
            return existing.filter((e) => e.supplier_code === code && normaliseInvoiceNumber(e.invoice_number) === norm)
              .map((e) => ({ accounting_record_id: e.accounting_record_id, supplier_name: supByCode(e.supplier_code).supplier_name, supplier_code: e.supplier_code, invoice_number: e.invoice_number, invoice_date: e.invoice_date, record_status: e.record_status, amount: e.amount, currency: e.currency }));
          }
          case 'purchase_orders': {
            const [po, codes, status, limit] = p as [string | null, string[] | null, string | null, number];
            return pos.filter((r) => (!po || r.po_number.toUpperCase() === po.toUpperCase()) && (!codes || codes.includes(r.supplier_code)) && (!status || r.status.toLowerCase() === status.toLowerCase()))
              .sort((a, b) => b.issue_date.localeCompare(a.issue_date) || a.po_number.localeCompare(b.po_number)).slice(0, limit)
              .map((r) => ({ ...r, supplier_name: supByCode(r.supplier_code).supplier_name }));
          }
          case 'summary_total': case 'summary_groups': case 'summary_excluded': case 'summary_other_currencies': {
            const [statuses, ccy, from, to, cat, sup] = p as [string[], string, string | null, string | null, string | null, string | null];
            const dateOk = (e: Record<string, string>) => (!from || e.invoice_date >= from) && (!to || e.invoice_date <= to) && (!cat || e.category_code === cat) && (!sup || e.supplier_code === sup);
            const fmt = (c: number) => `${Math.trunc(c / 100)}.${String(c % 100).padStart(2, '0')}`;
            if (tag === 'summary_excluded') { const m = new Map<string, number>(); existing.filter((e) => !statuses.includes(e.record_status) && e.currency === ccy && dateOk(e)).forEach((e) => m.set(e.record_status, (m.get(e.record_status) ?? 0) + 1)); return [...m].map(([record_status, invoice_count]) => ({ record_status, invoice_count })).sort((a, b) => a.record_status.localeCompare(b.record_status)); }
            if (tag === 'summary_other_currencies') { const m = new Map<string, number>(); existing.filter((e) => statuses.includes(e.record_status) && e.currency !== ccy && dateOk(e)).forEach((e) => m.set(e.currency, (m.get(e.currency) ?? 0) + 1)); return [...m].map(([currency, invoice_count]) => ({ currency, invoice_count })); }
            const sel = existing.filter((e) => statuses.includes(e.record_status) && e.currency === ccy && dateOk(e));
            if (tag === 'summary_total') return [{ total: fmt(sel.reduce((a, e) => a + money(e.amount), 0)), invoice_count: sel.length }];
            const mode = /to_char/.test(sql) ? 'month' : /supplier_code as key/.test(sql) ? 'supplier' : 'category';
            const g = new Map<string, { label: string; cents: number; n: number }>();
            for (const e of sel) {
              const key = mode === 'month' ? e.invoice_date.slice(0, 7) : mode === 'supplier' ? e.supplier_code : (e.category_code || 'UNCLASSIFIED');
              const label = mode === 'month' ? key : mode === 'supplier' ? supByCode(e.supplier_code).supplier_name : (catName(e.category_code) || 'Unclassified');
              const cur = g.get(key) ?? { label, cents: 0, n: 0 }; cur.cents += money(e.amount); cur.n++; g.set(key, cur);
            }
            const arr = [...g].map(([key, v]) => ({ key, label: v.label, total: fmt(v.cents), invoice_count: v.n, _c: v.cents }));
            arr.sort((a, b) => mode === 'month' ? a.key.localeCompare(b.key) : b._c - a._c || a.key.localeCompare(b.key));
            return arr.slice(0, (p as number[])[6]).map((r) => ({ key: r.key, label: r.label, total: r.total, invoice_count: r.invoice_count }));
          }
          default: throw new Error(`FakeDb: unknown query tag "${tag}"`);
        }
      })();
      return rows as T[];
    },
  };
  return {
    db, state,
    /** Simulates the trainer script's effect (writes only historical_invoices + metadata). */
    insertHist201() {
      if (!state.extraHist.some((r) => r.historical_record_id === 'HIST-201')) {
        const f = JSON.parse(readFileSync(join(root, 'fixtures', 'HIST-201.json'), 'utf8'));
        state.extraHist.push({ ...f, supplier_name: f.supplier_name, amount: String(f.amount), invoice_date: '' });
      }
      state.datasetVersion = 'v1+HIST-201';
    },
    reset() { state.extraHist = []; state.datasetVersion = 'v1'; },
    snapshot: () => JSON.stringify({ s: suppliers, e: existing }),
  };
}
