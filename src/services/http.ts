import type { IncomingMessage, ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import type { RuntimeConfig } from '../config.js';
import { RateLimiter } from '../utils/ratelimit.js';

export type Guard = { ok: true } | { ok: false; status: number; code: string; message: string };

export function clientKey(req: IncomingMessage): string {
  const xf = req.headers['x-forwarded-for'];
  const first = (Array.isArray(xf) ? xf[0] : xf)?.split(',')[0]?.trim();
  return first || req.socket.remoteAddress || 'unknown';
}

export function checkBearer(header: string | undefined, token: string): boolean {
  if (!header?.startsWith('Bearer ')) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function guardRequest(req: IncomingMessage, cfg: RuntimeConfig, limiter: RateLimiter): Guard {
  if (!limiter.allow(clientKey(req))) return { ok: false, status: 429, code: 'RATE_LIMITED', message: 'Too many requests. Please retry shortly.' };
  const len = Number(req.headers['content-length'] ?? 0);
  if (len > cfg.maxRequestBytes) return { ok: false, status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'The request body is too large.' };
  if (cfg.authMode === 'bearer' && !checkBearer(req.headers.authorization, cfg.bearerToken ?? '')) {
    return { ok: false, status: 401, code: 'UNAUTHORIZED', message: 'Authentication is required.' };
  }
  return { ok: true };
}

export function sendJson(res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra });
  res.end(JSON.stringify(body));
}
