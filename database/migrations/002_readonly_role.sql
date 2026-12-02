-- 002_readonly_role.sql : least-privilege MCP runtime identity (SELECT only).
-- The role is created WITHOUT a password. Set it out-of-band (see docs/DEPLOYMENT.md):
--   alter role training_ro with login password '<generated secret>';
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'training_ro') then
    create role training_ro nologin nosuperuser nocreatedb nocreaterole nobypassrls;
  end if;
end $$;

revoke all on schema training from public;
grant usage on schema training to training_ro;
revoke all on all tables in schema training from training_ro;
grant select on training.suppliers, training.expense_categories, training.historical_invoices,
                training.existing_invoices, training.purchase_orders, training.training_metadata
  to training_ro;

alter role training_ro set statement_timeout = '5s';
alter role training_ro set idle_in_transaction_session_timeout = '5s';
alter role training_ro set default_transaction_read_only = on;
alter role training_ro set search_path = training;
