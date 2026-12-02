import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

// Real MCP client smoke test against a RUNNING server (vercel dev or a deployment).
//   MCP_URL=http://localhost:3000/api/mcp [MCP_TOKEN=...] npm run smoke:http
const url = process.env.MCP_URL ?? 'http://localhost:3000/api/mcp';
const token = process.env.MCP_TOKEN;
let failed = 0;
const check = (name: string, ok: boolean, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!ok) failed++; };
const connect = async (tok = token) => {
  const c = new Client({ name: 'smoke', version: '1.0.0' });
  await c.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: tok ? { headers: { authorization: `Bearer ${tok}` } } : undefined }));
  return c;
};
const sc = (r: unknown) => (r as { structuredContent?: Record<string, any> }).structuredContent ?? {}; // eslint-disable-line @typescript-eslint/no-explicit-any

const c = await connect();
check('initialise', c.getServerVersion()?.name === 'training-accounting-mcp', JSON.stringify(c.getServerVersion()));
const { tools } = await c.listTools();
check('7 tools discovered', tools.length === 7, tools.map((t) => t.name).join(','));
check('all tools read-only annotated', tools.every((t) => t.annotations?.readOnlyHint === true));
const calls: [string, Record<string, unknown>, (s: Record<string, any>) => boolean][] = [ // eslint-disable-line @typescript-eslint/no-explicit-any
  ['search_historical_invoices', { supplier: 'AWS', description: 'cloud certification training' }, (s) => s.results?.[0]?.category_code === 'TRN'],
  ['get_supplier_details', { supplier_name: 'Amazon Web Services' }, (s) => s.supplier?.supplier_id === 'SUP-003'],
  ['check_duplicate_invoice', { supplier_name: 'TNB', invoice_number: 'TNB-2026-001' }, (s) => s.duplicate_status === 'DUPLICATE'],
  ['check_duplicate_invoice', { supplier_name: 'AWS', invoice_number: 'AWS-NEW-999' }, (s) => s.duplicate_status === 'CLEAR'],
  ['get_supplier_history', { supplier_name: 'AWS' }, (s) => s.distinct_categories === 2],
  ['get_expense_categories', {}, (s) => s.result_count === 10],
  ['get_purchase_order', { po_number: 'PO-2026-001' }, (s) => s.results?.[0]?.supplier_name === 'AWS'],
  ['get_expense_summary', {}, (s) => typeof s.total_expenditure === 'string' && s.currency === 'MYR'],
];
for (const [n, a, f] of calls) { const r = await c.callTool({ name: n, arguments: a }); check(`call ${n} ${JSON.stringify(a).slice(0, 60)}`, !r.isError && f(sc(r))); }
const miss = await c.callTool({ name: 'search_historical_invoices', arguments: {} });
check('missing input -> MISSING_INPUT', miss.isError === true && sc(miss).error_code === 'MISSING_INPUT');
const bad = await c.callTool({ name: 'search_historical_invoices', arguments: { supplier: 'AWS', limit: 500 } }).then((r) => r.isError === true, () => true);
check('limit above maximum rejected', bad);
const inj = await c.callTool({ name: 'search_historical_invoices', arguments: { supplier: "x'; DROP TABLE suppliers;--" } });
check('SQL injection text handled as data', !inj.isError && sc(inj).result_count === 0);
const t0 = Date.now();
const many = await Promise.all(Array.from({ length: 100 }, async (_, i) => { const cc = i % 20 === 0 ? await connect() : c; return cc.callTool({ name: 'search_historical_invoices', arguments: { supplier: 'AWS', description: 'cloud hosting' } }); }));
check('100 concurrent calls (20 clients-equivalent)', many.every((r) => !r.isError), `${Date.now() - t0} ms`);
if (token) { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}' }); check('no token -> 401', r.status === 401, String(r.status)); }
const g = await fetch(url, { method: 'GET' }); check('GET /api/mcp not served (405 or 401)', [405, 401].includes(g.status), String(g.status));
await c.close();
process.exit(failed ? 1 : 0);
