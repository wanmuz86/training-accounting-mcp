-- Convenience entry point for psql:  psql "$ADMIN_DATABASE_URL" -f database/schema.sql
\i database/migrations/001_initial_schema.sql
\i database/migrations/002_readonly_role.sql
\i database/seed.sql
