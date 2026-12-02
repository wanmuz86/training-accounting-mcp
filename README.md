# Training Accounting MCP Server

Read-only, synthetic accounting MCP server for the BIPO enterprise AI training (Lab 2B and later labs).
It exposes **structured business data**; it does not classify invoices. Claude and the participant's Invoice Classification Skill keep that job.

> **Status (2026-12-02):** code, schema, data, tests and docs are complete in this folder. Dependencies have **not** been installed, no lockfile exists, and nothing has been deployed or connected to Claude. See `docs/TEST_RESULTS.md` for exactly what was run.

## Architecture
```
Claude Web / Desktop / Code → HTTPS /api/mcp (Vercel function, stateless Streamable HTTP)
  → guards (bearer or approved-open mode, rate limit, body size)
  → MCP SDK server (7 read-only tools, zod-validated)
  → business query layer (src/tools, src/domain, src/database/repositories)
  → PostgreSQL schema `training` (Supabase) via read-only role `training_ro`
Trainer (local only): scripts/* → ADMIN_DATABASE_URL (separate credentials, never on Vercel)
```

## Stack
TypeScript · Node 22 · `@modelcontextprotocol/sdk` (Streamable HTTP, stateless, JSON responses) · zod · `pg` · PostgreSQL (Supabase) · Vercel functions · Vitest · ESLint. No AI/LLM dependency, no vector DB.

## Prerequisites
Node 22, npm, a Supabase project (dedicated, synthetic data only), a Vercel account. Package versions in `package.json` are caret ranges chosen from knowledge, **not** verified against the registry in the build environment: run `npm install`, run the tests, then commit `package-lock.json`.

## Quick start (local)
```bash
cp .env.example .env            # fill DATABASE_URL (read-only), ADMIN_DATABASE_URL, tokens
npm install && git add package-lock.json
npm run typecheck && npm run lint && npm test
set -a; . ./.env; set +a
npm run db:migrate              # schema + read-only role + seed metadata   (admin credentials)
npm run db:import               # loads data/*.csv (idempotent)
npm run training:status
npm run dev                     # serves http://localhost:3000/api/mcp
```

## Commands
| Command | Who | Purpose |
|---|---|---|
| `npm run db:migrate` / `db:import` | trainer | create schema, load baseline |
| `npm run training:status` | trainer | counts, dataset version, HIST-201 present? |
| `npm run training:insert-dynamic-record` | trainer | insert HIST-201 (idempotent) |
| `npm run training:reset` | trainer | restore baseline (needs `TRAINING_RESET_ALLOWED=true`, classroom env, `--confirm-reset`) |
| `npm test`, `typecheck`, `lint` | dev | quality gates |

## MCP endpoint
`POST /api/mcp` (proposed: `https://training-accounting-mcp.vercel.app/api/mcp` — **not deployed**). `GET /api/health` → `{"status":"ok"}`.

## Tools
`search_historical_invoices`, `get_supplier_details`, `check_duplicate_invoice`, `get_supplier_history`, `get_expense_categories`, `get_purchase_order`, `get_expense_summary` — details in `docs/MCP_TOOLS.md`.

## Data
`data/Historical_Invoices_v1.csv` is a byte-for-byte copy of `Historical_Invoices.csv` from the Lab 1A Invoice Classification skill (100 records, SHA-256 `f4fe7782…5140`). It was **not** found in the project folder under that name; confirm it is the intended v1 file. Supporting CSVs are synthetic. Docs: `docs/`.
