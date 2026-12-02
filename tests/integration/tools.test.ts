import { describe, it, expect, beforeEach } from 'vitest';
import { createFakeDb } from '../helpers/fake-db.js';
import { TOOLS } from '../../src/tools/index.js';
import { searchHistoricalInvoices } from '../../src/tools/search-historical-invoices.js';
import { getSupplierDetails } from '../../src/tools/get-supplier-details.js';
import { checkDuplicateInvoice } from '../../src/tools/check-duplicate-invoice.js';
import { getSupplierHistory } from '../../src/tools/get-supplier-history.js';
import { getExpenseCategories } from '../../src/tools/get-expense-categories.js';
import { getPurchaseOrder } from '../../src/tools/get-purchase-order.js';
import { getExpenseSummary } from '../../src/tools/get-expense-summary.js';
import { toMcpResult, errorPayload } from '../../src/utils/response.js';

type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let f: ReturnType<typeof createFakeDb>;
beforeEach(() => { f = createFakeDb(); });

describe('search_historical_invoices', () => {
  it('AWS hosting returns TEC; AWS certification training returns TRN first', async () => {
    const a = (await searchHistoricalInvoices(f.db, { supplier: 'AWS', description: 'cloud hosting services' })) as R;
    expect(a.results[0].category_code).toBe('TEC');
    const b = (await searchHistoricalInvoices(f.db, { supplier: 'AWS', description: 'cloud certification training' })) as R;
    expect(b.results[0].category_code).toBe('TRN'); expect(b.results[0].supplier).toBe('AWS'); expect(b.results[0].description).toBe('Cloud certification training'); expect(b.results.map((x: R) => x.record_id)).toContain('HIST-010');
    expect(b.status).toBe('success'); expect(b.dataset_version).toBe('v1');
  });
  it('alias resolves (Amazon Web Services)', async () => {
    const r = (await searchHistoricalInvoices(f.db, { supplier: 'Amazon Web Services', description: 'cloud hosting' })) as R;
    expect(r.supplier_resolution.status).toBe('FOUND'); expect(r.results[0].supplier).toBe('AWS');
  });
  it('Microsoft advisory -> CNS, Microsoft 365 -> SUB', async () => {
    expect(((await searchHistoricalInvoices(f.db, { supplier: 'Microsoft', description: 'technical advisory services' })) as R).results[0].category_code).toBe('CNS');
    expect(((await searchHistoricalInvoices(f.db, { supplier: 'Microsoft', description: 'Microsoft 365' })) as R).results[0].category_code).toBe('SUB');
  });
  it('description-only cross-supplier retrieval', async () => {
    const r = (await searchHistoricalInvoices(f.db, { description: 'cloud infrastructure', limit: 20 })) as R;
    expect(new Set(r.results.map((x: R) => x.supplier)).size).toBeGreaterThan(1);
  });
  it('only approved records are returned', async () => {
    const r = (await searchHistoricalInvoices(f.db, { description: 'training', limit: 20 })) as R;
    expect(r.results.every((x: R) => x.approval_status === 'Approved')).toBe(true);
  });
  it('no match -> success with empty results', async () => {
    const r = (await searchHistoricalInvoices(f.db, { supplier: 'AWS', description: 'zzz qqq xyzzy' })) as R;
    expect(r.status).toBe('success'); expect(r.results).toEqual([]); expect(r.result_count).toBe(0);
  });
  it('caps limit at 20', async () => { expect(((await searchHistoricalInvoices(f.db, { category_code: 'UTL', limit: 500 })) as R).results.length).toBeLessThanOrEqual(20); });
  it('missing criteria -> MISSING_INPUT', async () => { await expect(searchHistoricalInvoices(f.db, {})).rejects.toMatchObject({ code: 'MISSING_INPUT' }); });
  it('SQL-injection text is treated as data', async () => {
    const r = (await searchHistoricalInvoices(f.db, { supplier: "x'; DROP TABLE suppliers;--", description: "' OR 1=1 --" })) as R;
    expect(r.results).toEqual([]);
  });
  it('database failure is an explicit error, never an empty success', async () => {
    f.state.failing = true;
    await expect(searchHistoricalInvoices(f.db, { supplier: 'AWS' })).rejects.toMatchObject({ code: 'DATA_SOURCE_UNAVAILABLE' });
  });
});

describe('get_supplier_details', () => {
  it('FOUND / alias / NOT_FOUND / AMBIGUOUS / missing', async () => {
    expect(((await getSupplierDetails(f.db, { supplier_name: 'AWS' })) as R).supplier.supplier_id).toBe('SUP-003');
    expect(((await getSupplierDetails(f.db, { supplier_name: 'Tenaga Nasional Berhad' })) as R).supplier.supplier_name).toBe('TNB');
    const nf = (await getSupplierDetails(f.db, { supplier_name: 'Nusantara Digital Solutions' })) as R;
    expect(nf.verification_status).toBe('NOT_FOUND'); expect(nf.supplier).toBeNull();
    const am = (await getSupplierDetails(f.db, { supplier_name: 'Apex Consulting' })) as R;
    expect(am.verification_status).toBe('AMBIGUOUS'); expect(am.candidates).toHaveLength(2);
    await expect(getSupplierDetails(f.db, {})).rejects.toMatchObject({ code: 'MISSING_INPUT' });
  });
});

describe('check_duplicate_invoice', () => {
  it('golden duplicate: TNB / TNB-2026-001', async () => {
    const r = (await checkDuplicateInvoice(f.db, { supplier_name: 'TNB', invoice_number: 'TNB-2026-001' })) as R;
    expect(r.duplicate_status).toBe('DUPLICATE'); expect(r.duplicate).toBe(true); expect(r.matched_record.accounting_record_id).toBe('INV-001');
  });
  it('case/whitespace-insensitive, alias supplier', async () => {
    expect(((await checkDuplicateInvoice(f.db, { supplier_name: 'Tenaga Nasional Berhad', invoice_number: '  tnb-2026-001 ' })) as R).duplicate_status).toBe('DUPLICATE');
  });
  it('golden clear: AWS / AWS-NEW-999', async () => {
    const r = (await checkDuplicateInvoice(f.db, { supplier_name: 'AWS', invoice_number: 'AWS-NEW-999' })) as R;
    expect(r.duplicate_status).toBe('CLEAR'); expect(r.duplicate).toBe(false); expect(r.matched_record).toBeNull();
  });
  it('same number under another supplier is not a duplicate (INV-1001 exists for Syabas and Telekom Malaysia)', async () => {
    expect(((await checkDuplicateInvoice(f.db, { supplier_name: 'AWS', invoice_number: 'INV-1001' })) as R).duplicate_status).toBe('CLEAR');
    expect(((await checkDuplicateInvoice(f.db, { supplier_name: 'Syabas', invoice_number: 'INV-1001' })) as R).duplicate_status).toBe('DUPLICATE');
    expect(((await checkDuplicateInvoice(f.db, { supplier_name: 'Telekom Malaysia', invoice_number: 'INV-1001' })) as R).duplicate_status).toBe('DUPLICATE');
  });
  it('leading zeros and punctuation are meaningful', async () => {
    expect(((await checkDuplicateInvoice(f.db, { supplier_name: 'AWS', invoice_number: 'AWS-0042' })) as R).duplicate_status).toBe('DUPLICATE');
    expect(((await checkDuplicateInvoice(f.db, { supplier_name: 'AWS', invoice_number: 'AWS-42' })) as R).duplicate_status).toBe('CLEAR');
  });
  it('cancelled register entries still block number reuse', async () => {
    expect(((await checkDuplicateInvoice(f.db, { supplier_name: 'TNB', invoice_number: 'TNB-2026-003' })) as R).matched_record.record_status).toBe('Cancelled');
  });
  it('missing number, unresolved or ambiguous supplier -> NOT_CHECKED, never CLEAR', async () => {
    for (const a of [{ supplier_name: 'AWS' }, { supplier_name: 'AWS', invoice_number: '  ' }, { invoice_number: 'X-1' }, { supplier_name: 'Nusantara Digital Solutions', invoice_number: 'NDS-2026-001' }, { supplier_name: 'Apex Consulting', invoice_number: 'X-1' }]) {
      const r = (await checkDuplicateInvoice(f.db, a)) as R; expect(r.duplicate_status).toBe('NOT_CHECKED'); expect(r.duplicate).toBeNull();
    }
  });
  it('database failure never returns CLEAR', async () => {
    f.state.failing = true;
    await expect(checkDuplicateInvoice(f.db, { supplier_name: 'AWS', invoice_number: 'AWS-NEW-999' })).rejects.toMatchObject({ code: 'DATA_SOURCE_UNAVAILABLE' });
  });
  it('historical records alone never trigger DUPLICATE (H-0001 exists only in history)', async () => {
    expect(((await checkDuplicateInvoice(f.db, { supplier_name: 'TNB', invoice_number: 'H-0001' })) as R).duplicate_status).toBe('CLEAR');
  });
});

describe('dynamic HIST-201 exercise', () => {
  const q = { supplier: 'Nusantara Digital Solutions', description: 'Cloud infrastructure monitoring' };
  it('absent before; retrievable immediately after; idempotent; other data untouched; reset restores', async () => {
    const before = f.snapshot();
    const r0 = (await searchHistoricalInvoices(f.db, q)) as R;
    expect(r0.results.some((x: R) => x.record_id === 'HIST-201')).toBe(false);
    expect(((await getSupplierHistory(f.db, { supplier_name: q.supplier })) as R).result_count).toBe(0);
    expect(r0.dataset_version).toBe('v1');

    f.insertHist201(); f.insertHist201();
    const r1 = (await searchHistoricalInvoices(f.db, q)) as R;
    expect(r1.results[0].record_id).toBe('HIST-201'); expect(r1.results[0].category_code).toBe('TEC'); expect(r1.results[0].match_type).toBe('supplier_and_description');
    expect(r1.results.filter((x: R) => x.record_id === 'HIST-201')).toHaveLength(1);
    expect(r1.dataset_version).toBe('v1+HIST-201');
    expect(((await getSupplierHistory(f.db, { supplier_name: q.supplier })) as R).result_count).toBe(1);

    expect(f.snapshot()).toBe(before); // supplier master + register unchanged
    expect(((await checkDuplicateInvoice(f.db, { supplier_name: q.supplier, invoice_number: 'NDS-2026-001' })) as R).duplicate_status).toBe('NOT_CHECKED');
    expect(((await getSupplierDetails(f.db, { supplier_name: q.supplier })) as R).verification_status).toBe('NOT_FOUND');

    f.reset();
    expect(((await searchHistoricalInvoices(f.db, q)) as R).results.some((x: R) => x.record_id === 'HIST-201')).toBe(false);
  });
});

describe('get_supplier_history', () => {
  it('AWS spans TEC and TRN with distribution', async () => {
    const r = (await getSupplierHistory(f.db, { supplier_name: 'Amazon Web Services', limit: 50 })) as R;
    expect(r.supplier_id).toBe('SUP-003'); expect(r.distinct_categories).toBe(2);
    expect(r.category_distribution.map((d: R) => d.category_code).sort()).toEqual(['TEC', 'TRN']);
    expect(r.results.length).toBe(11);
  });
  it('category and date filters; limit cap; ambiguous; missing', async () => {
    expect(((await getSupplierHistory(f.db, { supplier_name: 'AWS', category_code: 'TRN' })) as R).results.every((x: R) => x.category_code === 'TRN')).toBe(true);
    expect(((await getSupplierHistory(f.db, { supplier_name: 'AWS', date_from: '2026-03-01', date_to: '2026-02-01' }).catch((e) => e)) as R).code).toBe('INVALID_INPUT');
    expect(((await getSupplierHistory(f.db, { supplier_name: 'AWS', limit: 999 })) as R).results.length).toBeLessThanOrEqual(50);
    expect(((await getSupplierHistory(f.db, { supplier_name: 'Apex Consulting' })) as R).verification_status).toBe('AMBIGUOUS');
    await expect(getSupplierHistory(f.db, {})).rejects.toMatchObject({ code: 'MISSING_INPUT' });
  });
});

describe('get_expense_categories / get_purchase_order', () => {
  it('lists 10 categories; REV flagged; filter by code', async () => {
    const all = (await getExpenseCategories(f.db, {})) as R; expect(all.result_count).toBe(10);
    const rev = (await getExpenseCategories(f.db, { category_code: 'REV' })) as R; expect(rev.results[0].requires_manual_review).toBe(true); expect(rev.results[0].approved_expenditure_category).toBe(false);
    expect(((await getExpenseCategories(f.db, { category_code: 'TRN' })) as R).results[0].category_name).toBe('Training & Development');
  });
  it('purchase orders by status/supplier/number; criteria required; statuses vary', async () => {
    expect(((await getPurchaseOrder(f.db, { po_number: 'po-2026-001' })) as R).results[0].supplier_name).toBe('AWS');
    expect(((await getPurchaseOrder(f.db, { supplier_name: 'AWS' })) as R).result_count).toBe(2);
    expect(new Set(((await getPurchaseOrder(f.db, { status: 'Open', limit: 20 })) as R).results.map((r: R) => r.status))).toEqual(new Set(['Open']));
    await expect(getPurchaseOrder(f.db, {})).rejects.toMatchObject({ code: 'MISSING_INPUT' });
  });
});

describe('get_expense_summary', () => {
  const recorded = (rows: string[]) => rows;
  it('MYR total reconciles with independently computed value (cents arithmetic), counts and statuses', async () => {
    const { parseCsv } = await import('../../src/utils/csv.js'); const { readFileSync } = await import('node:fs');
    const rows = parseCsv(readFileSync(new URL('../../data/Existing_Invoice_Register.csv', import.meta.url), 'utf8')).filter((r) => r.currency === 'MYR' && r.record_status === 'Recorded');
    const cents = rows.reduce((a, r) => a + Math.round(Number(r.amount) * 100), 0);
    const r = (await getExpenseSummary(f.db, {})) as R;
    expect(r.total_expenditure).toBe(`${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, '0')}`);
    expect(r.invoice_count).toBe(rows.length); expect(r.currency).toBe('MYR');
    expect(r.included_statuses).toEqual(['Recorded']); expect(r.excluded_statuses).toEqual(['Cancelled', 'Draft']);
    expect(r.excluded_invoices_by_status.map((x: R) => x.record_status)).toEqual(['Cancelled', 'Draft']);
    recorded([]);
  });
  it('currency filter is exact and never mixes; USD total = 3000.00', async () => {
    const r = (await getExpenseSummary(f.db, { currency: 'USD' })) as R; expect(r.total_expenditure).toBe('3000.00'); expect(r.invoice_count).toBe(1);
    expect(((await getExpenseSummary(f.db, {})) as R).other_currency_invoices_not_included[0].currency).toBe('USD');
  });
  it('decimal precision preserved (no float drift): UTL Jan-Feb', async () => {
    const r = (await getExpenseSummary(f.db, { category_code: 'UTL', date_from: '2026-01-01', date_to: '2026-02-28' })) as R;
    expect(r.total_expenditure).toBe('2625.90'); // 1250.00 + 1180.50 + 85.40 + 110.00
  });
  it('historical records are not expenditure; grouping by supplier/month; filters; errors', async () => {
    const all = (await getExpenseSummary(f.db, {})) as R; expect(all.data_source).toBe('Existing Invoice Register');
    expect(((await getExpenseSummary(f.db, { group_by: 'month' })) as R).groups.map((g: R) => g.key)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04']);
    expect(((await getExpenseSummary(f.db, { group_by: 'supplier', supplier_name: 'AWS' })) as R).groups).toHaveLength(1);
    await expect(getExpenseSummary(f.db, { supplier_name: 'Apex Consulting' })).rejects.toMatchObject({ code: 'SUPPLIER_AMBIGUOUS' });
    await expect(getExpenseSummary(f.db, { supplier_name: 'Nobody Ltd' })).rejects.toMatchObject({ code: 'SUPPLIER_NOT_FOUND' });
  });
});

describe('tool surface + error hygiene', () => {
  it('exactly seven read-only tools, no write/admin tools', () => {
    expect(TOOLS.map((t) => t.name).sort()).toEqual(['check_duplicate_invoice', 'get_expense_categories', 'get_expense_summary', 'get_purchase_order', 'get_supplier_details', 'get_supplier_history', 'search_historical_invoices']);
    expect(TOOLS.some((t) => /insert|update|delete|reset|seed|sql|admin|create|approve/i.test(t.name))).toBe(false);
  });
  it('unknown errors are masked; app errors keep safe code', () => {
    const p = errorPayload(new Error('connection to host db.secret.supabase.co user postgres password=hunter2 failed')) as R;
    expect(JSON.stringify(p)).not.toContain('hunter2'); expect(p.error_code).toBe('INTERNAL_ERROR');
    expect(toMcpResult(p, true).isError).toBe(true);
  });
});
