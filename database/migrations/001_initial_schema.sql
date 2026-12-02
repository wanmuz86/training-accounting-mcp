-- 001_initial_schema.sql  (idempotent; dedicated training schema)
create schema if not exists training;

create table if not exists training.suppliers (
  id                 bigint generated always as identity primary key,
  supplier_code      text not null unique check (supplier_code ~ '^SUP-[0-9]{3,}$'),
  supplier_name      text not null check (length(supplier_name) between 1 and 200),
  normalised_name    text not null unique,
  aliases            text[] not null default '{}',
  normalised_aliases text[] not null default '{}',
  supplier_type      text,
  country            char(2),
  status             text not null default 'Active' check (status in ('Active','Inactive')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists training.expense_categories (
  category_code          text primary key check (category_code ~ '^[A-Z]{3}$'),
  category_name          text not null,
  description            text not null,
  is_active              boolean not null default true,
  requires_manual_review boolean not null default false,
  created_at             timestamptz not null default now()
);

create table if not exists training.historical_invoices (
  id                     bigint generated always as identity primary key,
  historical_record_id   text not null unique check (historical_record_id ~ '^HIST-[0-9]+$'),
  supplier_id            bigint references training.suppliers(id),   -- nullable: supplier may be absent from master
  supplier_name          text not null check (length(supplier_name) <= 200),
  normalised_supplier    text generated always as (lower(btrim(supplier_name))) stored,
  invoice_number         text,
  invoice_date           date,
  description            text not null check (length(description) <= 500),
  amount                 numeric(14,2) not null check (amount >= 0),
  subtotal               numeric(14,2),
  tax                    numeric(14,2),
  currency               char(3) not null check (currency ~ '^[A-Z]{3}$'),
  category_code          text not null references training.expense_categories(category_code),
  approval_status        text not null check (approval_status in ('Approved','Pending','Rejected')),
  classification_reason  text,
  data_source            text not null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index if not exists ix_hist_supplier on training.historical_invoices (normalised_supplier);
create index if not exists ix_hist_category on training.historical_invoices (category_code);
create index if not exists ix_hist_date     on training.historical_invoices (invoice_date);

create table if not exists training.existing_invoices (
  id                         bigint generated always as identity primary key,
  accounting_record_id       text not null unique,
  supplier_id                bigint not null references training.suppliers(id),
  invoice_number             text not null,
  normalised_invoice_number  text not null,
  invoice_date               date,
  description                text,
  amount                     numeric(14,2) not null check (amount >= 0),
  currency                   char(3) not null check (currency ~ '^[A-Z]{3}$'),
  category_code              text references training.expense_categories(category_code),
  record_status              text not null check (record_status in ('Recorded','Cancelled','Draft')),
  created_at                 timestamptz not null default now(),
  constraint uq_existing_supplier_invoice unique (supplier_id, normalised_invoice_number)
);
create index if not exists ix_existing_date on training.existing_invoices (invoice_date);

create table if not exists training.purchase_orders (
  id           bigint generated always as identity primary key,
  po_number    text not null unique,
  supplier_id  bigint not null references training.suppliers(id),
  description  text,
  amount       numeric(14,2) not null check (amount >= 0),
  currency     char(3) not null check (currency ~ '^[A-Z]{3}$'),
  issue_date   date,
  status       text not null check (status in ('Open','Closed','Cancelled','Pending Approval','Partially Received')),
  created_at   timestamptz not null default now()
);

create table if not exists training.training_metadata (
  id                   boolean primary key default true check (id),   -- singleton row
  dataset_version      text not null,
  last_updated_at      timestamptz not null default now(),
  training_environment text not null,
  schema_version       text not null
);

create table if not exists training.schema_migrations (
  version text primary key, applied_at timestamptz not null default now()
);
