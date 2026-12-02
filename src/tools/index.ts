import type { z } from 'zod';
import * as S from '../schemas/index.js';
import { searchHistoricalInvoices, searchDescription } from './search-historical-invoices.js';
import { getSupplierDetails, supplierDetailsDescription } from './get-supplier-details.js';
import { checkDuplicateInvoice, duplicateDescription } from './check-duplicate-invoice.js';
import { getSupplierHistory, historyDescription } from './get-supplier-history.js';
import { getExpenseCategories, categoriesDescription } from './get-expense-categories.js';
import { getPurchaseOrder, poDescription } from './get-purchase-order.js';
import { getExpenseSummary, summaryDescription } from './get-expense-summary.js';
import type { Db } from '../database/types.js';
import type { Payload } from '../utils/response.js';

export interface ToolDef {
  name: string; title: string; description: string;
  shape: z.ZodRawShape;
  run: (db: Db, args: never) => Promise<Payload>;
}

const t = <A>(name: string, title: string, description: string, shape: z.ZodRawShape, run: (db: Db, a: A) => Promise<Payload>): ToolDef =>
  ({ name, title, description, shape, run: run as ToolDef['run'] });

export const TOOLS: ToolDef[] = [
  t<S.SearchArgs>('search_historical_invoices', 'Search historical invoice classifications', searchDescription, S.searchHistoricalInvoicesShape, searchHistoricalInvoices),
  t<S.SupplierDetailsArgs>('get_supplier_details', 'Get supplier details', supplierDetailsDescription, S.getSupplierDetailsShape, getSupplierDetails),
  t<S.DuplicateArgs>('check_duplicate_invoice', 'Check duplicate invoice', duplicateDescription, S.checkDuplicateInvoiceShape, checkDuplicateInvoice),
  t<S.HistoryArgs>('get_supplier_history', 'Get supplier classification history', historyDescription, S.getSupplierHistoryShape, getSupplierHistory),
  t<S.CategoryArgs>('get_expense_categories', 'Get expense categories', categoriesDescription, S.getExpenseCategoriesShape, getExpenseCategories),
  t<S.PoArgs>('get_purchase_order', 'Get purchase orders', poDescription, S.getPurchaseOrderShape, getPurchaseOrder),
  t<S.SummaryArgs>('get_expense_summary', 'Get expense summary', summaryDescription, S.getExpenseSummaryShape, getExpenseSummary),
];
