import { normaliseName, tokenise } from './normalise.js';

export interface SupplierRecord {
  supplier_code: string;
  supplier_name: string;
  normalised_name: string;
  aliases: string[];
  normalised_aliases: string[];
  supplier_type: string | null;
  country: string | null;
  status: string;
}

export type Resolution =
  | { outcome: 'FOUND'; supplier: SupplierRecord; via: 'code' | 'name' | 'alias' }
  | { outcome: 'NOT_FOUND' }
  | { outcome: 'AMBIGUOUS'; candidates: SupplierRecord[]; reason: string };

/**
 * Deterministic supplier resolution.
 *  1. supplier_id (code) exact match, case-insensitive.
 *  2. Exact normalised name or approved alias.  One hit -> FOUND, several -> AMBIGUOUS.
 *  3. Otherwise candidates whose significant tokens contain, or are contained by, the query tokens
 *     are reported as AMBIGUOUS. They are NEVER auto-accepted: similar names are not assumed to be the same legal entity.
 *  4. No candidates -> NOT_FOUND. Identifiers are never fabricated.
 */
export function resolveSupplier(
  suppliers: SupplierRecord[],
  q: { name?: string | null; id?: string | null },
): Resolution {
  const name = q.name?.trim() ? q.name : null;
  const id = q.id?.trim() ? q.id.trim().toUpperCase() : null;

  if (id) {
    const byId = suppliers.find((s) => s.supplier_code.toUpperCase() === id);
    if (!byId) return { outcome: 'NOT_FOUND' };
    if (name) {
      const byName = resolveByName(suppliers, name);
      if (byName.outcome !== 'FOUND' || byName.supplier.supplier_code !== byId.supplier_code) {
        return { outcome: 'AMBIGUOUS', candidates: [byId], reason: 'supplier_id and supplier_name do not identify the same supplier' };
      }
    }
    return { outcome: 'FOUND', supplier: byId, via: 'code' };
  }
  if (!name) return { outcome: 'NOT_FOUND' };
  return resolveByName(suppliers, name);
}

function resolveByName(suppliers: SupplierRecord[], name: string): Resolution {
  const n = normaliseName(name);
  const exact = suppliers.filter((s) => s.normalised_name === n || s.normalised_aliases.includes(n));
  if (exact.length === 1) {
    return { outcome: 'FOUND', supplier: exact[0], via: exact[0].normalised_name === n ? 'name' : 'alias' };
  }
  if (exact.length > 1) return { outcome: 'AMBIGUOUS', candidates: exact, reason: 'name or alias matches more than one supplier' };

  const qt = tokenise(name);
  if (qt.length === 0) return { outcome: 'NOT_FOUND' };
  const partial = suppliers.filter((s) =>
    [s.supplier_name, ...s.aliases].some((label) => {
      const lt = tokenise(label);
      if (lt.length === 0) return false;
      return qt.every((t) => lt.includes(t)) || lt.every((t) => qt.includes(t));
    }),
  );
  if (partial.length > 0) {
    return { outcome: 'AMBIGUOUS', candidates: partial, reason: 'no exact match; similar supplier names found - clarification required' };
  }
  return { outcome: 'NOT_FOUND' };
}

/** Normalised names under which a resolved supplier appears in historical text records. */
export function historicalNameSet(r: Resolution, rawQuery: string): string[] {
  if (r.outcome === 'FOUND') return [r.supplier.normalised_name, ...r.supplier.normalised_aliases];
  return [normaliseName(rawQuery)];
}
