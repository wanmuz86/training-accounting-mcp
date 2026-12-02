import { z } from 'zod';

export const EXPENDITURE_CODES = ['UTL', 'SUB', 'TEC', 'TRN', 'CNS', 'HRM', 'MKT', 'ADM', 'TRV'] as const;
export const ALL_CODES = [...EXPENDITURE_CODES, 'REV'] as const;

const text = (max: number) => z.string().trim().min(1).max(max);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d, 'Invalid calendar date');
const limit = (def: number, max: number) => z.number().int().min(1).max(max).default(def);

// Raw shapes (registered with the MCP SDK). "At least one criterion" rules are enforced in the tool handlers
// so the client receives a structured MISSING_INPUT error instead of a protocol error.
export const searchHistoricalInvoicesShape = {
  supplier: text(200).optional().describe('Supplier name or approved alias, e.g. "AWS".'),
  description: text(300).optional().describe('Service description keywords, e.g. "cloud certification training".'),
  category_code: z.enum(EXPENDITURE_CODES).optional().describe('Approved category code filter.'),
  limit: limit(5, 20).optional().describe('Max records (default 5, max 20).'),
};
export const getSupplierDetailsShape = {
  supplier_name: text(200).optional(),
  supplier_id: z.string().trim().regex(/^SUP-\d{3,}$/i, 'Expected format SUP-001').optional(),
};
export const checkDuplicateInvoiceShape = {
  supplier_name: text(200).optional(),
  supplier_id: z.string().trim().regex(/^SUP-\d{3,}$/i).optional(),
  invoice_number: z.string().max(100).optional().describe('Invoice number exactly as printed. Required.'),
};
export const getSupplierHistoryShape = {
  supplier_name: text(200).optional(),
  supplier_id: z.string().trim().regex(/^SUP-\d{3,}$/i).optional(),
  category_code: z.enum(EXPENDITURE_CODES).optional(),
  date_from: isoDate.optional(),
  date_to: isoDate.optional(),
  limit: limit(10, 50).optional(),
};
export const getExpenseCategoriesShape = {
  category_code: z.enum(ALL_CODES).optional(),
  active_only: z.boolean().optional(),
};
export const getPurchaseOrderShape = {
  po_number: text(50).optional(),
  supplier_name: text(200).optional(),
  status: z.enum(['Open', 'Closed', 'Cancelled', 'Pending Approval', 'Partially Received']).optional(),
  limit: limit(10, 20).optional(),
};
export const getExpenseSummaryShape = {
  date_from: isoDate.optional(),
  date_to: isoDate.optional(),
  category_code: z.enum(EXPENDITURE_CODES).optional(),
  supplier_name: text(200).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).optional().describe('ISO 4217 code, default MYR. Currencies are never mixed.'),
  group_by: z.enum(['category', 'supplier', 'month']).optional().describe('Default: category.'),
  limit: limit(20, 50).optional(),
};

/** Plain-TS argument types used by tool handlers (kept zod-free so handlers are unit-testable on their own). */
export type SearchArgs = { supplier?: string; description?: string; category_code?: string; limit?: number };
export type SupplierDetailsArgs = { supplier_name?: string; supplier_id?: string };
export type DuplicateArgs = { supplier_name?: string; supplier_id?: string; invoice_number?: string };
export type HistoryArgs = { supplier_name?: string; supplier_id?: string; category_code?: string; date_from?: string; date_to?: string; limit?: number };
export type CategoryArgs = { category_code?: string; active_only?: boolean };
export type PoArgs = { po_number?: string; supplier_name?: string; status?: string; limit?: number };
export type SummaryArgs = { date_from?: string; date_to?: string; category_code?: string; supplier_name?: string; currency?: string; group_by?: 'category' | 'supplier' | 'month'; limit?: number };
