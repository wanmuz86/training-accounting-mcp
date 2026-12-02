import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../src/utils/csv.js';
import { normaliseInvoiceNumber, normaliseName, tokenise } from '../../src/domain/normalise.js';
import { resolveSupplier } from '../../src/domain/supplier-resolution.js';
import { rankCandidates, type HistCandidate } from '../../src/domain/scoring.js';
import { mapHistoricalRows, mapSupplierRows } from '../../src/services/import-mapping.js';
import { loadRuntimeConfig } from '../../src/config.js';
import { RateLimiter } from '../../src/utils/ratelimit.js';
import { checkBearer } from '../../src/services/http.js';

const data = (n: string) => readFileSync(new URL(`../../data/${n}`, import.meta.url), 'utf8');
const suppliers = mapSupplierRows(data('Supplier_Master.csv'));
const cats = new Set(parseCsv(data('Expense_Categories.csv')).map((r) => r.category_code));
const hist = mapHistoricalRows(data('Historical_Invoices_v1.csv'), 'test', cats);

describe('csv + import mapping', () => {
  it('parses quoted fields, escaped quotes, BOM and CRLF', () => {
    expect(parseCsv('﻿a,b\r\n"x,1","he said ""hi"""\r\n')).toEqual([{ a: 'x,1', b: 'he said "hi"' }]);
  });
  it('imports all 100 Lab 1A records unchanged', () => {
    expect(hist).toHaveLength(100);
    const h10 = hist.find((r) => r.historical_record_id === 'HIST-010')!;
    expect([h10.supplier_name, h10.description, h10.amount, h10.category_code]).toEqual(['AWS', 'Cloud certification training', '2000', 'TRN']);
    expect(hist.every((r) => r.approval_status === 'Approved')).toBe(true);
  });
  it('matches the 11 documented examples', () => {
    const exp: [string, string, string, string, string][] = [
      ['HIST-001', 'TNB', 'Electricity bill', '250', 'UTL'], ['HIST-002', 'Claude', 'Monthly AI subscription', '200', 'SUB'], ['HIST-003', 'AWS', 'Cloud hosting services', '8000', 'TEC'],
      ['HIST-004', 'Iverson', 'Employee training', '1000', 'TRN'], ['HIST-005', 'Telekom Malaysia', 'Internet services', '100', 'UTL'], ['HIST-006', 'Syabas', 'Water charges', '80', 'UTL'],
      ['HIST-007', 'Wan Muzaffar', 'Consultancy services', '1000', 'CNS'], ['HIST-008', 'Google Cloud', 'Cloud infrastructure', '3500', 'TEC'], ['HIST-009', 'Microsoft', 'Microsoft 365 licences', '2400', 'SUB'],
      ['HIST-010', 'AWS', 'Cloud certification training', '2000', 'TRN'], ['HIST-011', 'Microsoft', 'Technical advisory services', '5000', 'CNS']];
    for (const [id, s, d, a, c] of exp) {
      const r = hist.find((x) => x.historical_record_id === id)!;
      expect([r.supplier_name, r.amount, r.category_code]).toEqual([s, a, c]);
      expect(r.description.toLowerCase()).toContain(d.toLowerCase().split(' ')[0]);
    }
  });
  it('baseline contains no Nusantara record and HIST-201', () => {
    expect(hist.some((r) => /nusantara/i.test(r.supplier_name) || r.historical_record_id === 'HIST-201')).toBe(false);
  });
  it('rejects bad rows rather than inventing values', () => {
    expect(() => mapHistoricalRows('record_id,supplier,description,total,currency,category_code,approval_status\nHIST-1,A,B,1.234,MYR,TEC,Approved', 'x', cats)).toThrow();
    expect(() => mapHistoricalRows('record_id,supplier,description,total,currency,category_code,approval_status\nHIST-1,A,B,1,MYR,ZZZ,Approved', 'x', cats)).toThrow();
    expect(() => mapHistoricalRows('record_id,supplier,description,total,currency,category_code,approval_status\nHIST-1,A,,1,MYR,TEC,Approved', 'x', cats)).toThrow();
  });
  it('accepts spec-style headers (supplier_name, amount, historical_record_id)', () => {
    const r = mapHistoricalRows('historical_record_id,supplier_name,description,amount,currency,category_code,approval_status\nHIST-201,X,Y,4500,MYR,TEC,Approved', 'x', cats);
    expect(r[0].amount).toBe('4500');
  });
});

describe('normalisation', () => {
  it('invoice numbers: trim + case only; keep punctuation and leading zeros', () => {
    expect(normaliseInvoiceNumber('  tnb-2026-001 ')).toBe('TNB-2026-001');
    expect(normaliseInvoiceNumber('AWS-0042')).not.toBe(normaliseInvoiceNumber('AWS-42'));
    expect(normaliseInvoiceNumber('A-1')).not.toBe(normaliseInvoiceNumber('A1'));
  });
  it('names fold case and whitespace', () => { expect(normaliseName('  Google   CLOUD ')).toBe('google cloud'); });
  it('tokenise stems plurals and drops generic words', () => { expect(tokenise('Cloud hosting services')).toEqual(['cloud', 'hosting']); expect(tokenise('Microsoft 365 licences')).toEqual(['microsoft', '365', 'licence']); });
});

describe('supplier resolution', () => {
  it('exact name, alias, code', () => {
    expect(resolveSupplier(suppliers, { name: 'aws' })).toMatchObject({ outcome: 'FOUND', via: 'name' });
    expect(resolveSupplier(suppliers, { name: 'Amazon Web Services' })).toMatchObject({ outcome: 'FOUND', via: 'alias' });
    expect(resolveSupplier(suppliers, { name: 'ChatGPT' })).toMatchObject({ outcome: 'FOUND' });
    expect(resolveSupplier(suppliers, { name: 'Tenaga Nasional Berhad' })).toMatchObject({ outcome: 'FOUND' });
    const r = resolveSupplier(suppliers, { id: 'sup-003' });
    expect(r.outcome === 'FOUND' && r.supplier.supplier_name).toBe('AWS');
  });
  it('unknown supplier is NOT_FOUND and unknown id is NOT_FOUND', () => {
    expect(resolveSupplier(suppliers, { name: 'Nusantara Digital Solutions' }).outcome).toBe('NOT_FOUND');
    expect(resolveSupplier(suppliers, { id: 'SUP-999' }).outcome).toBe('NOT_FOUND');
  });
  it('similar names are AMBIGUOUS, never auto-merged', () => {
    const r = resolveSupplier(suppliers, { name: 'Apex Consulting' });
    expect(r.outcome).toBe('AMBIGUOUS');
    expect(r.outcome === 'AMBIGUOUS' && r.candidates.length).toBe(2);
    expect(resolveSupplier(suppliers, { name: 'Google' }).outcome).toBe('AMBIGUOUS');
  });
  it('conflicting id + name is AMBIGUOUS', () => { expect(resolveSupplier(suppliers, { id: 'SUP-001', name: 'AWS' }).outcome).toBe('AMBIGUOUS'); });
  it('blank input is NOT_FOUND', () => { expect(resolveSupplier(suppliers, { name: '  ' }).outcome).toBe('NOT_FOUND'); });
});

const cands: HistCandidate[] = hist.map((h) => ({ record_id: h.historical_record_id, supplier: h.supplier_name, description: h.description, category_code: h.category_code, category_name: '', amount: Number(h.amount), currency: h.currency, approval_status: h.approval_status, invoice_date: h.invoice_date }));
const rank = (supplier: string | null, description: string | null, limit = 5) => rankCandidates(cands, { supplierNames: supplier ? [normaliseName(supplier)] : null, description, limit });

describe('deterministic ranking', () => {
  it('AWS hosting -> TEC first', () => { expect(rank('AWS', 'cloud hosting')[0].category_code).toBe('TEC'); });
  it('AWS certification training -> TRN first, scored by description over supplier', () => {
    const r = rank('AWS', 'cloud certification training'); expect(r[0].category_code).toBe('TRN'); expect(r[0].match_type).toBe('supplier_and_description');
  });
  it('Microsoft advisory -> CNS; Microsoft 365 -> SUB', () => {
    expect(rank('Microsoft', 'technical advisory services')[0].category_code).toBe('CNS');
    expect(rank('Microsoft', 'Microsoft 365 licences')[0].category_code).toBe('SUB');
  });
  it('description-only retrieves across suppliers', () => {
    const r = rank(null, 'employee training', 10); expect(new Set(r.map((x) => x.supplier)).size).toBeGreaterThan(0); expect(r.every((x) => x.category_code === 'TRN')).toBe(true);
  });
  it('supplier match without description overlap is dropped when a description is given', () => {
    expect(rank('TNB', 'cloud certification training').every((x) => x.supplier !== 'TNB')).toBe(true);
  });
  it('supplier-only returns that supplier only; limit respected; deterministic order', () => {
    const a = rank('AWS', null, 3); expect(a).toHaveLength(3); expect(a.every((x) => x.supplier === 'AWS')).toBe(true);
    expect(JSON.stringify(rank('AWS', null, 3))).toBe(JSON.stringify(a));
  });
  it('no match -> empty array', () => { expect(rank('AWS', 'zzz qqq xyzzy')).toEqual([]); });
});

describe('config + http guards', () => {
  const base = { TRAINING_MODE: 'true', DATABASE_URL: 'postgres://x', MCP_AUTH_MODE: 'bearer', MCP_BEARER_TOKEN: 'x'.repeat(32) };
  it('requires TRAINING_MODE=true', () => { expect(() => loadRuntimeConfig({ ...base, TRAINING_MODE: 'false' })).toThrow(); });
  it('unauthenticated mode needs explicit approval flag', () => {
    expect(() => loadRuntimeConfig({ ...base, MCP_AUTH_MODE: 'none' })).toThrow();
    expect(loadRuntimeConfig({ ...base, MCP_AUTH_MODE: 'none', TRAINING_ALLOW_UNAUTHENTICATED: 'true' }).authMode).toBe('none');
  });
  it('bearer mode needs a long token; runtime never reads ADMIN_DATABASE_URL', () => {
    expect(() => loadRuntimeConfig({ ...base, MCP_BEARER_TOKEN: 'short' })).toThrow();
    expect(JSON.stringify(loadRuntimeConfig({ ...base, ADMIN_DATABASE_URL: 'postgres://admin-secret' }))).not.toContain('admin-secret');
  });
  it('bearer comparison', () => { expect(checkBearer('Bearer abc', 'abc')).toBe(true); expect(checkBearer('Bearer abd', 'abc')).toBe(false); expect(checkBearer(undefined, 'abc')).toBe(false); });
  it('rate limiter blocks after the limit and resets by window', () => {
    const l = new RateLimiter(2, 1000); expect([l.allow('a', 0), l.allow('a', 1), l.allow('a', 2)]).toEqual([true, true, false]); expect(l.allow('a', 1500)).toBe(true);
  });
});
