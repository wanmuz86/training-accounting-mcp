# Deployment (Supabase + Vercel)

Nothing here has been executed. Do it in a **dedicated, synthetic-data-only** Supabase project, on a plan approved for organisational use. Do not reuse a project that holds real data.

1. **Create the Supabase project** (Dashboard → New project). Save the database password in a password manager. In *Project Settings → Data API*, disable the Data API (or leave the `training` schema unexposed) so the data is reachable only through Postgres roles.
2. **Local env.** `cp .env.example .env`. Set `ADMIN_DATABASE_URL` to the *session pooler* or direct connection string (port 5432, role `postgres`). Do **not** put this value on Vercel.
3. **Apply migrations.** `npm install`, then `npm run db:migrate` (creates schema `training`, tables, indexes, constraints, role `training_ro`, baseline metadata). Safe to re-run.
4. **Import the historical CSV and support data.** `npm run db:import` loads `data/Historical_Invoices_v1.csv` (100 records) plus the four synthetic CSVs. Idempotent (`ON CONFLICT DO NOTHING`). Check with `npm run training:status` (expect historical 100, suppliers 17, existing_invoices 21, purchase_orders 9, `hist_201_present:false`).
5. **Read-only runtime credentials.** In the SQL editor: `alter role training_ro with login password '<long random>';`. Verify: connect as `training_ro` and confirm `insert into training.suppliers ...` fails with *permission denied*. Build `DATABASE_URL` from the **transaction pooler** (port 6543); the pooler username is `training_ro.<project-ref>`. Keep `DATABASE_SSL=require`.
6. **Trainer credentials** stay only in your local `.env` (`ADMIN_DATABASE_URL`, `TRAINING_RESET_ALLOWED=false` until a reset is intended).
7. **Run locally.** `npm run dev` (loads `.env`); then `curl http://localhost:3000/api/health`.
8. **Import into Vercel.** Push the repo to your Git host; Vercel → Add New Project → import. Framework preset *Other*; Node 22.x. (Do not deploy to a personal account.)
9. **Environment variables (Production):** `TRAINING_MODE=true`, `DATABASE_URL` (read-only pooler URL), `DATABASE_SSL=require`, `MCP_AUTH_MODE`, `MCP_BEARER_TOKEN` (if bearer), `TRAINING_ALLOW_UNAUTHENTICATED` (only with trainer approval, see SECURITY.md), `MAX_REQUEST_SIZE`, `RATE_LIMIT_PER_MINUTE`, `NODE_ENV=production`. Not `ADMIN_DATABASE_URL`.
10. **Deploy and inspect.** Deploy; open `https://<project>.vercel.app/api/health`; check Vercel function logs contain no payloads.
11. **Test the deployed server.**
```bash
URL=https://<project>.vercel.app/api/mcp   # add -H "Authorization: Bearer $TOKEN" if bearer mode
H='-H content-type:application/json -H accept:application/json,text/event-stream'
curl -s $URL $H -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"0"}}}'
curl -s $URL $H -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'            # expect 7 tools
curl -s $URL $H -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"check_duplicate_invoice","arguments":{"supplier_name":"TNB","invoice_number":"TNB-2026-001"}}}'
```
Expect DUPLICATE for the last call. Then run the full golden list in TRAINER_GUIDE.md.
12. **Connect Claude Web.** Settings → Connectors → Add custom connector → name "BIPO Training Accounting", URL = endpoint. The web connector UI accepts no static bearer header, so use `MCP_AUTH_MODE=none` (explicit approval flag) for the classroom, or add OAuth (not implemented, see SECURITY.md). Org owners may need to enable custom connectors first. Verify the seven tools appear **before class** (acceptance criterion 16).
13. **Connect Claude Code.** `claude mcp add --transport http training-accounting <URL> --header "Authorization: Bearer <token>"` (omit header in open mode), then `/mcp` to confirm.
14. **Disable / remove.** Set `MCP_AUTH_MODE=bearer` with a fresh token (locks participants out) or delete the Vercel project; then pause/delete the Supabase project. See SECURITY.md shutdown list.

## Known deployment unknowns
- SDK/package versions are unverified ranges; first `npm install` may require adjusting them.
- `api/*.ts` is deployed by Vercel's Node builder with `"type":"module"` and `.js` import specifiers; this resolves TypeScript sources at build, but must be confirmed on the first deploy.
- Rate limiting is per function instance (see SECURITY.md).
