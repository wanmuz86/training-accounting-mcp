# MCP Tools

All tools are read-only (`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`). These annotations are descriptive; real enforcement is the `training_ro` database role (SELECT only).

Every response is also returned as MCP `structuredContent` and as JSON text. Success carries `status: "success"` plus `metadata {data_source, dataset_version, retrieved_at}`. Errors: `isError: true` and `{status:"error", error_code, message}`.

| error_code | Meaning |
|---|---|
| MISSING_INPUT | mandatory criterion absent (tool-level check) |
| INVALID_INPUT | e.g. `date_from` after `date_to` |
| SUPPLIER_NOT_FOUND / SUPPLIER_AMBIGUOUS | supplier filter could not be resolved (`get_expense_summary`) |
| DATA_SOURCE_UNAVAILABLE | database unreachable/timeout — never converted to an empty or CLEAR result |
| INTERNAL_ERROR | anything else; message is generic, no internals |

Schema-level violations (wrong type, unknown enum value, limit above the maximum, over-length text) are rejected by the SDK with an MCP invalid-params error before the tool runs. No-match is **not** an error.

## 1. search_historical_invoices
Input: `supplier?` (≤200), `description?` (≤300), `category_code?` (UTL SUB TEC TRN CNS HRM MKT ADM TRV), `limit?` (1–20, default 5). At least one of supplier/description/category_code.
Output: `results[{record_id, supplier, description, category_code, category_name, amount, currency, approval_status, invoice_date, match_type, relevance_score}]`, `result_count`, `supplier_resolution`, `ranking_method`, `data_source`, `dataset_version`, `metadata`.
**Ranking (deterministic, integer 0–95):** description given → `70 × descSim + 25 × supplierMatch`; supplier only → 60; category only → 50. `descSim` = 1 for identical normalised text, else `0.8×coverage + 0.2×precision` over stemmed tokens (trailing "s" removed; stop words a/an/the/and/of/for/to/in/on/with/monthly/service/fee/invoice dropped). Rows with zero description overlap are dropped when a description is given, so supplier identity alone never outranks a relevant description, and other suppliers' relevant records are returned. Ties: score ↓, invoice_date ↓, record_id ↑. Supplier aliases are expanded (e.g. "Amazon Web Services" → AWS); an unknown supplier falls back to exact name text match (needed for HIST-201). Only `Approved` records.
Example: `{"supplier":"AWS","description":"cloud certification training"}` → AWS "Cloud certification training" (TRN) first.
Limitations: scoring is lexical (no synonyms); up to 5 000 candidate rows are scanned in memory.

## 2. get_supplier_details
Input: `supplier_name?`, `supplier_id?` (`SUP-###`); at least one. Output `verification_status` FOUND (+`supplier{supplier_id, supplier_name, aliases, status, supplier_type, country}`), NOT_FOUND (`supplier:null`), AMBIGUOUS (`candidates`, `clarification_required:true`). Exact normalised name or alias → FOUND. Otherwise any supplier whose significant tokens contain / are contained in the query is reported as AMBIGUOUS (never auto-accepted), e.g. "Apex Consulting" (two entities), "Google". Conflicting id+name → AMBIGUOUS. Identifiers are never fabricated; Nusantara Digital Solutions is deliberately NOT_FOUND.

## 3. check_duplicate_invoice
Input: `invoice_number` (required), `supplier_name?` / `supplier_id?` (one required). Output `duplicate_status`: DUPLICATE (+`matched_record`), CLEAR, NOT_CHECKED (+`reason`). Normalisation: trim + upper-case only; punctuation and leading zeros preserved (`AWS-0042` ≠ `AWS-42`). Matching key = resolved supplier + normalised number against `existing_invoices` only (any record_status, incl. Cancelled, because a number cannot be reused). CLEAR only after a successful search with a resolved supplier. Missing number / unresolved or ambiguous supplier → NOT_CHECKED. DB failure → `DATA_SOURCE_UNAVAILABLE` error. Historical records are never consulted.
Golden: TNB + `TNB-2026-001` → DUPLICATE (INV-001); AWS + `AWS-NEW-999` → CLEAR; AWS + `INV-1001` → CLEAR (number exists for Syabas and Telekom Malaysia only).

## 4. get_supplier_history
Input: `supplier_name?`/`supplier_id?` (one required), `category_code?`, `date_from?`, `date_to?` (YYYY-MM-DD), `limit?` (1–50, default 10). Output `results`, `result_count`, `category_distribution[{category_code, category_name, record_count}]` (over all matches), `distinct_categories`. Suppliers absent from the master still return exact-name historical records (`verification_status: NOT_FOUND_IN_MASTER`). Ambiguous names → AMBIGUOUS candidates.

## 5. get_expense_categories
Input: `category_code?` (incl. REV), `active_only?`. Output `results[{category_code, category_name, description, is_active, requires_manual_review, approved_expenditure_category}]`. REV: `requires_manual_review:true`, `approved_expenditure_category:false`.

## 6. get_purchase_order
Input: `po_number?`, `supplier_name?`, `status?` (Open, Closed, Cancelled, Pending Approval, Partially Received), `limit?` (1–20, default 10); at least one of the first three. Output rows with `po_number, supplier_id, supplier_name, description, amount (decimal string), currency, issue_date, status`. Unknown supplier → empty results with `verification_status: NOT_FOUND`; ambiguous → AMBIGUOUS.

## 7. get_expense_summary
Input: `date_from?`, `date_to?`, `category_code?`, `supplier_name?`, `currency?` (default MYR), `group_by?` (category|supplier|month, default category), `limit?` (1–50, default 20).
Output: `total_expenditure` (decimal string from PostgreSQL NUMERIC), `invoice_count`, `groups[{key,label,total,invoice_count}]`, `groups_truncated`, `reporting_period`, `currency`, `included_statuses ["Recorded"]`, `excluded_statuses ["Cancelled","Draft"]`, `excluded_invoices_by_status`, `other_currency_invoices_not_included`, `basis`, `data_source`. Source is **only** the existing invoice register; historical examples are never summed; currencies are never converted.
