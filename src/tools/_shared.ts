import type { Db } from '../database/types.js';
import { getMetadata, listSuppliers } from '../database/repositories/index.js';
import { metadata, type Payload } from '../utils/response.js';
import { AppError } from '../utils/errors.js';
import { resolveSupplier, type Resolution, type SupplierRecord } from '../domain/supplier-resolution.js';

export type ToolRun<A> = (db: Db, args: A) => Promise<Payload>;

export const blank = (s: string | undefined | null) => s === undefined || s === null || s.trim() === '';

export async function meta(db: Db) {
  const m = await getMetadata(db); // read on every call: no caching, so trainer inserts are visible immediately
  return { m, md: metadata(m.dataset_version) };
}

export function publicSupplier(s: SupplierRecord) {
  return { supplier_id: s.supplier_code, supplier_name: s.supplier_name, aliases: s.aliases, status: s.status, supplier_type: s.supplier_type, country: s.country };
}

export async function resolveFromDb(db: Db, q: { name?: string; id?: string }): Promise<{ res: Resolution; all: SupplierRecord[] }> {
  const all = await listSuppliers(db);
  return { res: resolveSupplier(all, { name: q.name, id: q.id }), all };
}

export function dateRange(from?: string, to?: string) {
  if (from && to && from > to) throw new AppError('INVALID_INPUT', 'date_from must not be after date_to');
}
