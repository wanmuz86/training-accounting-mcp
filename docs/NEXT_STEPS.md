# Exact next steps (run on your own machine, in `training-accounting-mcp/`)

## A. Dependencies, quality gates, lockfile (Phases 1–2)
```bash
node -v            # must be v22.x
npm install        # creates package-lock.json
npm ls --all       # look for ERESOLVE / unmet peer warnings (zod vs @modelcontextprotocol/sdk is the likeliest)
npm run typecheck && npm run lint && npm run build && npm test
git add package-lock.json
```
If `npm install` reports a peer conflict, keep `zod` within the range the installed SDK declares (`npm view @modelcontextprotocol/sdk peerDependencies`) and re-run. If `registerTool` / `StreamableHTTPServerTransport` imports fail, pin the SDK to the newest 1.x that exports them. `tests/mcp/protocol.test.ts` already uses the real SDK client with an in-memory transport. Tell me the exact output of any failure and I will fix it.

## B. Supabase (Phase 4) — you create the resources
1. supabase.com → New project (organisation-approved plan; name `training-accounting`; save the DB password). Settings → Data API: turn the Data API off.
2. Project → Connect → copy (a) **Session pooler** string (port 5432) → `ADMIN_DATABASE_URL`, with `postgres.<ref>` user; (b) **Transaction pooler** host/port 6543 → used for `DATABASE_URL` below.
3. `cp .env.example .env`; set `ADMIN_DATABASE_URL`, `TRAINING_ENVIRONMENT=classroom`, `TRAINING_MODE=true`, `MCP_AUTH_MODE=bearer`, `MCP_BEARER_TOKEN=$(openssl rand -hex 24)`. Leave `DATABASE_URL` empty until step 6.
4. `set -a; . ./.env; set +a; npm run db:migrate && npm run db:import && npm run training:status` (expect historical 100, suppliers 17, existing_invoices 21, purchase_orders 9, hist_201_present false).
5. Supabase SQL editor: `alter role training_ro with login password '<generate a long random string>';`
6. `DATABASE_URL=postgresql://training_ro.<ref>:<that password>@<transaction-pooler-host>:6543/postgres` into `.env` (URL-encode special characters). `ADMIN_DATABASE_URL` is never added to Vercel.

## C. Real database tests (Phase 5)
```bash
set -a; . ./.env; set +a
TEST_DATABASE_URL="$ADMIN_DATABASE_URL" TEST_RO_DATABASE_URL="$DATABASE_URL" npm run test:integration
npm run training:insert-dynamic-record && npm run training:status   # hist_201_present true, dataset v1+HIST-201
TRAINING_RESET_ALLOWED=true npm run training:reset                   # back to baseline
```
Note: the current Postgres tests cover only role permissions and the unique constraint. SQL for search, duplicates, summaries and the dynamic flow is exercised by `smoke:http` below; I will add Postgres-backed equivalents of the fake-DB tests once you have real output to share.

## D. Local HTTP + real MCP client (Phase 6)
```bash
npm run dev                            # terminal 1: local server on http://localhost:3000 (no Vercel login needed)
MCP_URL=http://localhost:3000/api/mcp MCP_TOKEN="$MCP_BEARER_TOKEN" npm run smoke:http   # terminal 2
npx @modelcontextprotocol/inspector    # optional manual check: Streamable HTTP, URL above, header Authorization: Bearer …
```
Database-failure check: stop with a wrong `DATABASE_URL` password and call any tool → `DATA_SOURCE_UNAVAILABLE`, never empty/CLEAR.

## E. Vercel (Phase 7) — only after A–D pass, and only with your approval
See `docs/DEPLOYMENT.md` steps 8–13. Configured as: Node 22, `api/mcp.ts` (stateless `StreamableHTTPServerTransport`, `sessionIdGenerator: undefined`, `enableJsonResponse: true` → `application/json` replies, POST only), `api/health.ts`, `maxDuration` 15 s, DB pool `max:1` via the transaction pooler, no filesystem writes at runtime (CSVs are read only by local trainer scripts). Unverified until first deploy: that Vercel's Node builder accepts the `.js`-suffixed TypeScript imports under `"type":"module"`.

## F. Open Claude Web classroom mode (Phase 8)
Vercel env: `TRAINING_MODE=true`, `MCP_AUTH_MODE=none`, `TRAINING_ALLOW_UNAUTHENTICATED=true`, `RATE_LIMIT_PER_MINUTE=60`. Already enforced in code: the server refuses to start in `none` mode without the explicit flag; only 7 read-only tools exist; DB role is SELECT-only; limits/validation; no admin tools. Treat the URL as public. Shutdown: set `MCP_AUTH_MODE=bearer` with a new token (or delete the Vercel project), `alter role training_ro nologin;`, pause/delete Supabase.
