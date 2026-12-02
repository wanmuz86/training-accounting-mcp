/** Supplier / alias normalisation: Unicode NFKC, trim, collapse whitespace, case-fold. */
export function normaliseName(s: string): string {
  return s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Invoice number normalisation. ONLY case and surrounding whitespace are normalised.
 * Punctuation, internal characters and leading zeros are meaningful and preserved
 * (no explicit business rule authorises removing them).
 */
export function normaliseInvoiceNumber(s: string): string {
  return s.normalize('NFKC').trim().toUpperCase();
}

const STOP = new Set(['a', 'an', 'the', 'and', 'of', 'for', 'to', 'in', 'on', 'with', 'monthly', 'service', 'fee', 'invoice']);

/** Light deterministic stemming: drop one trailing "s" (not "ss"), then remove generic stop words. */
export function tokenise(s: string): string[] {
  const out: string[] = [];
  for (const raw of s.normalize('NFKC').toLowerCase().split(/[^a-z0-9]+/)) {
    if (!raw) continue;
    const t = raw.length > 3 && raw.endsWith('s') && !raw.endsWith('ss') ? raw.slice(0, -1) : raw;
    if (STOP.has(t)) continue;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}
