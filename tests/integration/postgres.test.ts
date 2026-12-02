import { describe, it, expect } from 'vitest';
import pg from 'pg';

// Runs only when TEST_DATABASE_URL (admin) and TEST_RO_DATABASE_URL (training_ro) point at a migrated, imported training database.
const admin = process.env.TEST_DATABASE_URL; const ro = process.env.TEST_RO_DATABASE_URL;
const d = admin && ro ? describe : describe.skip;

d('PostgreSQL (real database)', () => {
  it('read-only role cannot INSERT/UPDATE/DELETE/TRUNCATE/DDL', async () => {
    const c = new pg.Client({ connectionString: ro }); await c.connect();
    for (const sql of [`insert into training.suppliers(supplier_code,supplier_name,normalised_name) values('SUP-998','x','x')`, `update training.historical_invoices set amount = 0`, `delete from training.existing_invoices`, `truncate training.purchase_orders`, `create table training.t(x int)`]) {
      await expect(c.query(sql)).rejects.toMatchObject({ code: expect.stringMatching(/^(42501|25006)$/) });
    }
    await c.end();
  });
  it('unique (supplier_id, normalised_invoice_number) enforced', async () => {
    const c = new pg.Client({ connectionString: admin }); await c.connect();
    await expect(c.query(`insert into training.existing_invoices(accounting_record_id,supplier_id,invoice_number,normalised_invoice_number,amount,currency,record_status)
      select 'INV-DUP-TEST', supplier_id, invoice_number, normalised_invoice_number, 1, 'MYR', 'Recorded' from training.existing_invoices where accounting_record_id='INV-001'`)).rejects.toMatchObject({ code: '23505' });
    await c.end();
  });
});
