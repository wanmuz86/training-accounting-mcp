import { AppError } from '../utils/errors.js';
import type { SupplierDetailsArgs } from '../schemas/index.js';
import { blank, meta, publicSupplier, resolveFromDb, type ToolRun } from './_shared.js';

export const getSupplierDetails: ToolRun<SupplierDetailsArgs> = async (db, a) => {
  if (blank(a.supplier_name) && blank(a.supplier_id)) throw new AppError('MISSING_INPUT', 'Provide supplier_name or supplier_id.');
  const { md } = await meta(db);
  const { res } = await resolveFromDb(db, { name: a.supplier_name, id: a.supplier_id });
  const base = { status: 'success', data_source: 'Supplier Master', metadata: md };
  if (res.outcome === 'FOUND') return { ...base, verification_status: 'FOUND', matched_via: res.via, supplier: publicSupplier(res.supplier) };
  if (res.outcome === 'AMBIGUOUS') {
    return { ...base, verification_status: 'AMBIGUOUS', clarification_required: true, reason: res.reason, candidates: res.candidates.map(publicSupplier) };
  }
  return { ...base, verification_status: 'NOT_FOUND', supplier: null, message: 'No matching supplier in the supplier master. No identifier has been created.' };
};

export const supplierDetailsDescription =
  'Verify a supplier against the supplier master by name (normalised, with approved aliases such as "Amazon Web Services" for AWS) or by supplier_id. ' +
  'Returns verification_status FOUND, NOT_FOUND or AMBIGUOUS (with candidate suppliers; the user must clarify). Similar names are never auto-merged and identifiers are never invented. ' +
  'Requires supplier_name or supplier_id. Read-only.';
