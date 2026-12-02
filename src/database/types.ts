/** Minimal query port. Repositories depend on this, not on `pg`, so tests can substitute an in-memory implementation. */
export interface Db { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]> }
