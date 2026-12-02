import type { IncomingMessage, ServerResponse } from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { loadRuntimeConfig, type RuntimeConfig } from '../src/config.js';
import { createPgDb } from '../src/database/client.js';
import { createMcpServer } from '../src/server.js';
import { guardRequest, sendJson } from '../src/services/http.js';
import { RateLimiter } from '../src/utils/ratelimit.js';

export const config = { maxDuration: 15 };

let cfg: RuntimeConfig | null = null;
let db: ReturnType<typeof createPgDb> | null = null;
let limiter: RateLimiter | null = null;

function init() {
  if (!cfg) {
    cfg = loadRuntimeConfig();
    db = createPgDb({ url: cfg.databaseUrl, ssl: cfg.databaseSsl, timeoutMs: cfg.queryTimeoutMs });
    limiter = new RateLimiter(cfg.rateLimitPerMinute);
  }
  return { cfg, db: db!, limiter: limiter! };
}

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  let ctx;
  try { ctx = init(); } catch {
    // Misconfiguration: never echo the reason (may hint at secrets/config).
    return sendJson(res, 503, { status: 'error', error_code: 'INTERNAL_ERROR', message: 'The server is not configured.' });
  }
  const g = guardRequest(req, ctx.cfg, ctx.limiter);
  if (!g.ok) return sendJson(res, g.status, { status: 'error', error_code: g.code, message: g.message }, g.status === 401 ? { 'www-authenticate': 'Bearer' } : {});

  // Stateless Streamable HTTP: only POST is served (no SSE sessions, nothing to resume or terminate).
  if (req.method !== 'POST') {
    return sendJson(res, 405, { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null }, { allow: 'POST' });
  }
  const server = createMcpServer(ctx.cfg, ctx.db);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => { void transport.close(); void server.close(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch {
    console.error('mcp_request_failed');
    if (!res.headersSent) sendJson(res, 500, { jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
  }
}
