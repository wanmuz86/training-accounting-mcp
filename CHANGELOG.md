# Changelog

## 1.0.0 — 2026-12-02 (initial build, not yet deployed)
- Seven read-only MCP tools, stateless Streamable HTTP endpoint (`/api/mcp`), liveness endpoint (`/api/health`).
- PostgreSQL schema (`training`), idempotent migrations, least-privilege `training_ro` role.
- Baseline import of the Lab 1A historical dataset (100 approved records) + synthetic supporting data.
- Trainer-only scripts: status, insert HIST-201, guarded reset.
- Status: dependencies NOT installed, no lockfile, nothing deployed. See docs/TEST_RESULTS.md for what was and was not run.
