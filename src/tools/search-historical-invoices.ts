import { approvedHistorical } from '../database/repositories/index.js';
import { rankCandidates } from '../domain/scoring.js';
import { historicalNameSet } from '../domain/supplier-resolution.js';
import { AppError } from '../utils/errors.js';
import type { SearchArgs } from '../schemas/index.js';
import { blank, meta, resolveFromDb, type ToolRun } from './_shared.js';

export const searchHistoricalInvoices: ToolRun<SearchArgs> = async (db, a) => {
  if (blank(a.supplier) && blank(a.description) && blank(a.category_code)) {
    throw new AppError('MISSING_INPUT', 'Provide at least one of: supplier, description, category_code.');
  }
  const limit = Math.min(a.limit ?? 5, 20);
  const { m, md } = await meta(db);

  let supplierNames: string[] | null = null;
  let resolution: Record<string, unknown> | null = null;
  if (!blank(a.supplier)) {
    const { res } = await resolveFromDb(db, { name: a.supplier });
    supplierNames = historicalNameSet(res, a.supplier!);
    resolution = res.outcome === 'FOUND'
      ? { status: 'FOUND', supplier_id: res.supplier.supplier_code, matched_via: res.via }
      : res.outcome === 'AMBIGUOUS'
        ? { status: 'AMBIGUOUS', note: 'Exact text match used only; similar supplier names exist.', candidates: res.candidates.map((c) => c.supplier_name) }
        : { status: 'NOT_FOUND', note: 'Supplier not in master; exact historical supplier-name text match used.' };
  }

  // Candidates: all approved records (optionally category-filtered). Supplier restriction is applied in ranking so that
  // description-based cross-supplier examples are not lost when both supplier and description are given.
  const cands = await approvedHistorical(db, { category: a.category_code ?? null, supplierNames: blank(a.description) ? supplierNames : null });
  const ranked = rankCandidates(cands, { supplierNames, description: blank(a.description) ? null : a.description!, limit });

  return {
    status: 'success',
    results: ranked.map((r) => ({
      record_id: r.record_id, supplier: r.supplier, description: r.description, category_code: r.category_code,
      category_name: r.category_name, amount: r.amount, currency: r.currency, approval_status: r.approval_status,
      invoice_date: r.invoice_date, match_type: r.match_type, relevance_score: r.relevance_score,
    })),
    result_count: ranked.length,
    supplier_resolution: resolution,
    ranking_method: 'deterministic: 70*descriptionSimilarity + 25*supplierMatch; supplier-only=60; category-only=50',
    usage_note: 'Historical records are approved evidence only. They do not override the current approved classification policy and are not current invoices.',
    data_source: md.data_source, dataset_version: m.dataset_version, metadata: md,
  };
};

export const searchDescription =
  'Search APPROVED historical invoice classifications used as evidence for classifying a new invoice. ' +
  'Supports supplier (with approved aliases), description keywords, and category filters, returning deterministic relevance-ranked records ' +
  'with record IDs, category codes/names, amounts and currency. When a description is given, relevant service descriptions from OTHER suppliers ' +
  'are also returned, because a supplier can provide several categories (e.g. AWS hosting = TEC, AWS certification training = TRN). ' +
  'Requires at least one of supplier, description or category_code. An empty results list means no matching approved record - not an error. ' +
  'Historical records are evidence, never policy, and are NOT existing/payable invoices (use check_duplicate_invoice for that). Read-only.';
