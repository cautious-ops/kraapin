import crypto from 'crypto';
import zlib from 'zlib';
import dotenv from 'dotenv';
import { Pool, type PoolConfig } from 'pg';
import Redis from 'ioredis';
import { put, list, get } from '@vercel/blob';

dotenv.config();

export type DatabaseBackendKind =
  | 'postgres'
  | 'kv-rest'
  | 'redis'
  | 'vercel-blob'
  | 'local-disk'
  | 'ephemeral-tmp';

export interface DatabaseBackendInfo {
  kind: DatabaseBackendKind;
  label: string;
  permanent: boolean;
  envHint?: string;
}

export interface DatabaseSyncStatus {
  lastLoadOk: boolean | null;
  lastLoadAt?: string;
  lastWriteOk: boolean | null;
  lastWriteAt?: string;
  lastError?: string;
  lastErrorAt?: string;
}

export interface PersistableDatabase {
  users: Record<string, any>;
  transactions: Record<string, any>;
  licenses: Record<string, any>;
  developerApiKeys: Record<string, any>;
  adminNotifications: any[];
  serviceOrders?: any[];
  pinPockets: Record<string, any[]>;
  activityLogs: Record<string, any[]>;
  visitors: Record<string, any>;
  systemEvents: any[];
  deletedEventIds: string[];
  deletedActivityKeys: string[];
  deletedPocketKeys?: string[];
  deletedUserSubs?: string[];
  deletedServiceOrderIds?: string[];
  emailFreeLedger?: Record<string, any>;
  visitorsClearedAt?: string;
  vapidKeys?: { publicKey: string; privateKey: string };
  pushSubscriptions?: Record<string, any>;
  featureFlags?: {
    vatExemptionLive?: boolean;
    importCertificateLive?: boolean;
    taxStationLive?: boolean;
    updatedAt?: string;
    updatedBy?: string;
  };
}

export interface DirtyMutationBatch {
  fullSync: boolean;
  users: Set<string>;
  visitors: Set<string>;
  activityLogSubs: Set<string>;
  systemEventIds: Set<string>;
  transactions: Set<string>;
  licenses: Set<string>;
  developerApiKeys: Set<string>;
  pinPocketSubs: Set<string>;
  adminNotificationIds: Set<string>;
  serviceOrderIds: Set<string>;
  pushSubscriptionIds: Set<string>;
  emailLedgerKeys: Set<string>;
  metaDirty: boolean;
  deleteEventIds: Set<string>;
  deleteActivityKeys: Set<string>; // `${sub}::${id}`
  deletePocketKeys: Set<string>; // `${sub}::${pin}`
  deleteUserSubs: Set<string>;
  deleteNotifIds: Set<string>;
  deleteServiceOrderIds: Set<string>;
  deletePushIds: Set<string>;
  clearScopes: Set<'events' | 'userLogs' | 'visitors' | 'serviceOrders' | 'all'>;
}

export function createDirtyBatch(): DirtyMutationBatch {
  return {
    fullSync: false,
    users: new Set(),
    visitors: new Set(),
    activityLogSubs: new Set(),
    systemEventIds: new Set(),
    transactions: new Set(),
    licenses: new Set(),
    developerApiKeys: new Set(),
    pinPocketSubs: new Set(),
    adminNotificationIds: new Set(),
    serviceOrderIds: new Set(),
    pushSubscriptionIds: new Set(),
    emailLedgerKeys: new Set(),
    metaDirty: false,
    deleteEventIds: new Set(),
    deleteActivityKeys: new Set(),
    deletePocketKeys: new Set(),
    deleteUserSubs: new Set(),
    deleteNotifIds: new Set(),
    deleteServiceOrderIds: new Set(),
    deletePushIds: new Set(),
    clearScopes: new Set(),
  };
}

export function takeDirtyBatch(source: DirtyMutationBatch): DirtyMutationBatch {
  const taken: DirtyMutationBatch = {
    fullSync: source.fullSync,
    users: new Set(source.users),
    visitors: new Set(source.visitors),
    activityLogSubs: new Set(source.activityLogSubs),
    systemEventIds: new Set(source.systemEventIds),
    transactions: new Set(source.transactions),
    licenses: new Set(source.licenses),
    developerApiKeys: new Set(source.developerApiKeys),
    pinPocketSubs: new Set(source.pinPocketSubs),
    adminNotificationIds: new Set(source.adminNotificationIds),
    serviceOrderIds: new Set(source.serviceOrderIds),
    pushSubscriptionIds: new Set(source.pushSubscriptionIds),
    emailLedgerKeys: new Set(source.emailLedgerKeys),
    metaDirty: source.metaDirty,
    deleteEventIds: new Set(source.deleteEventIds),
    deleteActivityKeys: new Set(source.deleteActivityKeys),
    deletePocketKeys: new Set(source.deletePocketKeys),
    deleteUserSubs: new Set(source.deleteUserSubs),
    deleteNotifIds: new Set(source.deleteNotifIds),
    deleteServiceOrderIds: new Set(source.deleteServiceOrderIds),
    deletePushIds: new Set(source.deletePushIds),
    clearScopes: new Set(source.clearScopes),
  };

  source.fullSync = false;
  source.users.clear();
  source.visitors.clear();
  source.activityLogSubs.clear();
  source.systemEventIds.clear();
  source.transactions.clear();
  source.licenses.clear();
  source.developerApiKeys.clear();
  source.pinPocketSubs.clear();
  source.adminNotificationIds.clear();
  source.serviceOrderIds.clear();
  source.pushSubscriptionIds.clear();
  source.emailLedgerKeys.clear();
  source.metaDirty = false;
  source.deleteEventIds.clear();
  source.deleteActivityKeys.clear();
  source.deletePocketKeys.clear();
  source.deleteUserSubs.clear();
  source.deleteNotifIds.clear();
  source.deleteServiceOrderIds.clear();
  source.deletePushIds.clear();
  source.clearScopes.clear();

  return taken;
}

export function mergeDirtyBatches(target: DirtyMutationBatch, add: DirtyMutationBatch): void {
  if (add.fullSync) target.fullSync = true;
  add.users.forEach((v) => target.users.add(v));
  add.visitors.forEach((v) => target.visitors.add(v));
  add.activityLogSubs.forEach((v) => target.activityLogSubs.add(v));
  add.systemEventIds.forEach((v) => target.systemEventIds.add(v));
  add.transactions.forEach((v) => target.transactions.add(v));
  add.licenses.forEach((v) => target.licenses.add(v));
  add.developerApiKeys.forEach((v) => target.developerApiKeys.add(v));
  add.pinPocketSubs.forEach((v) => target.pinPocketSubs.add(v));
  add.adminNotificationIds.forEach((v) => target.adminNotificationIds.add(v));
  add.serviceOrderIds.forEach((v) => target.serviceOrderIds.add(v));
  add.pushSubscriptionIds.forEach((v) => target.pushSubscriptionIds.add(v));
  add.emailLedgerKeys.forEach((v) => target.emailLedgerKeys.add(v));
  if (add.metaDirty) target.metaDirty = true;
  add.deleteEventIds.forEach((v) => target.deleteEventIds.add(v));
  add.deleteActivityKeys.forEach((v) => target.deleteActivityKeys.add(v));
  add.deletePocketKeys.forEach((v) => target.deletePocketKeys.add(v));
  add.deleteUserSubs.forEach((v) => target.deleteUserSubs.add(v));
  add.deleteNotifIds.forEach((v) => target.deleteNotifIds.add(v));
  add.deleteServiceOrderIds.forEach((v) => target.deleteServiceOrderIds.add(v));
  add.deletePushIds.forEach((v) => target.deletePushIds.add(v));
  add.clearScopes.forEach((v) => target.clearScopes.add(v));
}

export function hasDirtyChanges(batch: DirtyMutationBatch): boolean {
  return (
    batch.fullSync ||
    batch.metaDirty ||
    batch.users.size > 0 ||
    batch.visitors.size > 0 ||
    batch.activityLogSubs.size > 0 ||
    batch.systemEventIds.size > 0 ||
    batch.transactions.size > 0 ||
    batch.licenses.size > 0 ||
    batch.developerApiKeys.size > 0 ||
    batch.pinPocketSubs.size > 0 ||
    batch.adminNotificationIds.size > 0 ||
    batch.serviceOrderIds.size > 0 ||
    batch.pushSubscriptionIds.size > 0 ||
    batch.emailLedgerKeys.size > 0 ||
    batch.deleteEventIds.size > 0 ||
    batch.deleteActivityKeys.size > 0 ||
    batch.deletePocketKeys.size > 0 ||
    batch.deleteUserSubs.size > 0 ||
    batch.deleteNotifIds.size > 0 ||
    batch.deleteServiceOrderIds.size > 0 ||
    batch.deletePushIds.size > 0 ||
    batch.clearScopes.size > 0
  );
}

function cleanEnv(raw?: string): string {
  return (raw || '').trim().replace(/^['"`]+|['"`]+$/g, '');
}

export function sanitizeDbErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown database error');
  return raw
    .replace(/(postgres(?:ql)?|rediss?|https?):\/\/[^\s'"`]+/gi, '[REDACTED_URL]')
    .replace(/Bearer\s+[A-Za-z0-9._\-+=]+/gi, 'Bearer [REDACTED]')
    .replace(/vercel_blob_rw_[A-Za-z0-9_\-]+/gi, '[REDACTED_TOKEN]')
    .replace(/(password|token|secret|apikey|api_key)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
    .slice(0, 260);
}

// ==========================================
// Installed Database Detection (Postgres, KV REST, Redis, Vercel Blob)
// ==========================================

function detectPostgresConfig(): {
  mode: 'url' | 'object';
  connectionString?: string;
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
  envName: string;
} | null {
  const priorityVars = [
    'POSTGRES_URL',
    'POSTGRES_PRISMA_URL',
    'PRISMA_DATABASE_URL',
    'POSTGRES_URL_NON_POOLING',
    'POSTGRES_URL_NO_SSL',
    'DATABASE_URL',
    'DATABASE_URL_UNPOOLED',
    'NEON_DATABASE_URL',
    'SUPABASE_POSTGRES_URL',
    'SUPABASE_DB_URL',
  ];

  for (const key of priorityVars) {
    const val = cleanEnv(process.env[key]);
    if (val && /^postgres(ql)?:\/\//i.test(val)) {
      return { mode: 'url', connectionString: val, envName: key };
    }
  }

  // Scan custom-prefixed Vercel Storage Postgres variables (e.g. KRA_POSTGRES_URL, STORAGE_DATABASE_URL)
  for (const [key, rawVal] of Object.entries(process.env)) {
    if (
      /^[A-Z0-9_]+_(?:POSTGRES_URL(?:_NON_POOLING|_NO_SSL)?|POSTGRES_PRISMA_URL|PRISMA_DATABASE_URL|DATABASE_URL(?:_UNPOOLED)?)$/.test(
        key
      )
    ) {
      const val = cleanEnv(rawVal);
      if (val && /^postgres(ql)?:\/\//i.test(val)) {
        return { mode: 'url', connectionString: val, envName: key };
      }
    }
  }

  if (
    cleanEnv(process.env.POSTGRES_HOST) &&
    cleanEnv(process.env.POSTGRES_USER) &&
    cleanEnv(process.env.POSTGRES_PASSWORD) &&
    cleanEnv(process.env.POSTGRES_DATABASE)
  ) {
    return {
      mode: 'object',
      host: cleanEnv(process.env.POSTGRES_HOST),
      port: Number(cleanEnv(process.env.POSTGRES_PORT)) || 5432,
      user: cleanEnv(process.env.POSTGRES_USER),
      password: cleanEnv(process.env.POSTGRES_PASSWORD),
      database: cleanEnv(process.env.POSTGRES_DATABASE),
      envName: 'POSTGRES_HOST',
    };
  }

  if (
    cleanEnv(process.env.PGHOST) &&
    cleanEnv(process.env.PGUSER) &&
    cleanEnv(process.env.PGPASSWORD) &&
    cleanEnv(process.env.PGDATABASE)
  ) {
    return {
      mode: 'object',
      host: cleanEnv(process.env.PGHOST),
      port: Number(cleanEnv(process.env.PGPORT)) || 5432,
      user: cleanEnv(process.env.PGUSER),
      password: cleanEnv(process.env.PGPASSWORD),
      database: cleanEnv(process.env.PGDATABASE),
      envName: 'PGHOST',
    };
  }

  if (
    cleanEnv(process.env.SQL_HOST) &&
    cleanEnv(process.env.SQL_USER) &&
    cleanEnv(process.env.SQL_PASSWORD) &&
    cleanEnv(process.env.SQL_DB_NAME)
  ) {
    return {
      mode: 'object',
      host: cleanEnv(process.env.SQL_HOST),
      port: Number(cleanEnv(process.env.SQL_PORT)) || 5432,
      user: cleanEnv(process.env.SQL_USER),
      password: cleanEnv(process.env.SQL_PASSWORD),
      database: cleanEnv(process.env.SQL_DB_NAME),
      envName: 'SQL_HOST',
    };
  }

  return null;
}

function detectKvRestConfig(): { url: string; token: string; envName: string } | null {
  const directPairs: Array<[string, string]> = [
    ['KV_REST_API_URL', 'KV_REST_API_TOKEN'],
    ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'],
    ['REDIS_REST_URL', 'REDIS_REST_TOKEN'],
  ];

  for (const [urlKey, tokenKey] of directPairs) {
    const url = cleanEnv(process.env[urlKey]).replace(/\/+$/, '');
    const token = cleanEnv(process.env[tokenKey]);
    if (url && token && /^https?:\/\//i.test(url)) {
      return { url, token, envName: urlKey };
    }
  }

  // Detect custom-prefixed Vercel Storage Upstash/KV vars (e.g. STORAGE_KV_REST_API_URL / STORAGE_REST_API_URL)
  for (const [key, rawUrl] of Object.entries(process.env)) {
    const match = key.match(
      /^([A-Z0-9_]+?)(_KV_REST_API_URL|_UPSTASH_REDIS_REST_URL|_REDIS_REST_URL|_REST_API_URL)$/
    );
    if (!match) continue;
    const url = cleanEnv(rawUrl).replace(/\/+$/, '');
    if (!url || !/^https?:\/\//i.test(url)) continue;

    const prefix = match[1];
    const tokenCandidates = [
      `${prefix}_KV_REST_API_TOKEN`,
      `${prefix}_UPSTASH_REDIS_REST_TOKEN`,
      `${prefix}_REDIS_REST_TOKEN`,
      `${prefix}_REST_API_TOKEN`,
    ];
    for (const tokenKey of tokenCandidates) {
      if (tokenKey.includes('READ_ONLY')) continue;
      const token = cleanEnv(process.env[tokenKey]);
      if (token) {
        return { url, token, envName: key };
      }
    }
  }

  return null;
}

function detectRedisUrlConfig(): { url: string; envName: string } | null {
  const directKeys = ['REDIS_URL', 'REDIS_TLS_URL', 'KV_URL', 'UPSTASH_REDIS_URL'];
  for (const key of directKeys) {
    const val = cleanEnv(process.env[key]);
    if (val && /^rediss?:\/\//i.test(val)) {
      return { url: val, envName: key };
    }
  }

  for (const [key, rawVal] of Object.entries(process.env)) {
    if (/^[A-Z0-9_]+_(?:REDIS_URL|REDIS_TLS_URL|KV_URL)$/.test(key)) {
      const val = cleanEnv(rawVal);
      if (val && /^rediss?:\/\//i.test(val)) {
        return { url: val, envName: key };
      }
    }
  }

  return null;
}

function detectVercelBlobConfig(): { token: string; envName: string } | null {
  const direct = cleanEnv(process.env.BLOB_READ_WRITE_TOKEN);
  if (direct) {
    return { token: direct, envName: 'BLOB_READ_WRITE_TOKEN' };
  }

  for (const [key, rawVal] of Object.entries(process.env)) {
    if (/^[A-Z0-9_]+_READ_WRITE_TOKEN$/.test(key)) {
      const val = cleanEnv(rawVal);
      if (val && val.startsWith('vercel_blob_rw_')) {
        return { token: val, envName: key };
      }
    }
  }

  return null;
}

export function getActiveDatabaseBackendInfo(): DatabaseBackendInfo {
  const pg = detectPostgresConfig();
  if (pg) {
    return {
      kind: 'postgres',
      label: 'PostgreSQL Database (Permanent)',
      permanent: true,
      envHint: pg.envName,
    };
  }
  const kv = detectKvRestConfig();
  if (kv) {
    return {
      kind: 'kv-rest',
      label: 'Upstash / Vercel KV (Permanent)',
      permanent: true,
      envHint: kv.envName,
    };
  }
  const redis = detectRedisUrlConfig();
  if (redis) {
    return {
      kind: 'redis',
      label: 'Redis Database (Permanent)',
      permanent: true,
      envHint: redis.envName,
    };
  }
  const blob = detectVercelBlobConfig();
  if (blob) {
    return {
      kind: 'vercel-blob',
      label: 'Vercel Blob Store (Permanent)',
      permanent: true,
      envHint: blob.envName,
    };
  }
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return {
      kind: 'ephemeral-tmp',
      label: 'Ephemeral /tmp Only (No Cloud DB Connected)',
      permanent: false,
    };
  }
  return {
    kind: 'local-disk',
    label: 'Local Disk JSON (data/kra-checker-db.json)',
    permanent: true,
  };
}

export function isCloudDbConfigured(): boolean {
  const info = getActiveDatabaseBackendInfo();
  return (
    info.kind === 'postgres' ||
    info.kind === 'kv-rest' ||
    info.kind === 'redis' ||
    info.kind === 'vercel-blob'
  );
}

// ==========================================
// 1. PostgreSQL Driver (Vercel Postgres, Neon, Supabase, Prisma Postgres, Cloud SQL)
// ==========================================

declare global {
  // eslint-disable-next-line no-var
  var _kraPgPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var _kraPgPoolEnvName: string | undefined;
  // eslint-disable-next-line no-var
  var _kraPgSchemaReady: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var _kraRedisClient: Redis | undefined;
  // eslint-disable-next-line no-var
  var _kraBlobAccessMode: 'public' | 'private' | undefined;
  // eslint-disable-next-line no-var
  var _kraSyncStatus: DatabaseSyncStatus | undefined;
}

function getSyncStatusRef(): DatabaseSyncStatus {
  if (!global._kraSyncStatus) {
    global._kraSyncStatus = {
      lastLoadOk: null,
      lastWriteOk: null,
    };
  }
  return global._kraSyncStatus;
}

export function getCloudSyncStatus(): DatabaseSyncStatus {
  return { ...getSyncStatusRef() };
}

export function recordSyncLoadSuccess(): void {
  const s = getSyncStatusRef();
  s.lastLoadOk = true;
  s.lastLoadAt = new Date().toISOString();
}

export function recordSyncWriteSuccess(): void {
  const s = getSyncStatusRef();
  s.lastWriteOk = true;
  s.lastWriteAt = new Date().toISOString();
  s.lastError = undefined;
  s.lastErrorAt = undefined;
}

export function recordSyncFailure(phase: 'load' | 'write', err: unknown): void {
  const s = getSyncStatusRef();
  if (phase === 'load') s.lastLoadOk = false;
  else s.lastWriteOk = false;
  s.lastError = sanitizeDbErrorMessage(err);
  s.lastErrorAt = new Date().toISOString();
}

function sanitizePgConnectionString(rawConnStr: string): {
  connectionString: string;
  useSsl: boolean;
} {
  const isLocal =
    /localhost|127\.0\.0\.1|::1|\/cloudsql\//i.test(rawConnStr) ||
    /sslmode=disable/i.test(rawConnStr);

  // Strip sslmode / uselibpqcompat from the connection string because pg-connection-string
  // overrides PoolConfig.ssl with `{}` when `?sslmode=require` is present, causing strict
  // certificate verification failures on Neon, Supabase, and Prisma Postgres pools.
  try {
    const parsed = new URL(rawConnStr);
    parsed.searchParams.delete('sslmode');
    parsed.searchParams.delete('uselibpqcompat');
    parsed.searchParams.delete('sslrootcert');
    parsed.searchParams.delete('sslcert');
    parsed.searchParams.delete('sslkey');
    return {
      connectionString: parsed.toString(),
      useSsl: !isLocal,
    };
  } catch {
    const stripped = rawConnStr
      .replace(/([?&])(sslmode|uselibpqcompat|sslrootcert|sslcert|sslkey)=[^&]*/gi, '$1')
      .replace(/[?&]+$/, '')
      .replace(/\?&/, '?');
    return {
      connectionString: stripped,
      useSsl: !isLocal,
    };
  }
}

function getPgPool(): Pool | null {
  const cfg = detectPostgresConfig();
  if (!cfg) return null;

  if (!global._kraPgPool || global._kraPgPoolEnvName !== cfg.envName) {
    let poolConfig: PoolConfig;
    if (cfg.mode === 'object') {
      const host = cfg.host || '';
      const isLocal = /localhost|127\.0\.0\.1|::1|\/cloudsql\//i.test(host);
      poolConfig = {
        host,
        port: cfg.port || 5432,
        user: cfg.user,
        password: cfg.password,
        database: cfg.database,
        max: 5,
        connectionTimeoutMillis: 10000,
        idleTimeoutMillis: 20000,
        ssl: isLocal ? false : { rejectUnauthorized: false },
      };
    } else {
      const { connectionString, useSsl } = sanitizePgConnectionString(cfg.connectionString!);
      poolConfig = {
        connectionString,
        max: 5,
        connectionTimeoutMillis: 10000,
        idleTimeoutMillis: 20000,
        ssl: useSsl ? { rejectUnauthorized: false } : false,
      };
    }

    const pool = new Pool(poolConfig);
    pool.on('error', (err) => {
      console.warn('[Postgres Pool] Idle client warning:', err.message);
    });
    global._kraPgPool = pool;
    global._kraPgPoolEnvName = cfg.envName;
    global._kraPgSchemaReady = undefined;
  }

  return global._kraPgPool;
}

const PG_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS kra_users (
    sub TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS kra_visitors (
    visitor_id TEXT PRIMARY KEY,
    user_sub TEXT,
    data JSONB NOT NULL,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS kra_activity_logs (
    user_sub TEXT NOT NULL,
    id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    data JSONB NOT NULL,
    PRIMARY KEY (user_sub, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_kra_activity_created ON kra_activity_logs (created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS kra_system_events (
    id TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    data JSONB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_kra_events_created ON kra_system_events (created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS kra_transactions (
    reference TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS kra_licenses (
    license_key TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS kra_api_keys (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS kra_pin_pockets (
    user_sub TEXT NOT NULL,
    pin TEXT NOT NULL,
    saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    data JSONB NOT NULL,
    PRIMARY KEY (user_sub, pin)
  )`,
  `CREATE TABLE IF NOT EXISTS kra_admin_notifications (
    id TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    data JSONB NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS kra_service_orders (
    id TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    data JSONB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_kra_service_orders_created ON kra_service_orders (created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS kra_push_subscriptions (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS kra_email_free_ledger (
    email_key TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS kra_meta (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
];

async function ensurePgSchema(pool: Pool): Promise<void> {
  if (!global._kraPgSchemaReady) {
    global._kraPgSchemaReady = (async () => {
      for (const stmt of PG_SCHEMA_STATEMENTS) {
        await pool.query(stmt);
      }
    })().catch((err) => {
      global._kraPgSchemaReady = undefined;
      throw err;
    });
  }
  await global._kraPgSchemaReady;
}

async function loadFromPostgres(pool: Pool): Promise<Partial<PersistableDatabase>> {
  await ensurePgSchema(pool);

  const [
    usersRes,
    visitorsRes,
    logsRes,
    eventsRes,
    txRes,
    licensesRes,
    keysRes,
    pocketsRes,
    notifsRes,
    serviceOrdersRes,
    pushRes,
    ledgerRes,
    metaRes,
  ] = await Promise.all([
    pool.query('SELECT sub, data FROM kra_users'),
    pool.query('SELECT visitor_id, data FROM kra_visitors ORDER BY last_seen_at DESC LIMIT 10000'),
    pool.query('SELECT user_sub, data FROM kra_activity_logs ORDER BY created_at DESC LIMIT 50000'),
    pool.query('SELECT data FROM kra_system_events ORDER BY created_at DESC LIMIT 50000'),
    pool.query('SELECT reference, data FROM kra_transactions'),
    pool.query('SELECT license_key, data FROM kra_licenses'),
    pool.query('SELECT id, data FROM kra_api_keys'),
    pool.query('SELECT user_sub, data FROM kra_pin_pockets ORDER BY saved_at DESC'),
    pool.query('SELECT data FROM kra_admin_notifications ORDER BY created_at DESC LIMIT 300'),
    pool.query('SELECT data FROM kra_service_orders ORDER BY created_at DESC LIMIT 5000'),
    pool.query('SELECT id, data FROM kra_push_subscriptions'),
    pool.query('SELECT email_key, data FROM kra_email_free_ledger'),
    pool.query('SELECT key, value FROM kra_meta'),
  ]);

  const out: Partial<PersistableDatabase> = {
    users: {},
    visitors: {},
    activityLogs: {},
    systemEvents: [],
    transactions: {},
    licenses: {},
    developerApiKeys: {},
    pinPockets: {},
    adminNotifications: [],
    serviceOrders: [],
    pushSubscriptions: {},
    emailFreeLedger: {},
  };

  for (const row of usersRes.rows) {
    if (row?.sub && row?.data) out.users![row.sub] = row.data;
  }
  for (const row of visitorsRes.rows) {
    if (row?.visitor_id && row?.data) out.visitors![row.visitor_id] = row.data;
  }
  for (const row of logsRes.rows) {
    if (!row?.user_sub || !row?.data) continue;
    if (!out.activityLogs![row.user_sub]) out.activityLogs![row.user_sub] = [];
    out.activityLogs![row.user_sub].push(row.data);
  }
  for (const row of eventsRes.rows) {
    if (row?.data) out.systemEvents!.push(row.data);
  }
  for (const row of txRes.rows) {
    if (row?.reference && row?.data) out.transactions![row.reference] = row.data;
  }
  for (const row of licensesRes.rows) {
    if (row?.license_key && row?.data) out.licenses![row.license_key] = row.data;
  }
  for (const row of keysRes.rows) {
    if (row?.id && row?.data) out.developerApiKeys![row.id] = row.data;
  }
  for (const row of pocketsRes.rows) {
    if (!row?.user_sub || !row?.data) continue;
    if (!out.pinPockets![row.user_sub]) out.pinPockets![row.user_sub] = [];
    out.pinPockets![row.user_sub].push(row.data);
  }
  for (const row of notifsRes.rows) {
    if (row?.data) out.adminNotifications!.push(row.data);
  }
  for (const row of serviceOrdersRes.rows) {
    if (row?.data) out.serviceOrders!.push(row.data);
  }
  for (const row of pushRes.rows) {
    if (row?.id && row?.data) out.pushSubscriptions![row.id] = row.data;
  }
  for (const row of ledgerRes.rows) {
    if (row?.email_key && row?.data) out.emailFreeLedger![row.email_key] = row.data;
  }
  for (const row of metaRes.rows) {
    if (!row?.key) continue;
    if (row.key === 'deletedEventIds' && Array.isArray(row.value)) out.deletedEventIds = row.value;
    if (row.key === 'deletedActivityKeys' && Array.isArray(row.value)) out.deletedActivityKeys = row.value;
    if (row.key === 'deletedPocketKeys' && Array.isArray(row.value)) out.deletedPocketKeys = row.value;
    if (row.key === 'deletedUserSubs' && Array.isArray(row.value)) out.deletedUserSubs = row.value;
    if (row.key === 'deletedServiceOrderIds' && Array.isArray(row.value)) out.deletedServiceOrderIds = row.value;
    if (row.key === 'visitorsClearedAt' && typeof row.value === 'string') out.visitorsClearedAt = row.value;
    if (row.key === 'vapidKeys' && row.value) out.vapidKeys = row.value;
    if (row.key === 'featureFlags' && row.value && typeof row.value === 'object') {
      out.featureFlags = row.value;
    }
  }

  return out;
}

function safeIsoTs(raw?: string): string {
  const ms = raw ? Date.parse(raw) : NaN;
  return Number.isFinite(ms) ? new Date(ms).toISOString() : new Date().toISOString();
}

function safeJsonForPg(value: unknown): string {
  // Strip NUL bytes (`\u0000`) which PostgreSQL JSONB rejects with unsupported Unicode escape sequence
  return JSON.stringify(value).replace(/\\u0000/g, '');
}

async function upsertPairsJsonb(
  pool: Pool,
  sql: string,
  ids: string[],
  jsons: string[],
  extra?: string[]
): Promise<void> {
  const chunkSize = 250;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const idSlice = ids.slice(i, i + chunkSize);
    const jsonSlice = jsons.slice(i, i + chunkSize);
    if (extra) {
      const extraSlice = extra.slice(i, i + chunkSize);
      await pool.query(sql, [idSlice, jsonSlice, extraSlice]);
    } else {
      await pool.query(sql, [idSlice, jsonSlice]);
    }
  }
}

async function persistToPostgres(
  pool: Pool,
  db: PersistableDatabase,
  dirty: DirtyMutationBatch
): Promise<void> {
  await ensurePgSchema(pool);

  // 1. Explicit deletions / scope clears first so stale rows don't survive
  if (dirty.clearScopes.has('all') || dirty.clearScopes.has('events')) {
    await pool.query('DELETE FROM kra_system_events');
  } else if (dirty.deleteEventIds.size > 0) {
    await pool.query('DELETE FROM kra_system_events WHERE id = ANY($1::text[])', [
      Array.from(dirty.deleteEventIds),
    ]);
  }

  if (dirty.clearScopes.has('all') || dirty.clearScopes.has('userLogs')) {
    await pool.query('DELETE FROM kra_activity_logs');
  } else if (dirty.deleteActivityKeys.size > 0) {
    const subs: string[] = [];
    const ids: string[] = [];
    for (const pair of dirty.deleteActivityKeys) {
      const idx = pair.indexOf('::');
      if (idx > 0) {
        subs.push(pair.slice(0, idx));
        ids.push(pair.slice(idx + 2));
      }
    }
    if (subs.length > 0) {
      await pool.query(
        'DELETE FROM kra_activity_logs AS a USING UNNEST($1::text[], $2::text[]) AS d(sub, id) WHERE a.user_sub = d.sub AND a.id = d.id',
        [subs, ids]
      );
    }
  }

  if (dirty.clearScopes.has('all') || dirty.clearScopes.has('visitors')) {
    await pool.query('DELETE FROM kra_visitors');
  }

  if (dirty.deleteUserSubs.size > 0) {
    const delSubs = Array.from(dirty.deleteUserSubs);
    await Promise.all([
      pool.query('DELETE FROM kra_users WHERE sub = ANY($1::text[])', [delSubs]),
      pool.query('DELETE FROM kra_pin_pockets WHERE user_sub = ANY($1::text[])', [delSubs]),
      pool.query('DELETE FROM kra_activity_logs WHERE user_sub = ANY($1::text[])', [delSubs]),
    ]);
  }

  if (dirty.deletePocketKeys.size > 0) {
    const subs: string[] = [];
    const pins: string[] = [];
    for (const pair of dirty.deletePocketKeys) {
      const idx = pair.indexOf('::');
      if (idx > 0) {
        subs.push(pair.slice(0, idx));
        pins.push(pair.slice(idx + 2));
      }
    }
    if (subs.length > 0) {
      await pool.query(
        'DELETE FROM kra_pin_pockets AS p USING UNNEST($1::text[], $2::text[]) AS d(sub, pin) WHERE p.user_sub = d.sub AND p.pin = d.pin',
        [subs, pins]
      );
    }
  }

  if (dirty.deleteNotifIds.size > 0) {
    await pool.query('DELETE FROM kra_admin_notifications WHERE id = ANY($1::text[])', [
      Array.from(dirty.deleteNotifIds),
    ]);
  }

  if (dirty.clearScopes.has('all') || dirty.clearScopes.has('serviceOrders')) {
    await pool.query('DELETE FROM kra_service_orders');
  } else if (dirty.deleteServiceOrderIds.size > 0) {
    await pool.query('DELETE FROM kra_service_orders WHERE id = ANY($1::text[])', [
      Array.from(dirty.deleteServiceOrderIds),
    ]);
  }

  if (dirty.deletePushIds.size > 0) {
    await pool.query('DELETE FROM kra_push_subscriptions WHERE id = ANY($1::text[])', [
      Array.from(dirty.deletePushIds),
    ]);
  }

  // 2. Upsert dirty records (or all records on fullSync)
  const full = dirty.fullSync;

  const userKeys = full ? Object.keys(db.users) : Array.from(dirty.users);
  if (userKeys.length > 0) {
    const ids: string[] = [];
    const jsons: string[] = [];
    const ts: string[] = [];
    for (const k of userKeys) {
      const u = db.users[k];
      if (!u) continue;
      ids.push(k);
      jsons.push(safeJsonForPg(u));
      ts.push(safeIsoTs(u.updatedAt));
    }
    if (ids.length > 0) {
      await upsertPairsJsonb(
        pool,
        `INSERT INTO kra_users (sub, data, updated_at)
         SELECT x.id, x.data::jsonb, x.ts::timestamptz
         FROM UNNEST($1::text[], $2::text[], $3::text[]) AS x(id, data, ts)
         ON CONFLICT (sub) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        ids,
        jsons,
        ts
      );
    }
  }

  const visitorKeys = full ? Object.keys(db.visitors) : Array.from(dirty.visitors);
  if (visitorKeys.length > 0) {
    const ids: string[] = [];
    const userSubs: string[] = [];
    const jsons: string[] = [];
    const ts: string[] = [];
    for (const k of visitorKeys) {
      const v = db.visitors[k];
      if (!v) continue;
      ids.push(k);
      userSubs.push(v.userSub || '');
      jsons.push(safeJsonForPg(v));
      ts.push(safeIsoTs(v.lastSeenAt));
    }
    if (ids.length > 0) {
      const chunkSize = 250;
      for (let i = 0; i < ids.length; i += chunkSize) {
        await pool.query(
          `INSERT INTO kra_visitors (visitor_id, user_sub, data, last_seen_at)
           SELECT x.id, NULLIF(x.user_sub, ''), x.data::jsonb, x.ts::timestamptz
           FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[]) AS x(id, user_sub, data, ts)
           ON CONFLICT (visitor_id) DO UPDATE SET
             user_sub = COALESCE(EXCLUDED.user_sub, kra_visitors.user_sub),
             data = EXCLUDED.data,
             last_seen_at = EXCLUDED.last_seen_at`,
          [
            ids.slice(i, i + chunkSize),
            userSubs.slice(i, i + chunkSize),
            jsons.slice(i, i + chunkSize),
            ts.slice(i, i + chunkSize),
          ]
        );
      }
    }
  }

  const eventTargetList = full
    ? db.systemEvents
    : db.systemEvents.filter((ev) => ev?.id && dirty.systemEventIds.has(ev.id));
  if (eventTargetList.length > 0) {
    const ids: string[] = [];
    const jsons: string[] = [];
    const ts: string[] = [];
    for (const ev of eventTargetList) {
      if (!ev?.id) continue;
      ids.push(ev.id);
      jsons.push(safeJsonForPg(ev));
      ts.push(safeIsoTs(ev.createdAt));
    }
    if (ids.length > 0) {
      await upsertPairsJsonb(
        pool,
        `INSERT INTO kra_system_events (id, data, created_at)
         SELECT x.id, x.data::jsonb, x.ts::timestamptz
         FROM UNNEST($1::text[], $2::text[], $3::text[]) AS x(id, data, ts)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
        ids,
        jsons,
        ts
      );
    }
  }

  const logSubs = full ? Object.keys(db.activityLogs) : Array.from(dirty.activityLogSubs);
  if (logSubs.length > 0) {
    const subs: string[] = [];
    const ids: string[] = [];
    const jsons: string[] = [];
    const ts: string[] = [];
    for (const sub of logSubs) {
      const items = db.activityLogs[sub] || [];
      for (const item of items) {
        if (!item?.id) continue;
        subs.push(sub);
        ids.push(item.id);
        jsons.push(safeJsonForPg(item));
        ts.push(safeIsoTs(item.createdAt));
      }
    }
    if (ids.length > 0) {
      const chunkSize = 250;
      for (let i = 0; i < ids.length; i += chunkSize) {
        await pool.query(
          `INSERT INTO kra_activity_logs (user_sub, id, data, created_at)
           SELECT x.sub, x.id, x.data::jsonb, x.ts::timestamptz
           FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[]) AS x(sub, id, data, ts)
           ON CONFLICT (user_sub, id) DO UPDATE SET data = EXCLUDED.data`,
          [
            subs.slice(i, i + chunkSize),
            ids.slice(i, i + chunkSize),
            jsons.slice(i, i + chunkSize),
            ts.slice(i, i + chunkSize),
          ]
        );
      }
    }
  }

  const pocketSubs = full ? Object.keys(db.pinPockets) : Array.from(dirty.pinPocketSubs);
  if (pocketSubs.length > 0) {
    const subs: string[] = [];
    const pins: string[] = [];
    const jsons: string[] = [];
    const ts: string[] = [];
    for (const sub of pocketSubs) {
      const items = db.pinPockets[sub] || [];
      for (const item of items) {
        if (!item?.pin) continue;
        subs.push(sub);
        pins.push(item.pin.toUpperCase());
        jsons.push(safeJsonForPg(item));
        ts.push(safeIsoTs(item.savedAt));
      }
    }
    if (pins.length > 0) {
      const chunkSize = 250;
      for (let i = 0; i < pins.length; i += chunkSize) {
        await pool.query(
          `INSERT INTO kra_pin_pockets (user_sub, pin, data, saved_at)
           SELECT x.sub, x.pin, x.data::jsonb, x.ts::timestamptz
           FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[]) AS x(sub, pin, data, ts)
           ON CONFLICT (user_sub, pin) DO UPDATE SET data = EXCLUDED.data, saved_at = EXCLUDED.saved_at`,
          [
            subs.slice(i, i + chunkSize),
            pins.slice(i, i + chunkSize),
            jsons.slice(i, i + chunkSize),
            ts.slice(i, i + chunkSize),
          ]
        );
      }
    }
  }

  const txKeys = full ? Object.keys(db.transactions) : Array.from(dirty.transactions);
  if (txKeys.length > 0) {
    const ids: string[] = [];
    const jsons: string[] = [];
    const ts: string[] = [];
    for (const k of txKeys) {
      const tx = db.transactions[k];
      if (!tx) continue;
      ids.push(k);
      jsons.push(safeJsonForPg(tx));
      ts.push(safeIsoTs(tx.createdAt));
    }
    if (ids.length > 0) {
      await upsertPairsJsonb(
        pool,
        `INSERT INTO kra_transactions (reference, data, created_at)
         SELECT x.id, x.data::jsonb, x.ts::timestamptz
         FROM UNNEST($1::text[], $2::text[], $3::text[]) AS x(id, data, ts)
         ON CONFLICT (reference) DO UPDATE SET data = EXCLUDED.data`,
        ids,
        jsons,
        ts
      );
    }
  }

  const licKeys = full ? Object.keys(db.licenses) : Array.from(dirty.licenses);
  if (licKeys.length > 0) {
    const ids: string[] = [];
    const jsons: string[] = [];
    const ts: string[] = [];
    for (const k of licKeys) {
      const lic = db.licenses[k];
      if (!lic) continue;
      ids.push(k);
      jsons.push(safeJsonForPg(lic));
      ts.push(safeIsoTs(lic.createdAt));
    }
    if (ids.length > 0) {
      await upsertPairsJsonb(
        pool,
        `INSERT INTO kra_licenses (license_key, data, created_at)
         SELECT x.id, x.data::jsonb, x.ts::timestamptz
         FROM UNNEST($1::text[], $2::text[], $3::text[]) AS x(id, data, ts)
         ON CONFLICT (license_key) DO UPDATE SET data = EXCLUDED.data`,
        ids,
        jsons,
        ts
      );
    }
  }

  const apiKeyIds = full ? Object.keys(db.developerApiKeys) : Array.from(dirty.developerApiKeys);
  if (apiKeyIds.length > 0) {
    const ids: string[] = [];
    const jsons: string[] = [];
    const ts: string[] = [];
    for (const k of apiKeyIds) {
      const keyObj = db.developerApiKeys[k];
      if (!keyObj) continue;
      ids.push(k);
      jsons.push(safeJsonForPg(keyObj));
      ts.push(safeIsoTs(keyObj.createdAt));
    }
    if (ids.length > 0) {
      await upsertPairsJsonb(
        pool,
        `INSERT INTO kra_api_keys (id, data, created_at)
         SELECT x.id, x.data::jsonb, x.ts::timestamptz
         FROM UNNEST($1::text[], $2::text[], $3::text[]) AS x(id, data, ts)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
        ids,
        jsons,
        ts
      );
    }
  }

  const notifList = full
    ? db.adminNotifications
    : db.adminNotifications.filter((n) => n?.id && dirty.adminNotificationIds.has(n.id));
  if (notifList.length > 0) {
    const ids: string[] = [];
    const jsons: string[] = [];
    const ts: string[] = [];
    for (const n of notifList) {
      if (!n?.id) continue;
      ids.push(n.id);
      jsons.push(safeJsonForPg(n));
      ts.push(safeIsoTs(n.createdAt));
    }
    if (ids.length > 0) {
      await upsertPairsJsonb(
        pool,
        `INSERT INTO kra_admin_notifications (id, data, created_at)
         SELECT x.id, x.data::jsonb, x.ts::timestamptz
         FROM UNNEST($1::text[], $2::text[], $3::text[]) AS x(id, data, ts)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
        ids,
        jsons,
        ts
      );
    }
  }

  const serviceOrderList = full
    ? db.serviceOrders || []
    : (db.serviceOrders || []).filter((o) => o?.id && dirty.serviceOrderIds.has(o.id));
  if (serviceOrderList.length > 0) {
    const ids: string[] = [];
    const jsons: string[] = [];
    const ts: string[] = [];
    for (const o of serviceOrderList) {
      if (!o?.id) continue;
      ids.push(o.id);
      jsons.push(safeJsonForPg(o));
      ts.push(safeIsoTs(o.createdAt));
    }
    if (ids.length > 0) {
      await upsertPairsJsonb(
        pool,
        `INSERT INTO kra_service_orders (id, data, created_at)
         SELECT x.id, x.data::jsonb, x.ts::timestamptz
         FROM UNNEST($1::text[], $2::text[], $3::text[]) AS x(id, data, ts)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
        ids,
        jsons,
        ts
      );
    }
  }

  const pushIds = full
    ? Object.keys(db.pushSubscriptions || {})
    : Array.from(dirty.pushSubscriptionIds);
  if (pushIds.length > 0) {
    const ids: string[] = [];
    const jsons: string[] = [];
    const ts: string[] = [];
    for (const k of pushIds) {
      const p = db.pushSubscriptions?.[k];
      if (!p) continue;
      ids.push(k);
      jsons.push(safeJsonForPg(p));
      ts.push(safeIsoTs(p.updatedAt));
    }
    if (ids.length > 0) {
      await upsertPairsJsonb(
        pool,
        `INSERT INTO kra_push_subscriptions (id, data, updated_at)
         SELECT x.id, x.data::jsonb, x.ts::timestamptz
         FROM UNNEST($1::text[], $2::text[], $3::text[]) AS x(id, data, ts)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        ids,
        jsons,
        ts
      );
    }
  }

  const ledgerKeys = full
    ? Object.keys(db.emailFreeLedger || {})
    : Array.from(dirty.emailLedgerKeys);
  if (ledgerKeys.length > 0) {
    const ids: string[] = [];
    const jsons: string[] = [];
    const ts: string[] = [];
    for (const k of ledgerKeys) {
      const entry = db.emailFreeLedger?.[k];
      if (!entry) continue;
      ids.push(k);
      jsons.push(safeJsonForPg(entry));
      ts.push(safeIsoTs(entry.updatedAt));
    }
    if (ids.length > 0) {
      await upsertPairsJsonb(
        pool,
        `INSERT INTO kra_email_free_ledger (email_key, data, updated_at)
         SELECT x.id, x.data::jsonb, x.ts::timestamptz
         FROM UNNEST($1::text[], $2::text[], $3::text[]) AS x(id, data, ts)
         ON CONFLICT (email_key) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        ids,
        jsons,
        ts
      );
    }
  }

  if (full || dirty.metaDirty) {
    const metaEntries: Array<[string, any]> = [
      ['deletedEventIds', db.deletedEventIds || []],
      ['deletedActivityKeys', db.deletedActivityKeys || []],
      ['deletedPocketKeys', db.deletedPocketKeys || []],
      ['deletedUserSubs', db.deletedUserSubs || []],
      ['deletedServiceOrderIds', db.deletedServiceOrderIds || []],
    ];
    if (db.visitorsClearedAt) {
      metaEntries.push(['visitorsClearedAt', db.visitorsClearedAt]);
    }
    if (db.vapidKeys) {
      metaEntries.push(['vapidKeys', db.vapidKeys]);
    }
    if (db.featureFlags) {
      metaEntries.push(['featureFlags', db.featureFlags]);
    }

    const keys = metaEntries.map(([k]) => k);
    const values = metaEntries.map(([, v]) => safeJsonForPg(v));
    await pool.query(
      `INSERT INTO kra_meta (key, value, updated_at)
       SELECT x.k, x.v::jsonb, NOW()
       FROM UNNEST($1::text[], $2::text[]) AS x(k, v)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [keys, values]
    );
  }
}

// ==========================================
// 2. Sharded Key Serialization (Upstash KV REST, Redis ioredis, Vercel Blob)
// ==========================================

const LEGACY_KV_DB_KEY = 'kra_checker_admin_db_v1';
const SHARD_KEYS = {
  core: 'kra_checker_core_v2',
  visitors: 'kra_checker_visitors_v2',
  logs: 'kra_checker_logs_v2',
  events: 'kra_checker_events_v2',
} as const;

function encodeCompressedShard(obj: Partial<PersistableDatabase>): string {
  const json = JSON.stringify(obj);
  if (json.length < 1024) return json;
  return `gz1:${zlib.gzipSync(Buffer.from(json, 'utf8')).toString('base64')}`;
}

function decodeShardString(raw: string): Partial<PersistableDatabase> | null {
  let jsonText = raw;
  if (raw.startsWith('gz1:')) {
    const buf = Buffer.from(raw.slice(4), 'base64');
    jsonText = zlib.gunzipSync(buf).toString('utf8');
  }
  const parsed = JSON.parse(jsonText) as Partial<PersistableDatabase>;
  return parsed && typeof parsed === 'object' ? parsed : null;
}

function getDirtyShardNames(dirty: DirtyMutationBatch): Array<keyof typeof SHARD_KEYS> {
  if (dirty.fullSync || dirty.clearScopes.has('all')) {
    return ['core', 'visitors', 'logs', 'events'];
  }
  const selected = new Set<keyof typeof SHARD_KEYS>();
  if (
    dirty.users.size > 0 ||
    dirty.transactions.size > 0 ||
    dirty.licenses.size > 0 ||
    dirty.developerApiKeys.size > 0 ||
    dirty.adminNotificationIds.size > 0 ||
    dirty.serviceOrderIds.size > 0 ||
    dirty.pinPocketSubs.size > 0 ||
    dirty.pushSubscriptionIds.size > 0 ||
    dirty.emailLedgerKeys.size > 0 ||
    dirty.metaDirty ||
    dirty.deletePocketKeys.size > 0 ||
    dirty.deleteUserSubs.size > 0 ||
    dirty.deleteNotifIds.size > 0 ||
    dirty.deleteServiceOrderIds.size > 0 ||
    dirty.deletePushIds.size > 0 ||
    dirty.clearScopes.has('serviceOrders')
  ) {
    selected.add('core');
  }
  if (dirty.visitors.size > 0 || dirty.clearScopes.has('visitors')) {
    selected.add('visitors');
  }
  if (
    dirty.activityLogSubs.size > 0 ||
    dirty.deleteActivityKeys.size > 0 ||
    dirty.deleteUserSubs.size > 0 ||
    dirty.deleteEventIds.size > 0 ||
    dirty.clearScopes.has('userLogs')
  ) {
    selected.add('logs');
  }
  if (
    dirty.systemEventIds.size > 0 ||
    dirty.deleteEventIds.size > 0 ||
    dirty.clearScopes.has('events')
  ) {
    selected.add('events');
  }
  if (selected.size === 0) {
    return ['core', 'visitors', 'logs', 'events'];
  }
  return Array.from(selected);
}

function buildShards(db: PersistableDatabase, dirty?: DirtyMutationBatch): Record<keyof typeof SHARD_KEYS, string> | Partial<Record<keyof typeof SHARD_KEYS, string>> {
  const core: Partial<PersistableDatabase> = {
    users: db.users,
    transactions: db.transactions,
    licenses: db.licenses,
    developerApiKeys: db.developerApiKeys,
    adminNotifications: db.adminNotifications,
    serviceOrders: db.serviceOrders,
    pinPockets: db.pinPockets,
    deletedEventIds: db.deletedEventIds,
    deletedActivityKeys: db.deletedActivityKeys,
    deletedPocketKeys: db.deletedPocketKeys,
    deletedUserSubs: db.deletedUserSubs,
    deletedServiceOrderIds: db.deletedServiceOrderIds,
    emailFreeLedger: db.emailFreeLedger,
    visitorsClearedAt: db.visitorsClearedAt,
    vapidKeys: db.vapidKeys,
    pushSubscriptions: db.pushSubscriptions,
    featureFlags: db.featureFlags,
  };
  const targetShards = dirty ? getDirtyShardNames(dirty) : (['core', 'visitors', 'logs', 'events'] as const);
  const out: Partial<Record<keyof typeof SHARD_KEYS, string>> = {};
  for (const name of targetShards) {
    if (name === 'core') out.core = encodeCompressedShard(core);
    if (name === 'visitors') out.visitors = encodeCompressedShard({ visitors: db.visitors });
    if (name === 'logs') out.logs = encodeCompressedShard({ activityLogs: db.activityLogs });
    if (name === 'events') out.events = encodeCompressedShard({ systemEvents: db.systemEvents });
  }
  return out;
}

function parseShardedPayloads(values: Array<string | null | undefined>): Partial<PersistableDatabase> | null {
  const merged: Partial<PersistableDatabase> = {};
  let foundAny = false;

  for (const raw of values) {
    if (!raw || typeof raw !== 'string') continue;
    try {
      const parsed = decodeShardString(raw);
      if (parsed) {
        Object.assign(merged, parsed);
        foundAny = true;
      }
    } catch {
      // Ignore malformed shard
    }
  }

  return foundAny ? merged : null;
}

async function execKvRestCommand(
  kv: { url: string; token: string },
  command: unknown[],
  timeoutMs = 7000
): Promise<any> {
  const res = await fetch(kv.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${kv.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text().catch(() => '');
  let json: any = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  if (!res.ok) {
    throw new Error(json?.error || text.slice(0, 140) || `KV REST HTTP ${res.status}`);
  }
  if (json?.error) {
    throw new Error(String(json.error));
  }
  return json?.result;
}

async function loadFromKvRest(kv: { url: string; token: string }): Promise<Partial<PersistableDatabase> | null> {
  const keys = [
    SHARD_KEYS.core,
    SHARD_KEYS.visitors,
    SHARD_KEYS.logs,
    SHARD_KEYS.events,
    LEGACY_KV_DB_KEY,
  ];
  const result = await execKvRestCommand(kv, ['MGET', ...keys], 6500);
  const arr = Array.isArray(result) ? result : [];
  const [coreRaw, visitorsRaw, logsRaw, eventsRaw, legacyRaw] = arr;

  const sharded = parseShardedPayloads([coreRaw, visitorsRaw, logsRaw, eventsRaw]);
  if (sharded) return sharded;
  return parseShardedPayloads([legacyRaw]);
}

async function persistToKvRest(
  kv: { url: string; token: string },
  db: PersistableDatabase,
  dirty: DirtyMutationBatch
): Promise<void> {
  const shards = buildShards(db, dirty);
  const commands: Array<[string, string, string]> = [];
  for (const [name, payload] of Object.entries(shards) as Array<[keyof typeof SHARD_KEYS, string | undefined]>) {
    if (typeof payload === 'string') {
      commands.push(['SET', SHARD_KEYS[name], payload]);
    }
  }
  if (commands.length === 0) return;

  const totalPipelineBytes = commands.reduce((sum, cmd) => sum + cmd[2].length, 0);
  if (commands.length > 1 && totalPipelineBytes < 450_000) {
    const res = await fetch(`${kv.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${kv.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(7000),
    });
    const text = await res.text().catch(() => '');
    let json: any = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    if (!res.ok) {
      throw new Error(json?.error || text.slice(0, 140) || `KV REST pipeline HTTP ${res.status}`);
    }
    if (Array.isArray(json)) {
      const cmdErr = json.find((item: any) => item?.error);
      if (cmdErr?.error) {
        throw new Error(String(cmdErr.error));
      }
    } else if (json?.error) {
      throw new Error(String(json.error));
    }
    return;
  }

  for (const cmd of commands) {
    await execKvRestCommand(kv, cmd, 7500);
  }
}

function getRedisClient(redisUrl: string): Redis {
  if (!global._kraRedisClient) {
    const isTls = redisUrl.startsWith('rediss://');
    const client = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      connectTimeout: 6000,
      lazyConnect: true,
      tls: isTls ? { rejectUnauthorized: false } : undefined,
    });
    client.on('error', (err) => {
      console.warn('[Redis] Connection warning:', err.message);
    });
    global._kraRedisClient = client;
  }
  return global._kraRedisClient;
}

async function loadFromRedis(redisUrl: string): Promise<Partial<PersistableDatabase> | null> {
  const client = getRedisClient(redisUrl);
  const values = await client.mget(
    SHARD_KEYS.core,
    SHARD_KEYS.visitors,
    SHARD_KEYS.logs,
    SHARD_KEYS.events,
    LEGACY_KV_DB_KEY
  );
  const [coreRaw, visitorsRaw, logsRaw, eventsRaw, legacyRaw] = values;
  const sharded = parseShardedPayloads([coreRaw, visitorsRaw, logsRaw, eventsRaw]);
  if (sharded) return sharded;
  return parseShardedPayloads([legacyRaw]);
}

async function persistToRedis(
  redisUrl: string,
  db: PersistableDatabase,
  dirty: DirtyMutationBatch
): Promise<void> {
  const client = getRedisClient(redisUrl);
  const shards = buildShards(db, dirty);
  const entries = (Object.entries(shards) as Array<[keyof typeof SHARD_KEYS, string | undefined]>).filter(
    ([, v]) => typeof v === 'string'
  ) as Array<[keyof typeof SHARD_KEYS, string]>;
  if (entries.length === 0) return;

  const tx = client.multi();
  for (const [name, payload] of entries) {
    tx.set(SHARD_KEYS[name], payload);
  }
  const results = await tx.exec();
  if (!results) {
    throw new Error('Redis transaction aborted without results.');
  }
  for (const [cmdErr] of results) {
    if (cmdErr) {
      throw cmdErr;
    }
  }
}

// ==========================================
// 3. Encrypted Vercel Blob Store (Public & Private Stores)
// ==========================================

const BLOB_PATH = 'kra-checker-state/db-v2.enc';

function deriveBlobAesKeys(token: string): Buffer[] {
  const seeds = Array.from(
    new Set(
      [
        process.env.SESSION_SECRET,
        process.env.LOGIN_CLIENT_SECRET,
        process.env.PAYSTACK_SECRET_KEY,
        '',
      ].filter((v): v is string => typeof v === 'string')
    )
  );
  const keys: Buffer[] = [];
  for (const seed of seeds) {
    if (seed) {
      keys.push(crypto.createHash('sha256').update(`kra-blob-enc-v1:${seed}:${token}`).digest());
    }
  }
  // Always include token-only fallback so env secret rotation cannot lock out existing blobs
  keys.push(crypto.createHash('sha256').update(`kra-blob-enc-v1:${token}:${token}`).digest());
  return keys;
}

function encryptBlobJson(plaintext: string, token: string): string {
  const iv = crypto.randomBytes(12);
  const key = deriveBlobAesKeys(token)[0];
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64'),
  });
}

function decryptBlobJson(raw: string, token: string): Partial<PersistableDatabase> {
  const parsed = JSON.parse(raw);
  if (parsed?.v === 1 && parsed.iv && parsed.tag && parsed.data) {
    const iv = Buffer.from(parsed.iv, 'base64');
    const tag = Buffer.from(parsed.tag, 'base64');
    const data = Buffer.from(parsed.data, 'base64');
    let lastErr: unknown;
    for (const key of deriveBlobAesKeys(token)) {
      try {
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAuthTag(tag);
        const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
        return JSON.parse(plain) as Partial<PersistableDatabase>;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('Unable to decrypt Vercel Blob state');
  }
  return parsed as Partial<PersistableDatabase>;
}

async function readStreamText(stream: ReadableStream<Uint8Array>): Promise<string> {
  return await new Response(stream).text();
}

async function loadFromVercelBlob(token: string): Promise<Partial<PersistableDatabase> | null> {
  const accessOrder: Array<'public' | 'private'> =
    global._kraBlobAccessMode === 'private' ? ['private', 'public'] : ['public', 'private'];

  for (const access of accessOrder) {
    try {
      const res = await get(BLOB_PATH, { access, useCache: false, token });
      if (!res || res.statusCode !== 200 || !res.stream) continue;
      global._kraBlobAccessMode = access;
      const raw = await readStreamText(res.stream as unknown as ReadableStream<Uint8Array>);
      if (!raw.trim()) return null;
      return decryptBlobJson(raw, token);
    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('private') || msg.includes('public') || msg.includes('access')) {
        continue;
      }
      if (msg.includes('not found') || err?.status === 404) {
        return null;
      }
      // Fall through to list() fallback below if get() failed unexpectedly
    }
  }

  const { blobs } = await list({ prefix: BLOB_PATH, limit: 1, token });
  const match = blobs.find((b) => b.pathname === BLOB_PATH) || blobs[0];
  if (!match?.url) return null;

  let res = await fetch(`${match.url}?t=${Date.now()}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok && (res.status === 401 || res.status === 403)) {
    res = await fetch(`${match.url}?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      global._kraBlobAccessMode = 'private';
    }
  }
  if (!res.ok) {
    throw new Error(`Vercel Blob read failed (HTTP ${res.status})`);
  }
  const raw = await res.text();
  if (!raw.trim()) return null;
  return decryptBlobJson(raw, token);
}

async function persistToVercelBlob(token: string, db: PersistableDatabase): Promise<void> {
  const encrypted = encryptBlobJson(JSON.stringify(db), token);
  const preferredAccess = global._kraBlobAccessMode || 'public';
  try {
    await put(BLOB_PATH, encrypted, {
      access: preferredAccess,
      allowOverwrite: true,
      addRandomSuffix: false,
      contentType: 'application/json',
      token,
    });
    global._kraBlobAccessMode = preferredAccess;
  } catch (err: any) {
    const msg = String(err?.message || '').toLowerCase();
    const fallbackAccess = preferredAccess === 'public' ? 'private' : 'public';
    if (msg.includes('private') || msg.includes('public') || msg.includes('access')) {
      await put(BLOB_PATH, encrypted, {
        access: fallbackAccess,
        allowOverwrite: true,
        addRandomSuffix: false,
        contentType: 'application/json',
        token,
      });
      global._kraBlobAccessMode = fallbackAccess;
      return;
    }
    throw err;
  }
}

// ==========================================
// Unified Cloud Read / Write Entry Points & Live Roundtrip Self-Test
// ==========================================

export async function loadCloudDatabase(): Promise<{
  backend: DatabaseBackendKind;
  data: Partial<PersistableDatabase> | null;
}> {
  const info = getActiveDatabaseBackendInfo();

  try {
    if (info.kind === 'postgres') {
      const pool = getPgPool();
      if (!pool) return { backend: info.kind, data: null };
      const data = await loadFromPostgres(pool);
      recordSyncLoadSuccess();
      return { backend: 'postgres', data };
    }

    if (info.kind === 'kv-rest') {
      const kv = detectKvRestConfig();
      if (!kv) return { backend: info.kind, data: null };
      const data = await loadFromKvRest(kv);
      recordSyncLoadSuccess();
      return { backend: 'kv-rest', data };
    }

    if (info.kind === 'redis') {
      const redis = detectRedisUrlConfig();
      if (!redis) return { backend: info.kind, data: null };
      const data = await loadFromRedis(redis.url);
      recordSyncLoadSuccess();
      return { backend: 'redis', data };
    }

    if (info.kind === 'vercel-blob') {
      const blob = detectVercelBlobConfig();
      if (!blob) return { backend: info.kind, data: null };
      const data = await loadFromVercelBlob(blob.token);
      recordSyncLoadSuccess();
      return { backend: 'vercel-blob', data };
    }

    return { backend: info.kind, data: null };
  } catch (err) {
    recordSyncFailure('load', err);
    throw err;
  }
}

export async function persistCloudDatabase(
  db: PersistableDatabase,
  dirty: DirtyMutationBatch
): Promise<boolean> {
  const info = getActiveDatabaseBackendInfo();

  try {
    if (info.kind === 'postgres') {
      const pool = getPgPool();
      if (!pool) return false;
      await persistToPostgres(pool, db, dirty);
      recordSyncWriteSuccess();
      return true;
    }

    if (info.kind === 'kv-rest') {
      const kv = detectKvRestConfig();
      if (!kv) return false;
      await persistToKvRest(kv, db, dirty);
      recordSyncWriteSuccess();
      return true;
    }

    if (info.kind === 'redis') {
      const redis = detectRedisUrlConfig();
      if (!redis) return false;
      await persistToRedis(redis.url, db, dirty);
      recordSyncWriteSuccess();
      return true;
    }

    if (info.kind === 'vercel-blob') {
      const blob = detectVercelBlobConfig();
      if (!blob) return false;
      await persistToVercelBlob(blob.token, db);
      recordSyncWriteSuccess();
      return true;
    }

    return false;
  } catch (err) {
    recordSyncFailure('write', err);
    throw err;
  }
}

export async function runCloudDatabaseSaveTest(): Promise<{
  ok: boolean;
  backend: DatabaseBackendInfo;
  latencyMs: number;
  details: string;
  error?: string;
}> {
  const backend = getActiveDatabaseBackendInfo();
  const start = Date.now();
  const probeStamp = new Date().toISOString();

  try {
    if (backend.kind === 'postgres') {
      const pool = getPgPool();
      if (!pool) throw new Error('PostgreSQL pool could not be initialized.');
      await ensurePgSchema(pool);
      const probeJson = JSON.stringify({ ok: true, testedAt: probeStamp });
      await pool.query(
        `INSERT INTO kra_meta (key, value, updated_at)
         VALUES ('db_health_probe', $1::text::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [probeJson]
      );
      const checkRes = await pool.query(`SELECT value FROM kra_meta WHERE key = 'db_health_probe'`);
      if (checkRes.rows[0]?.value?.testedAt !== probeStamp) {
        throw new Error('PostgreSQL write did not read back the expected probe timestamp.');
      }
      recordSyncWriteSuccess();
      return {
        ok: true,
        backend,
        latencyMs: Date.now() - start,
        details: `Verified live PostgreSQL write & read-back (${backend.envHint || 'POSTGRES_URL'}).`,
      };
    }

    if (backend.kind === 'kv-rest') {
      const kv = detectKvRestConfig();
      if (!kv) throw new Error('KV REST credentials not found.');
      const probeKey = 'kra_checker_health_probe_v1';
      await execKvRestCommand(kv, ['SET', probeKey, probeStamp, 'EX', '120'], 6000);
      const readBack = await execKvRestCommand(kv, ['GET', probeKey], 6000);
      if (readBack !== probeStamp) {
        throw new Error('KV REST write did not read back the expected probe value.');
      }
      recordSyncWriteSuccess();
      return {
        ok: true,
        backend,
        latencyMs: Date.now() - start,
        details: `Verified live Upstash/KV REST write & read-back (${backend.envHint}).`,
      };
    }

    if (backend.kind === 'redis') {
      const redis = detectRedisUrlConfig();
      if (!redis) throw new Error('Redis URL not found.');
      const client = getRedisClient(redis.url);
      const probeKey = 'kra_checker_health_probe_v1';
      await client.set(probeKey, probeStamp, 'EX', 120);
      const readBack = await client.get(probeKey);
      if (readBack !== probeStamp) {
        throw new Error('Redis write did not read back the expected probe value.');
      }
      recordSyncWriteSuccess();
      return {
        ok: true,
        backend,
        latencyMs: Date.now() - start,
        details: `Verified live Redis write & read-back (${backend.envHint}).`,
      };
    }

    if (backend.kind === 'vercel-blob') {
      const blob = detectVercelBlobConfig();
      if (!blob) throw new Error('Vercel Blob token not found.');
      const probePath = 'kra-checker-state/health-probe.json';
      const preferredAccess = global._kraBlobAccessMode || 'public';
      let usedAccess = preferredAccess;
      try {
        await put(probePath, JSON.stringify({ testedAt: probeStamp }), {
          access: usedAccess,
          allowOverwrite: true,
          addRandomSuffix: false,
          contentType: 'application/json',
          token: blob.token,
        });
      } catch (err: any) {
        const msg = String(err?.message || '').toLowerCase();
        if (msg.includes('private') || msg.includes('public') || msg.includes('access')) {
          usedAccess = preferredAccess === 'public' ? 'private' : 'public';
          await put(probePath, JSON.stringify({ testedAt: probeStamp }), {
            access: usedAccess,
            allowOverwrite: true,
            addRandomSuffix: false,
            contentType: 'application/json',
            token: blob.token,
          });
          global._kraBlobAccessMode = usedAccess;
        } else {
          throw err;
        }
      }
      const readRes = await get(probePath, { access: usedAccess, useCache: false, token: blob.token });
      if (!readRes) throw new Error('Vercel Blob probe read-back returned empty.');
      recordSyncWriteSuccess();
      return {
        ok: true,
        backend,
        latencyMs: Date.now() - start,
        details: `Verified live Vercel Blob (${usedAccess}) write & read-back (${backend.envHint}).`,
      };
    }

    return {
      ok: false,
      backend,
      latencyMs: Date.now() - start,
      details:
        backend.kind === 'ephemeral-tmp'
          ? 'No permanent cloud database env var detected on Vercel; saving only to ephemeral /tmp.'
          : 'Running on local disk storage without a cloud database configured.',
      error:
        backend.kind === 'ephemeral-tmp'
          ? 'Connect PostgreSQL, Upstash/Vercel KV, Redis, or Vercel Blob in Vercel Storage/Environment Variables and redeploy.'
          : undefined,
    };
  } catch (err) {
    const sanitized = sanitizeDbErrorMessage(err);
    recordSyncFailure('write', err);
    return {
      ok: false,
      backend,
      latencyMs: Date.now() - start,
      details: `Failed write/read test on ${backend.label}.`,
      error: sanitized,
    };
  }
}
