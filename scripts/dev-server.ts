import { createServer } from 'node:http';

// Local development server: serves the same handlers Vercel runs (api/mcp.ts, api/health.ts) on http://localhost:3000.
// Loads .env (shell variables win). No Vercel login, link or deployment involved.
try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch { /* rely on the shell environment */ }

const { default: mcp } = await import('../api/mcp.js');
const { default: health } = await import('../api/health.js');
const port = Number(process.env.PORT ?? 3000);

createServer((req, res) => {
  const path = (req.url ?? '').split('?')[0];
  if (path === '/api/health') return health(req, res);
  if (path === '/api/mcp') return void mcp(req, res);
  res.writeHead(404, { 'content-type': 'application/json' });
  res.end('{"status":"error","message":"Not found"}');
}).listen(port, () => console.log(`Local MCP server: http://localhost:${port}/api/mcp  (health: /api/health)`));
