import { describe, it, expect } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer } from '../../src/server.js';
import { createFakeDb } from '../helpers/fake-db.js';

const cfg = { serverName: 'training-accounting-mcp', serverVersion: '1.0.0', description: 'Read-only synthetic accounting information for enterprise AI training.', displayName: 'BIPO Training Accounting' };
async function connect(f = createFakeDb()) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const server = createMcpServer(cfg, f.db); await server.connect(b);
  const client = new Client({ name: 'test', version: '0' }); await client.connect(a);
  return { client, f };
}
const call = async (c: Client, name: string, args: Record<string, unknown>) => c.callTool({ name, arguments: args });

describe('MCP protocol (SDK in-memory client)', () => {
  it('initialises with the configured identity and lists seven read-only tools with valid schemas', async () => {
    const { client } = await connect();
    expect(client.getServerVersion()?.name).toBe('training-accounting-mcp');
    const { tools } = await client.listTools(); expect(tools).toHaveLength(7);
    for (const t of tools) { expect(t.inputSchema.type).toBe('object'); expect(t.annotations?.readOnlyHint).toBe(true); expect(t.description!.length).toBeGreaterThan(40); }
  });
  it('invokes each tool and returns structured content', async () => {
    const { client } = await connect();
    const r = await call(client, 'search_historical_invoices', { supplier: 'AWS', description: 'cloud certification training' });
    expect((r.structuredContent as any).results[0].category_code).toBe('TRN'); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect((await call(client, 'check_duplicate_invoice', { supplier_name: 'TNB', invoice_number: 'TNB-2026-001' })).structuredContent).toMatchObject({ duplicate_status: 'DUPLICATE' });
    for (const [n, a] of [['get_supplier_details', { supplier_name: 'AWS' }], ['get_supplier_history', { supplier_name: 'AWS' }], ['get_expense_categories', {}], ['get_purchase_order', { status: 'Open' }], ['get_expense_summary', {}]] as const) {
      expect((await call(client, n, a)).isError).toBeFalsy();
    }
  });
  it('invalid arguments error; missing input is a structured error', async () => {
    const { client } = await connect();
    const bad = await call(client, 'search_historical_invoices', { category_code: 'XXX' }).catch((e) => e); expect(bad.isError === true || bad instanceof Error).toBe(true);
    const lim = await call(client, 'search_historical_invoices', { supplier: 'AWS', limit: 500 }).catch((e) => e); expect(lim.isError === true || lim instanceof Error).toBe(true);
    const miss = await call(client, 'search_historical_invoices', {}); expect(miss.isError).toBe(true); expect(miss.structuredContent).toMatchObject({ error_code: 'MISSING_INPUT' });
  });
  it('database failure is an explicit tool error without internals', async () => {
    const f = createFakeDb(); f.state.failing = true; const { client } = await connect(f);
    const r = await call(client, 'check_duplicate_invoice', { supplier_name: 'AWS', invoice_number: 'AWS-NEW-999' });
    expect(r.isError).toBe(true); expect(r.structuredContent).toMatchObject({ status: 'error', error_code: 'DATA_SOURCE_UNAVAILABLE' });
  });
  it('about 20 concurrent participants x 5 requests all succeed', async () => {
    const { client } = await connect();
    const res = await Promise.all(Array.from({ length: 100 }, (_, i) => call(client, i % 2 ? 'search_historical_invoices' : 'check_duplicate_invoice', i % 2 ? { supplier: 'AWS', description: 'cloud hosting' } : { supplier_name: 'AWS', invoice_number: `AWS-NEW-${i}` })));
    expect(res.every((r) => !r.isError)).toBe(true);
  });
  it('no tool exposes a write or admin capability', async () => {
    const { client } = await connect(); const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names.some((n) => /insert|update|delete|reset|seed|sql|admin/i.test(n))).toBe(false);
  });
});
