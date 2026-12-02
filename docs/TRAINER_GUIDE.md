# Trainer Guide

## Preparation (day before)
1. Complete `docs/DEPLOYMENT.md` steps 1–13. 2. `npm run training:status` → historical 100, `hist_201_present:false`, `nds_in_supplier_master:false`, `nds_invoice_in_register:false`, dataset `v1`. 3. Run the golden tests below through Claude Web itself (criterion 16). 4. Decide the auth mode and record the approval to use open mode, if applicable.

## Import mapping (Lab 1A CSV → `historical_invoices`)
`record_id→historical_record_id`, `supplier→supplier_name`, `total→amount`, `subtotal`, `tax`, `invoice_number`, `invoice_date`, `description`, `currency`, `category_code`, `approval_status`, `classification_reason` unchanged. `approved_category` is not stored (names come from `expense_categories`; category codes validated). `data_source` = "Lab 1A Historical_Invoices (v1 baseline import)". `supplier_id` is linked only when the supplier name equals a master supplier's canonical name, otherwise NULL.

## Golden tests (prompt Claude to call the tool directly)
| Check | Call | Expected |
|---|---|---|
| Duplicate | `check_duplicate_invoice` TNB / TNB-2026-001 | DUPLICATE (INV-001) |
| Clear | AWS / AWS-NEW-999 | CLEAR |
| Cross-supplier | AWS / INV-1001 | CLEAR (number belongs to Syabas & Telekom Malaysia) |
| Unknown supplier | Nusantara Digital Solutions / NDS-2026-001 | NOT_CHECKED, supplier NOT_FOUND |
| Alias | `get_supplier_details` "Amazon Web Services" | FOUND SUP-003 |
| Ambiguous | `get_supplier_details` "Apex Consulting" | AMBIGUOUS, 2 candidates |
| Evidence | `search_historical_invoices` AWS + "cloud certification training" | TRN first |
| Evidence | Microsoft + "technical advisory services" / "Microsoft 365" | CNS / SUB |
| Multi-category | `get_supplier_history` AWS | TEC and TRN |
| Totals | `get_expense_summary` (MYR) | Recorded only; Cancelled/Draft excluded; USD invoice listed as not included |

## Dynamic HIST-201 demonstration
1. Participants classify NDS-2026-001 (Nusantara Digital Solutions, "Cloud infrastructure monitoring", RM4,500). `search_historical_invoices` with that supplier + description returns **no** Nusantara/HIST-201 record (similar Google Cloud/AWS examples may appear).
2. Trainer: `npm run training:insert-dynamic-record` (idempotent; changes only `historical_invoices` and metadata; dataset version becomes `v1+HIST-201`).
3. Participants repeat the same search: HIST-201 (TEC, `NDS-HIST-001`) ranks first as `supplier_and_description`. No redeploy, restart or Skill change. There is no server-side caching.
4. Confirm the register and supplier master are unchanged: `check_duplicate_invoice` for NDS-2026-001 is still NOT_CHECKED (supplier not in master); `npm run training:status` shows `nds_invoice_in_register:false`.
5. Reset: `export TRAINING_RESET_ALLOWED=true; npm run training:reset; unset TRAINING_RESET_ALLOWED` → baseline restored, dataset `v1`.

## Expected Lab 2B outcomes
TEC classification for NDS-2026-001 from policy scope; before insert "No relevant match" from this supplier; after insert cites HIST-201; the Skill continues to treat history as evidence only.

## Troubleshooting
`DATA_SOURCE_UNAVAILABLE`: check Supabase project paused, pooler URL/port 6543, `training_ro` password. 401: wrong/absent bearer. 429: rate limit — wait a minute. 503 "not configured": a required env var is missing/invalid (see Vercel logs; message is intentionally generic). Tools missing in Claude Web: remove and re-add the connector. Reset refused: read the listed reasons.

## Fallback
If the endpoint is down, run the labs with the bundled Lab 1A CSV in the Skill and demo tool outputs from `fixtures/golden-tests.json` while stating it is a recorded, not live, result.
