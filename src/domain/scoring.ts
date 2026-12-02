import { normaliseName, tokenise } from './normalise.js';

export interface HistCandidate {
  record_id: string;
  supplier: string;
  description: string;
  category_code: string;
  category_name: string;
  amount: number;
  currency: string;
  approval_status: string;
  invoice_date: string | null;
}
export type MatchType = 'supplier_and_description' | 'description' | 'supplier' | 'category';
export interface Ranked extends HistCandidate { match_type: MatchType; relevance_score: number }

/**
 * Deterministic relevance score (integer 0-95):
 *   description given : 70 * descSim + 25 * supplierMatch      (descSim must be > 0 or the row is dropped)
 *   supplier only     : 60
 *   category only     : 50
 * descSim = 1 for an exact (normalised) description match, else 0.8*coverage + 0.2*precision where
 *   coverage = |Q ∩ R| / |Q|, precision = |Q ∩ R| / |R| over stemmed, stop-word-free tokens.
 * Supplier identity alone never outranks a relevant service description.
 * Ties: score desc, invoice_date desc (nulls last), record_id asc.
 */
export function rankCandidates(
  cands: HistCandidate[],
  q: { supplierNames: string[] | null; description: string | null; limit: number },
): Ranked[] {
  const qTokens = q.description ? tokenise(q.description) : [];
  const qNorm = q.description ? normaliseName(q.description) : '';
  const hasDesc = qTokens.length > 0;
  const out: Ranked[] = [];

  for (const c of cands) {
    const supplierMatch = q.supplierNames ? q.supplierNames.includes(normaliseName(c.supplier)) : false;
    if (q.supplierNames && !hasDesc && !supplierMatch) continue;

    let descSim = 0;
    if (hasDesc) {
      if (normaliseName(c.description) === qNorm) descSim = 1;
      else {
        const rt = tokenise(c.description);
        const inter = qTokens.filter((t) => rt.includes(t)).length;
        if (inter > 0) descSim = 0.8 * (inter / qTokens.length) + 0.2 * (inter / rt.length);
      }
      if (descSim === 0) continue;
    }

    let score: number; let match: MatchType;
    if (hasDesc) {
      score = Math.round(70 * descSim + (supplierMatch ? 25 : 0));
      match = supplierMatch ? 'supplier_and_description' : 'description';
    } else if (q.supplierNames) { score = 60; match = 'supplier'; }
    else { score = 50; match = 'category'; }
    out.push({ ...c, match_type: match, relevance_score: score });
  }

  out.sort((a, b) =>
    b.relevance_score - a.relevance_score ||
    (b.invoice_date ?? '').localeCompare(a.invoice_date ?? '') ||
    a.record_id.localeCompare(b.record_id));
  return out.slice(0, q.limit);
}
