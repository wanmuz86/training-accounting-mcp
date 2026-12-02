import type { IncomingMessage, ServerResponse } from 'node:http';

/** Liveness only. No configuration, version of dependencies, hosts or database state is disclosed. */
export default function handler(_req: IncomingMessage, res: ServerResponse) {
  res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify({ status: 'ok', service: 'training-accounting-mcp' }));
}
