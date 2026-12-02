#!/usr/bin/env bash
# One-shot local verification. Run from the project root on a machine with npm access.
# Prints a PASS/FAIL line per step. Needs .env (see .env.example) only for the DB steps.
set -u
step() { local n="$1"; shift; if "$@" >"/tmp/verify-$n.log" 2>&1; then echo "PASS  $n"; else echo "FAIL  $n  (see /tmp/verify-$n.log)"; FAILED=1; fi; }
FAILED=0
node -v | grep -q '^v22' || echo "WARN  Node is not 22.x (package.json engines)"
step install        npm install
step audit-peer     npm ls --all
step typecheck      npm run typecheck
step lint           npm run lint
step build          npm run build
step test           npm test
if [ -f .env ]; then
  set -a; . ./.env; set +a
  step db-migrate   npm run db:migrate
  step db-import    npm run db:import
  step status       npm run training:status
  TEST_DATABASE_URL="${ADMIN_DATABASE_URL:-}" TEST_RO_DATABASE_URL="${DATABASE_URL:-}" step pg-tests npm run test:integration
else
  echo "SKIP  database steps (.env missing)"
fi
echo; [ -f package-lock.json ] && echo "package-lock.json present: commit it" || echo "FAIL  package-lock.json missing"
exit $FAILED
