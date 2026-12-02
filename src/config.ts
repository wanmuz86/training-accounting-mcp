export interface RuntimeConfig {
  nodeEnv: string;
  trainingMode: boolean;
  serverName: string;
  displayName: string;
  serverVersion: string;
  description: string;
  databaseUrl: string;
  databaseSsl: 'require' | 'verify' | 'disable';
  authMode: 'bearer' | 'none';
  bearerToken: string | null;
  maxRequestBytes: number;
  rateLimitPerMinute: number;
  queryTimeoutMs: number;
}

const int = (v: string | undefined, d: number, min: number, max: number) => {
  const n = v ? Number.parseInt(v, 10) : d;
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`Invalid numeric configuration value`);
  return n;
};

/** Participant-facing runtime configuration. Deliberately does NOT read ADMIN_DATABASE_URL. */
export function loadRuntimeConfig(env: Record<string, string | undefined> = process.env): RuntimeConfig {
  const trainingMode = env.TRAINING_MODE === 'true';
  if (!trainingMode) throw new Error('TRAINING_MODE must be "true": this server serves synthetic training data only.');
  const authMode = (env.MCP_AUTH_MODE ?? 'bearer') as 'bearer' | 'none';
  if (authMode !== 'bearer' && authMode !== 'none') throw new Error('MCP_AUTH_MODE must be "bearer" or "none"');
  if (authMode === 'none' && env.TRAINING_ALLOW_UNAUTHENTICATED !== 'true') {
    throw new Error('MCP_AUTH_MODE=none requires explicit TRAINING_ALLOW_UNAUTHENTICATED=true (trainer approval).');
  }
  if (authMode === 'bearer' && (!env.MCP_BEARER_TOKEN || env.MCP_BEARER_TOKEN.length < 24)) {
    throw new Error('MCP_BEARER_TOKEN (>= 24 chars) is required when MCP_AUTH_MODE=bearer');
  }
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const ssl = (env.DATABASE_SSL ?? 'require') as RuntimeConfig['databaseSsl'];
  if (!['require', 'verify', 'disable'].includes(ssl)) throw new Error('DATABASE_SSL must be require|verify|disable');
  return {
    nodeEnv: env.NODE_ENV ?? 'development',
    trainingMode,
    serverName: env.MCP_SERVER_NAME ?? 'training-accounting-mcp',
    displayName: 'BIPO Training Accounting',
    serverVersion: env.MCP_SERVER_VERSION ?? '1.0.0',
    description: 'Read-only synthetic accounting information for enterprise AI training.',
    databaseUrl: env.DATABASE_URL,
    databaseSsl: ssl,
    authMode,
    bearerToken: env.MCP_BEARER_TOKEN ?? null,
    maxRequestBytes: int(env.MAX_REQUEST_SIZE, 65_536, 1_024, 1_048_576),
    rateLimitPerMinute: int(env.RATE_LIMIT_PER_MINUTE, 600, 1, 10_000),
    queryTimeoutMs: int(env.QUERY_TIMEOUT_MS, 5_000, 500, 20_000),
  };
}

export interface AdminConfig { adminDatabaseUrl: string; trainingEnvironment: string; resetAllowed: boolean; databaseSsl: 'require' | 'verify' | 'disable' }

/** Trainer-only configuration, used exclusively by scripts/. Never imported by api/ or src/server.ts. */
export function loadAdminConfig(env: Record<string, string | undefined> = process.env): AdminConfig {
  if (!env.ADMIN_DATABASE_URL) throw new Error('ADMIN_DATABASE_URL is required for trainer commands');
  return {
    adminDatabaseUrl: env.ADMIN_DATABASE_URL,
    trainingEnvironment: env.TRAINING_ENVIRONMENT ?? 'classroom',
    resetAllowed: env.TRAINING_RESET_ALLOWED === 'true',
    databaseSsl: (env.DATABASE_SSL as AdminConfig['databaseSsl']) ?? 'require',
  };
}
