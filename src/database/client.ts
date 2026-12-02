import pg from 'pg';
import type { Db } from './types.js';
import { AppError } from '../utils/errors.js';

export interface PgOptions { url: string; ssl: 'require' | 'verify' | 'disable'; timeoutMs: number; max?: number }

/** pg numeric -> string (decimal-safe). pg already returns NUMERIC as string; this makes it explicit. */
pg.types.setTypeParser(1700, (v: string) => v);
pg.types.setTypeParser(1082, (v: string) => v); // DATE as 'YYYY-MM-DD', no timezone shifting

const CONNECTION_CLASSES = /^(08|53|57|58|28|3D|3F)/; // connection, resources, operator intervention, auth

export function createPgDb(o: PgOptions): Db & { end(): Promise<void> } {
  const pool = new pg.Pool({
    connectionString: o.url,
    max: o.max ?? 1,                       // serverless: one connection per instance; use the Supabase transaction pooler
    connectionTimeoutMillis: Math.min(o.timeoutMs, 5000),
    statement_timeout: o.timeoutMs,
    query_timeout: o.timeoutMs + 500,
    idleTimeoutMillis: 10_000,
    ssl: o.ssl === 'disable' ? false : { rejectUnauthorized: o.ssl === 'verify' },
  });
  pool.on('error', () => { /* swallow idle-client errors; next query surfaces failure */ });
  return {
    async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      try {
        const r = await pool.query(sql, params as unknown[]);
        return r.rows as T[];
      } catch (e) {
        const code = (e as { code?: string }).code ?? '';
        // Only a coarse classification leaves this module. Raw driver messages may contain hosts/usernames.
        if (!code || CONNECTION_CLASSES.test(code) || /^E[A-Z]+$/.test(code) || /timeout/i.test((e as Error).message)) {
          throw new AppError('DATA_SOURCE_UNAVAILABLE', 'The training accounting data source is unavailable.');
        }
        throw new AppError('INTERNAL_ERROR', 'An internal error occurred.');
      }
    },
    end: () => pool.end(),
  };
}
