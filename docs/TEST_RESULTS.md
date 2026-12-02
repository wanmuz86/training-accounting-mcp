# Test Results (actual execution record)

Run date: 2026-12-02, build sandbox: Node v22.23.5, TypeScript 6.0.3 (global). **npm package installs were blocked**, so `vitest`, `zod`, `pg`, `@modelcontextprotocol/sdk`, ESLint could not be installed. Consequences are stated below; nothing here is extrapolated.

## How the executed tests were run
Test files use the Vitest API. To execute them without Vitest I ran them with `node --experimental-transform-types --test` through a throw-away shim (outside the repo) that maps `vitest` imports to `node:test`/`assert` and `.js` specifiers to `.ts`. **They must be re-run with real Vitest (`npm test`)**; the shim only proves the assertions hold.

| Suite | File | Executed | Passed | Failed | Skipped | Notes |
|---|---|---|---|---|---|---|
| Unit: CSV, import mapping (real 100-record CSV), normalisation, supplier resolution, ranking, config, auth/rate-limit helpers | `tests/unit/domain.test.ts` | 26 | 26 | 0 | 0 | via shim |
| Service-level: all 7 tool handlers (retrieval, supplier, duplicates, HIST-201 dynamic flow, history, categories, POs, summaries, error hygiene) against an **in-memory fake DB** | `tests/integration/tools.test.ts` | 31 | 31 | 0 | 0 | via shim; SQL text is NOT exercised |
| MCP protocol (SDK in-memory client: initialise, list 7 tools, call each, invalid args, DB failure, 100 concurrent calls) | `tests/mcp/protocol.test.ts` | 0 | – | – | – | **written, not executed** (needs the SDK) |
| PostgreSQL (read-only role rejects writes; unique constraint) | `tests/integration/postgres.test.ts` | 0 | – | – | 2 (auto-skip without `TEST_DATABASE_URL`) | **not executed** — no database available |

Also: `tsc` (strict) over `src/domain`, `src/utils`, `src/tools`, `src/database/repositories`, `src/config.ts`, `src/services/import-mapping.ts`, test helpers and unit tests: the only errors were `Cannot find module 'zod'` / `'vitest'` (packages absent). Not type-checked: `api/*`, `src/server.ts`, `src/database/client.ts`, `scripts/*`, `tests/mcp`. **ESLint: not run.**

## Load / concurrency
In-process only (fake DB, no network, no HTTP, no cloud): 20 simulated participants × 5 calls = 100 tool invocations, 0 failures, total 30 ms, p50 4.4 ms, p95 18.4 ms, max 18.7 ms. This says nothing about Vercel/Supabase latency, cold starts or pooler limits. **No cloud load test was executed.**

## Requirement coverage not yet evidenced
Real SQL (every statement in `src/database/repositories`, migrations, grants), read-only role enforcement, `scripts/*` against Postgres, the Streamable HTTP handler, authentication/rate-limit at the HTTP layer, Vercel deployment, Claude Web/Code connection.

## Acceptance criteria status
| # | Criterion | Status |
|---|---|---|
| 1 | Seven tools implemented | Done (code); asserted at handler level |
| 2–3 | Remote initialise / discovery | **Pending** (needs SDK install + deploy) |
| 4 | Lab 1 records imported | Mapping verified on the real CSV (100 rows); **DB import pending** |
| 5–9 | Retrieval, AWS→TRN, TNB duplicate, CLEAR, unknown supplier | Verified against fake DB; **re-verify on Postgres** |
| 10 | DB failure not misleading | Verified at handler level (fake failing DB) |
| 11–12 | HIST-201 insert/retrieve; reset | Logic verified with fake DB; **scripts not run against Postgres** |
| 13 | Read-only participant ops | Design + tool-surface test; **role enforcement untested** |
| 14 | Automated tests pass | **Partially**: 57 pass via shim; Vitest/MCP/PG suites pending |
| 15 | Deployment docs | Done (unverified steps flagged) |
| 16 | Claude Web verified | **Pending** |

---
## Update — continuation session (2026-12-02, evening)
**Package installs were still blocked** (npm registry returns 403 from both the cloud and device shells), so Phases 1, 2 (real tooling), 5 and 6 below were **not executed**. Nothing in the table above changed.

### Dataset verification (executed, Phase 3)
| Check | Result |
|---|---|
| `data/Historical_Invoices_v1.csv` byte-identical (`cmp`) to the Lab 1A skill's `Historical_Invoices.csv`; SHA-256 `f4fe778219d57388…585140`; 100 rows, all Approved, MYR | PASS |
| HIST-001…HIST-011 supplier / description / amount / category match the documented examples | PASS (11/11) |
| HIST-201 absent from baseline; no "Nusantara" supplier in history | PASS |
| Category codes UTL SUB TEC TRN CNS HRM MKT ADM TRV REV and names equal `Expense_Classification_Policy.md`; all history codes ⊂ categories | PASS |
| Separation: history → `historical_invoices`; supplier master → `suppliers`; register → `existing_invoices` (separate CSVs/tables; history ids `H-xxxx` never used by duplicate checks — tested) | PASS (design + tests) |
| Original CSV modified? | No (hash unchanged since copy) |
The Lab 1A policy file lists the categories under the same codes; the project file itself is a copy of the skill's file, not a file found in the project folder.

### Added, not yet executed
`npm run build` (= `tsc --noEmit`), `scripts/smoke-http.ts` (`npm run smoke:http`: real SDK client over Streamable HTTP — initialise, 7 tools, invalid input, injection text, 100 concurrent calls, 401 without token, GET not served), `scripts/verify-local.sh` (`npm run verify:local`: install → ls → typecheck → lint → build → test → migrate → import → status → Postgres tests, PASS/FAIL per step).

### Still unexecuted
Real Vitest run, real MCP SDK protocol tests, ESLint, full typecheck, dependency compatibility resolution and lockfile, all PostgreSQL tests and scripts, local HTTP server, auth behaviour at HTTP layer, Vercel deployment, Claude Web/Code connection.
