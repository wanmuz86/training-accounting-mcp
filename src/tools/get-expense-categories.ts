import { listCategories } from '../database/repositories/index.js';
import type { CategoryArgs } from '../schemas/index.js';
import { meta, type ToolRun } from './_shared.js';

export const getExpenseCategories: ToolRun<CategoryArgs> = async (db, a) => {
  const { m, md } = await meta(db);
  const rows = await listCategories(db, { code: a.category_code ?? null, activeOnly: a.active_only ?? false });
  return {
    status: 'success',
    results: rows.map((r) => ({ ...r, approved_expenditure_category: !r.requires_manual_review })),
    result_count: rows.length,
    policy_note: 'Categories reflect the approved training classification policy v1.0. REV is a review classification, not an approved expenditure category. Historical examples never override this policy.',
    data_source: md.data_source, dataset_version: m.dataset_version, metadata: md,
  };
};
export const categoriesDescription =
  'List the approved expense classification categories (codes, names, scope descriptions, active flag and manual-review indicator). ' +
  'UTL, SUB, TEC, TRN, CNS, HRM, MKT, ADM, TRV are expenditure categories; REV means manual review. Read-only reference data; it cannot change policy.';
