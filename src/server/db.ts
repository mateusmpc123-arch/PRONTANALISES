import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import mysql from 'mysql2/promise';
import { isProductionStrict } from './security.ts';

function resolveEnvPath(primary: string | undefined, legacy: string | undefined, fallbackFolder: string): string {
  const chosen = primary?.trim() || legacy?.trim();
  return chosen ? path.resolve(chosen) : path.resolve(process.cwd(), fallbackFolder);
}

const DATA_DIR = resolveEnvPath(process.env.DATA_DIR, process.env.PRONTANALISES_DATA_DIR, 'data');
const STORAGE_DIR = resolveEnvPath(process.env.STORAGE_DIR, process.env.PRONTANALISES_STORAGE_DIR, 'storage');

export const CLINICAL_STORAGE_DIR = path.join(STORAGE_DIR, 'clinical_pdfs');
export const PUBLIC_UPLOAD_DIR = path.join(STORAGE_DIR, 'public_uploads');
export const LEGACY_PUBLIC_UPLOAD_DIR = path.resolve(process.cwd(), 'public', 'uploads');
export const BACKUP_STORAGE_DIR = path.join(STORAGE_DIR, 'backups');
export const LOG_STORAGE_DIR = path.join(STORAGE_DIR, 'logs');
export const STORAGE_BASE_DIR = STORAGE_DIR;
export const DATA_BASE_DIR = DATA_DIR;

for (const dir of [STORAGE_DIR, CLINICAL_STORAGE_DIR, PUBLIC_UPLOAD_DIR, BACKUP_STORAGE_DIR, LOG_STORAGE_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

export const DB_PATH = path.join(DATA_DIR, 'prontanalises.db');

export type DbDriver = 'mysql' | 'sqlite';

export interface DbTx {
  driver: DbDriver;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  execute(sql: string, params?: unknown[]): Promise<{ changes: number }>;
}

export interface DbClient extends DbTx {
  transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T>;
  upsertSetting(key: string, value: string): Promise<void>;
  createDatabaseSnapshotBytes(): Promise<{ bytes: Buffer; driver: DbDriver }>;
  verifySnapshotBytes(plain: Buffer): boolean;
}

export function nowUtcSql(): string {
  return toUtcSql(new Date());
}

export function toUtcSql(date: Date): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

export function daysAgoDateStr(days: number): string {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function parseUtcDateMs(value: unknown): number {
  if (!value) return Number.NaN;
  if (value instanceof Date) return value.getTime();
  const str = String(value).trim();
  if (!str) return Number.NaN;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str)) {
    return Date.parse(str.replace(' ', 'T') + 'Z');
  }
  return Date.parse(str);
}

export function isMysqlConfigured(): boolean {
  return Boolean(
    process.env.DB_HOST?.trim() &&
      process.env.DB_NAME?.trim() &&
      process.env.DB_USER?.trim(),
  );
}

function normalizeParams(params: unknown[] = []): unknown[] {
  return params.map((p) => (p === undefined ? null : p));
}

// Quote-aware SQL splitter for running migration files statement-by-statement without multipleStatements=true
export function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let inBacktick = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1] || '';

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }

    if (!inSingleQuote && !inDoubleQuote && !inBacktick) {
      if (ch === '-' && next === '-') {
        inLineComment = true;
        i++;
        continue;
      }
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        i++;
        continue;
      }
    }

    if (ch === "'" && !inDoubleQuote && !inBacktick) {
      if (inSingleQuote && next === "'") {
        current += "''";
        i++;
        continue;
      }
      if (inSingleQuote && sql[i - 1] === '\\') {
        current += ch;
        continue;
      }
      inSingleQuote = !inSingleQuote;
    } else if (ch === '"' && !inSingleQuote && !inBacktick) {
      inDoubleQuote = !inDoubleQuote;
    } else if (ch === '`' && !inSingleQuote && !inDoubleQuote) {
      inBacktick = !inBacktick;
    }

    if (ch === ';' && !inSingleQuote && !inDoubleQuote && !inBacktick) {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = '';
    } else {
      current += ch;
    }
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

declare global {
  var _prontanalisesSqlite: DatabaseSync | undefined;
  var _prontanalisesMysqlPool: mysql.Pool | undefined;
  var _prontanalisesDbClient: DbClient | undefined;
  var _prontanalisesDbInitPromise: Promise<DbClient> | undefined;
}

function createSqliteClient(sqlite: DatabaseSync): DbClient {
  const txObj: DbTx = {
    driver: 'sqlite',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      return sqlite.prepare(sql).all(...(normalizeParams(params) as never[])) as T[];
    },
    async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
      return sqlite.prepare(sql).get(...(normalizeParams(params) as never[])) as T | undefined;
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      const info = sqlite.prepare(sql).run(...(normalizeParams(params) as never[]));
      return { changes: Number(info.changes || 0) };
    },
  };

  return {
    ...txObj,
    async transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(txObj);
        sqlite.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          sqlite.exec('ROLLBACK');
        } catch {
          // ignore rollback errors
        }
        throw err;
      }
    },
    async upsertSetting(key: string, value: string): Promise<void> {
      const now = nowUtcSql();
      sqlite
        .prepare(
          'INSERT INTO site_settings (`key`, `value`, updated_at) VALUES (?, ?, ?) ON CONFLICT(`key`) DO UPDATE SET `value` = excluded.`value`, updated_at = excluded.updated_at',
        )
        .run(key, value, now);
    },
    async createDatabaseSnapshotBytes(): Promise<{ bytes: Buffer; driver: DbDriver }> {
      const stamp = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const tmpPath = path.join(BACKUP_STORAGE_DIR, `tmp_snapshot_${stamp}.sqlite`);
      try {
        sqlite.exec(`VACUUM INTO '${tmpPath.replace(/'/g, "''")}'`);
        const bytes = fs.readFileSync(tmpPath);
        return { bytes, driver: 'sqlite' };
      } finally {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      }
    },
    verifySnapshotBytes(plain: Buffer): boolean {
      if (plain.subarray(0, 15).toString('ascii') === 'SQLite format 3') return true;
      try {
        const parsed = JSON.parse(plain.toString('utf8')) as { format?: string; dbBase64?: string };
        if (parsed.format === 'PRONTANALISES_BUNDLE_V2' && parsed.dbBase64) {
          return Buffer.from(parsed.dbBase64, 'base64').subarray(0, 15).toString('ascii') === 'SQLite format 3';
        }
      } catch {
        return false;
      }
      return false;
    },
  };
}

const SNAPSHOT_TABLE_ORDER = [
  'schema_migrations',
  'roles',
  'permissions',
  'role_permissions',
  'users',
  'profiles',
  'user_roles',
  'sessions',
  'password_reset_tokens',
  'patients',
  'authorized_dependents',
  'specialties',
  'doctors',
  'services',
  'exam_categories',
  'exam_catalog',
  'exam_orders',
  'exam_results',
  'result_documents',
  'result_versions',
  'signed_download_tokens',
  'availability',
  'blocked_slots',
  'holidays',
  'appointments',
  'appointment_status_history',
  'insurance_providers',
  'blog_categories',
  'blog_tags',
  'blog_posts',
  'blog_post_tags',
  'blog_post_versions',
  'media',
  'pages',
  'page_sections',
  'page_versions',
  'banners',
  'menus',
  'site_settings',
  'contact_messages',
  'notifications',
  'privacy_requests',
  'consent_records',
  'audit_logs',
  'integrations',
  'security_events',
  'backups',
];

function createMysqlClient(pool: mysql.Pool): DbClient {
  const wrapQueryable = (q: mysql.Pool | mysql.PoolConnection): DbTx => {
    const runner = q as mysql.PoolConnection;
    return {
      driver: 'mysql',
      async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
        const [rows] = await runner.query(sql, normalizeParams(params) as any[]);
        return rows as T[];
      },
      async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
        const [rows] = await runner.query(sql, normalizeParams(params) as any[]);
        const arr = rows as T[];
        return arr[0];
      },
      async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
        const [result] = await runner.execute(sql, normalizeParams(params) as any[]);
        const header = result as mysql.ResultSetHeader;
        return { changes: Number(header.affectedRows || 0) };
      },
    };
  };

  const baseTx = wrapQueryable(pool);

  return {
    ...baseTx,
    async transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
      const conn = await pool.getConnection();
      await conn.beginTransaction();
      try {
        const result = await fn(wrapQueryable(conn));
        await conn.commit();
        return result;
      } catch (err) {
        try {
          await conn.rollback();
        } catch {
          // ignore rollback error
        }
        throw err;
      } finally {
        conn.release();
      }
    },
    async upsertSetting(key: string, value: string): Promise<void> {
      const now = nowUtcSql();
      await pool.execute(
        'INSERT INTO site_settings (`key`, `value`, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), updated_at = VALUES(updated_at)',
        [key, value, now],
      );
    },
    async createDatabaseSnapshotBytes(): Promise<{ bytes: Buffer; driver: DbDriver }> {
      const tables: Record<string, unknown[]> = {};
      for (const tbl of SNAPSHOT_TABLE_ORDER) {
        const [rows] = await pool.query(`SELECT * FROM \`${tbl}\``);
        tables[tbl] = rows as unknown[];
      }
      const payload = {
        format: 'PRONTANALISES_MYSQL_SNAPSHOT_V1',
        createdAt: new Date().toISOString(),
        tables,
      };
      return {
        bytes: Buffer.from(JSON.stringify(payload), 'utf8'),
        driver: 'mysql',
      };
    },
    verifySnapshotBytes(plain: Buffer): boolean {
      if (plain.subarray(0, 15).toString('ascii') === 'SQLite format 3') return true;
      try {
        const parsed = JSON.parse(plain.toString('utf8')) as {
          format?: string;
          tables?: Record<string, unknown>;
          dbBase64?: string;
        };
        if (parsed.format === 'PRONTANALISES_MYSQL_SNAPSHOT_V1' && Boolean(parsed.tables)) return true;
        if (parsed.format === 'PRONTANALISES_BUNDLE_V2' && parsed.dbBase64) {
          const inner = JSON.parse(Buffer.from(parsed.dbBase64, 'base64').toString('utf8')) as {
            format?: string;
            tables?: Record<string, unknown>;
          };
          return inner.format === 'PRONTANALISES_MYSQL_SNAPSHOT_V1' && Boolean(inner.tables);
        }
        return false;
      } catch {
        return false;
      }
    },
  };
}

async function runMysqlMigrations(pool: mysql.Pool): Promise<void> {
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(64) NOT NULL PRIMARY KEY,
      applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const migrationsDir = path.resolve(process.cwd(), 'migrations');
  if (!fs.existsSync(migrationsDir)) {
    throw new Error('Diretório migrations/ não encontrado.');
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const [appliedRows] = await pool.query('SELECT version FROM schema_migrations');
  const applied = new Set((appliedRows as Array<{ version: string }>).map((r) => r.version));

  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    if (applied.has(version)) continue;

    const sqlText = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const statements = splitSqlStatements(sqlText);
    const conn = await pool.getConnection();
    try {
      for (const stmt of statements) {
        await conn.query(stmt);
      }
      await conn.execute('INSERT IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)', [
        version,
        nowUtcSql(),
      ]);
    } finally {
      conn.release();
    }
  }
}

export interface MysqlConnectionParams {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

export async function testMysqlConnection(
  cfg: MysqlConnectionParams,
): Promise<{ ok: boolean; version?: string; error?: string }> {
  let conn: mysql.Connection | undefined;
  try {
    conn = await mysql.createConnection({
      host: cfg.host.trim(),
      port: Number(cfg.port || 3306),
      database: cfg.database.trim(),
      user: cfg.user.trim(),
      password: cfg.password || '',
      connectTimeout: 5000,
    });
    const [rows] = await conn.query('SELECT VERSION() as version');
    const first = (rows as Array<{ version?: string }>)[0];
    return { ok: true, version: first?.version || 'MySQL/MariaDB' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Não foi possível conectar ao servidor MySQL/MariaDB.',
    };
  } finally {
    if (conn) {
      await conn.end().catch(() => {});
    }
  }
}

export async function attachMysqlFromConfig(cfg: MysqlConnectionParams): Promise<DbClient> {
  if (global._prontanalisesMysqlPool) {
    await global._prontanalisesMysqlPool.end().catch(() => {});
    global._prontanalisesMysqlPool = undefined;
  }
  const pool = mysql.createPool({
    host: cfg.host.trim(),
    port: Number(cfg.port || 3306),
    database: cfg.database.trim(),
    user: cfg.user.trim(),
    password: cfg.password || '',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    charset: 'utf8mb4',
    timezone: 'Z',
    dateStrings: true,
    multipleStatements: false,
  });

  await pool.query('SELECT 1');
  await runMysqlMigrations(pool);
  await pool.execute(
    `INSERT IGNORE INTO integrations (id, slug, name, category, is_enabled, endpoint_url, config_json, documentation)
     VALUES ('int-gemini', 'int-gemini', 'Gemini AI (Opcional)', 'Inteligência Artificial', 0, '', '{}', 'Integração opcional mantida desativada; o site institucional e administrativo não dependem de IA.')`,
  );
  global._prontanalisesMysqlPool = pool;
  global._prontanalisesDbClient = createMysqlClient(pool);
  return global._prontanalisesDbClient;
}

export async function initDb(): Promise<DbClient> {
  if (global._prontanalisesDbClient) {
    return global._prontanalisesDbClient;
  }
  if (global._prontanalisesDbInitPromise) {
    return global._prontanalisesDbInitPromise;
  }

  global._prontanalisesDbInitPromise = (async () => {
    if (isMysqlConfigured()) {
      return attachMysqlFromConfig({
        host: process.env.DB_HOST!.trim(),
        port: Number(process.env.DB_PORT || 3306),
        database: process.env.DB_NAME!.trim(),
        user: process.env.DB_USER!.trim(),
        password: process.env.DB_PASSWORD || '',
      });
    }

    if (isProductionStrict()) {
      throw new Error(
        'Erro crítico de banco de dados: NODE_ENV=production exige MySQL/MariaDB configurado (DB_HOST, DB_NAME, DB_USER e DB_PASSWORD). O fallback automático para SQLite foi bloqueado em produção para evitar perda de dados.',
      );
    }

    fs.mkdirSync(DATA_DIR, { recursive: true });
    const { DatabaseSync } = await import('node:sqlite');
    const sqlite = new DatabaseSync(DB_PATH);
    sqlite.exec('PRAGMA journal_mode = WAL;');
    sqlite.exec('PRAGMA foreign_keys = ON;');
    initSqliteSchema(sqlite);
    seedSqliteInitialData(sqlite);
    sqlite
      .prepare(
        `INSERT OR IGNORE INTO integrations (id, slug, name, category, is_enabled, endpoint_url, config_json, documentation)
         VALUES ('int-gemini', 'int-gemini', 'Gemini AI (Opcional)', 'Inteligência Artificial', 0, '', '{}', 'Integração opcional mantida desativada; o site institucional e administrativo não dependem de IA.')`,
      )
      .run();
    global._prontanalisesSqlite = sqlite;
    global._prontanalisesDbClient = createSqliteClient(sqlite);
    return global._prontanalisesDbClient;
  })();

  try {
    return await global._prontanalisesDbInitPromise;
  } catch (err) {
    global._prontanalisesDbInitPromise = undefined;
    throw err;
  }
}

export function isDbInitialized(): boolean {
  return Boolean(global._prontanalisesDbClient);
}

export function getDb(): DbClient {
  if (!global._prontanalisesDbClient) {
    throw new Error('Banco de dados ainda não inicializado. Aguarde initDb().');
  }
  return global._prontanalisesDbClient;
}

export function getDbDriver(): DbDriver {
  return isMysqlConfigured() ? 'mysql' : 'sqlite';
}

export async function closeDb(): Promise<void> {
  if (global._prontanalisesMysqlPool) {
    await global._prontanalisesMysqlPool.end();
    global._prontanalisesMysqlPool = undefined;
  }
  if (global._prontanalisesSqlite) {
    global._prontanalisesSqlite.close();
    global._prontanalisesSqlite = undefined;
  }
  global._prontanalisesDbClient = undefined;
  global._prontanalisesDbInitPromise = undefined;
}

function initSqliteSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      cpf TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      email_verified INTEGER NOT NULL DEFAULT 0,
      phone_verified INTEGER NOT NULL DEFAULT 0,
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      mfa_secret TEXT,
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      phone TEXT,
      avatar_url TEXT,
      birth_date TEXT,
      address TEXT,
      city TEXT,
      state TEXT,
      postal_code TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      is_staff INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS permissions (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      permission_id TEXT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
      PRIMARY KEY (role_id, permission_id)
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      assigned_by TEXT,
      assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, role_id)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      ip_address TEXT,
      user_agent TEXT,
      mfa_verified INTEGER NOT NULL DEFAULT 0,
      last_active_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS patients (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      full_name TEXT NOT NULL,
      cpf TEXT UNIQUE,
      birth_date TEXT,
      phone TEXT,
      email TEXT,
      insurance_provider_id TEXT,
      identity_validated INTEGER NOT NULL DEFAULT 0,
      activation_code_hash TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS authorized_dependents (
      id TEXT PRIMARY KEY,
      guardian_patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      dependent_patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      relationship TEXT NOT NULL,
      validated_by TEXT REFERENCES users(id),
      validated_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (guardian_patient_id, dependent_patient_id)
    );

    CREATE TABLE IF NOT EXISTS specialties (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS doctors (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      photo_url TEXT,
      specialty_id TEXT REFERENCES specialties(id) ON DELETE SET NULL,
      specialty_label TEXT NOT NULL,
      council_register TEXT NOT NULL,
      rqe TEXT,
      education TEXT,
      experience TEXT,
      biography TEXT,
      available_hours TEXT,
      services_performed TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS services (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      short_description TEXT NOT NULL,
      full_description TEXT NOT NULL,
      category TEXT NOT NULL,
      image_url TEXT,
      icon_name TEXT NOT NULL DEFAULT 'Stethoscope',
      cta_label TEXT NOT NULL DEFAULT 'Veja mais detalhes',
      cta_href TEXT NOT NULL DEFAULT '/exames-laboratoriais',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS exam_categories (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS exam_catalog (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      category_id TEXT NOT NULL REFERENCES exam_categories(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      short_description TEXT NOT NULL,
      purpose TEXT NOT NULL,
      preparation_instructions TEXT NOT NULL,
      fasting_required TEXT NOT NULL,
      sample_type TEXT NOT NULL,
      estimated_turnaround TEXT NOT NULL,
      availability_info TEXT NOT NULL,
      additional_notes TEXT,
      clinically_reviewed INTEGER NOT NULL DEFAULT 1,
      reviewed_by TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS exam_orders (
      id TEXT PRIMARY KEY,
      protocol_number TEXT NOT NULL UNIQUE,
      patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      exam_name TEXT NOT NULL,
      exam_catalog_id TEXT REFERENCES exam_catalog(id) ON DELETE SET NULL,
      requested_at TEXT NOT NULL DEFAULT (datetime('now')),
      collected_at TEXT,
      estimated_delivery_at TEXT,
      status TEXT NOT NULL DEFAULT 'Solicitado',
      notes TEXT,
      created_by TEXT REFERENCES users(id),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS exam_results (
      id TEXT PRIMARY KEY,
      exam_order_id TEXT NOT NULL REFERENCES exam_orders(id) ON DELETE CASCADE,
      patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'Aguardando validação',
      validated_by TEXT REFERENCES users(id),
      validated_at TEXT,
      released_at TEXT,
      rectification_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS result_documents (
      id TEXT PRIMARY KEY,
      exam_result_id TEXT NOT NULL REFERENCES exam_results(id) ON DELETE CASCADE,
      storage_key TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      sha256_hash TEXT NOT NULL,
      version_number INTEGER NOT NULL DEFAULT 1,
      uploaded_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS result_versions (
      id TEXT PRIMARY KEY,
      exam_result_id TEXT NOT NULL REFERENCES exam_results(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL,
      status TEXT NOT NULL,
      changed_by TEXT REFERENCES users(id),
      change_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS signed_download_tokens (
      token_hash TEXT PRIMARY KEY,
      result_document_id TEXT NOT NULL REFERENCES result_documents(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS availability (
      id TEXT PRIMARY KEY,
      service_type TEXT NOT NULL,
      doctor_id TEXT REFERENCES doctors(id) ON DELETE CASCADE,
      day_of_week INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      slot_minutes INTEGER NOT NULL DEFAULT 30,
      max_per_slot INTEGER NOT NULL DEFAULT 2,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS blocked_slots (
      id TEXT PRIMARY KEY,
      block_date TEXT NOT NULL,
      start_time TEXT,
      end_time TEXT,
      doctor_id TEXT REFERENCES doctors(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      created_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS holidays (
      id TEXT PRIMARY KEY,
      holiday_date TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      is_closed INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      protocol_code TEXT NOT NULL UNIQUE,
      patient_id TEXT REFERENCES patients(id) ON DELETE SET NULL,
      patient_name TEXT NOT NULL,
      patient_phone TEXT NOT NULL,
      patient_email TEXT NOT NULL,
      attendance_type TEXT NOT NULL,
      exam_or_specialty TEXT NOT NULL,
      doctor_id TEXT REFERENCES doctors(id) ON DELETE SET NULL,
      preferred_date TEXT NOT NULL,
      preferred_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Aguardando confirmação',
      notes TEXT,
      lgpd_notice_acknowledged INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_appointments_slot ON appointments(preferred_date, preferred_time, doctor_id, status);

    CREATE TABLE IF NOT EXISTS appointment_status_history (
      id TEXT PRIMARY KEY,
      appointment_id TEXT NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
      old_status TEXT,
      new_status TEXT NOT NULL,
      changed_by TEXT REFERENCES users(id),
      reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS insurance_providers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      logo_url TEXT NOT NULL,
      description TEXT,
      is_confirmed INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS blog_categories (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS blog_tags (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS blog_posts (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      excerpt TEXT NOT NULL,
      content_html TEXT NOT NULL,
      cover_image_url TEXT,
      category_id TEXT REFERENCES blog_categories(id) ON DELETE SET NULL,
      author_name TEXT NOT NULL,
      technical_reviewer TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      comments_enabled INTEGER NOT NULL DEFAULT 0,
      meta_title TEXT,
      meta_description TEXT,
      published_at TEXT,
      scheduled_for TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS blog_post_tags (
      post_id TEXT NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
      tag_id TEXT NOT NULL REFERENCES blog_tags(id) ON DELETE CASCADE,
      PRIMARY KEY (post_id, tag_id)
    );

    CREATE TABLE IF NOT EXISTS blog_post_versions (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content_html TEXT NOT NULL,
      saved_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS media (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      url TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      alt_text TEXT,
      uploaded_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pages (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'published',
      meta_title TEXT,
      meta_description TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS page_sections (
      id TEXT PRIMARY KEY,
      page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      section_key TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT,
      body TEXT,
      cta_primary_label TEXT,
      cta_primary_href TEXT,
      cta_secondary_label TEXT,
      cta_secondary_href TEXT,
      image_url TEXT,
      extra_json TEXT,
      is_visible INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS page_versions (
      id TEXT PRIMARY KEY,
      page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      snapshot_json TEXT NOT NULL,
      saved_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS banners (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      description TEXT NOT NULL,
      image_url TEXT,
      cta_primary_label TEXT NOT NULL,
      cta_primary_href TEXT NOT NULL,
      cta_secondary_label TEXT NOT NULL,
      cta_secondary_href TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS menus (
      id TEXT PRIMARY KEY,
      location TEXT NOT NULL,
      label TEXT NOT NULL,
      href TEXT NOT NULL,
      is_external INTEGER NOT NULL DEFAULT 0,
      is_visible INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      consent_accepted INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'Novo',
      assigned_to TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS privacy_requests (
      id TEXT PRIMARY KEY,
      protocol_code TEXT NOT NULL UNIQUE,
      requester_name TEXT NOT NULL,
      requester_email TEXT NOT NULL,
      requester_phone TEXT,
      request_type TEXT NOT NULL,
      details TEXT NOT NULL,
      legal_basis_note TEXT,
      status TEXT NOT NULL DEFAULT 'Recebida',
      handled_by TEXT REFERENCES users(id),
      response_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS consent_records (
      id TEXT PRIMARY KEY,
      subject_identifier TEXT NOT NULL,
      purpose TEXT NOT NULL,
      legal_basis TEXT NOT NULL,
      preferences_json TEXT,
      granted INTEGER NOT NULL DEFAULT 1,
      revoked_at TEXT,
      ip_hash TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      user_email TEXT,
      operation_type TEXT NOT NULL,
      resource TEXT NOT NULL,
      outcome TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      metadata_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS integrations (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 0,
      endpoint_url TEXT,
      config_json TEXT,
      documentation TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS security_events (
      id TEXT PRIMARY KEY,
      severity TEXT NOT NULL,
      event_type TEXT NOT NULL,
      description TEXT NOT NULL,
      ip_address TEXT,
      resolved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS backups (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256_hash TEXT NOT NULL,
      encrypted INTEGER NOT NULL DEFAULT 1,
      created_by TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function seedSqliteInitialData(db: DatabaseSync) {
  const existingSettings = db.prepare('SELECT COUNT(*) as cnt FROM site_settings').get() as { cnt: number };
  if (existingSettings.cnt > 0) return;

  db.exec('BEGIN');
  try {
    const rolesData = [
      ['role-superadmin', 'superadmin', 'Superadministrador', 'Gerencia configurações técnicas, usuários, permissões e integrações sem acesso irrestrito aos laudos.', 1],
      ['role-admin-inst', 'admin_institucional', 'Administrador institucional', 'Gerencia páginas, banners, menus, serviços, informações institucionais e configurações do site.', 1],
      ['role-blog-editor', 'editor_blog', 'Editor de blog', 'Cria, edita e publica conteúdos editoriais. Sem acesso a dados de pacientes ou laudos.', 1],
      ['role-receptionist', 'recepcionista', 'Recepcionista', 'Gerencia solicitações de atendimento, agendamentos e dados cadastrais necessários ao atendimento.', 1],
      ['role-lab-op', 'operador_laboratorial', 'Operador laboratorial', 'Registra exames e envia documentos laboratoriais conforme permissões profissionais.', 1],
      ['role-tech-resp', 'responsavel_tecnico', 'Responsável técnico', 'Confere e autoriza a disponibilização de resultados laboratoriais conforme atribuições legais.', 1],
      ['role-privacy', 'responsavel_privacidade', 'Responsável por privacidade', 'Gerencia solicitações de titulares, registros de tratamento e conformidade LGPD.', 1],
      ['role-patient', 'paciente', 'Paciente', 'Acessa exclusivamente seus próprios resultados, agendamentos e dados cadastrais.', 0],
    ];
    const insertRole = db.prepare('INSERT INTO roles (id, slug, name, description, is_staff) VALUES (?, ?, ?, ?, ?)');
    for (const r of rolesData) insertRole.run(...r);

    const permissionsList = [
      ['perm-cms', 'cms:manage', 'Gerenciar páginas, banners, menus e configurações visuais'],
      ['perm-blog', 'blog:manage', 'Criar, editar e publicar artigos do blog'],
      ['perm-exams-cat', 'exams:catalog', 'Gerenciar catálogo de exames e especialidades'],
      ['perm-doctors', 'doctors:manage', 'Gerenciar corpo clínico e convênios'],
      ['perm-appointments', 'appointments:manage', 'Gerenciar agendamentos, horários e feriados'],
      ['perm-patients-basic', 'patients:basic', 'Visualizar dados cadastrais necessários ao atendimento'],
      ['perm-lab-upload', 'results:upload', 'Registrar pedidos e enviar laudos laboratoriais'],
      ['perm-lab-validate', 'results:validate', 'Validar e liberar laudos laboratoriais'],
      ['perm-users', 'users:manage', 'Gerenciar usuários, perfis e permissões'],
      ['perm-integrations', 'integrations:manage', 'Gerenciar integrações técnicas e SEO'],
      ['perm-lgpd', 'lgpd:manage', 'Gerenciar solicitações de titulares e eventos LGPD'],
      ['perm-audit', 'audit:read', 'Visualizar logs de auditoria e segurança'],
      ['perm-backups', 'backups:manage', 'Gerar e restaurar backups criptografados'],
      ['perm-messages', 'messages:manage', 'Gerenciar mensagens de contato recebidas'],
    ];
    const insertPerm = db.prepare('INSERT INTO permissions (id, code, description) VALUES (?, ?, ?)');
    for (const p of permissionsList) insertPerm.run(...p);

    const rolePermsMap: Record<string, string[]> = {
      'role-superadmin': ['perm-cms', 'perm-blog', 'perm-exams-cat', 'perm-doctors', 'perm-appointments', 'perm-users', 'perm-integrations', 'perm-lgpd', 'perm-audit', 'perm-backups', 'perm-messages'],
      'role-admin-inst': ['perm-cms', 'perm-blog', 'perm-exams-cat', 'perm-doctors', 'perm-integrations', 'perm-messages'],
      'role-blog-editor': ['perm-blog'],
      'role-receptionist': ['perm-appointments', 'perm-patients-basic', 'perm-messages'],
      'role-lab-op': ['perm-exams-cat', 'perm-patients-basic', 'perm-lab-upload'],
      'role-tech-resp': ['perm-exams-cat', 'perm-lab-upload', 'perm-lab-validate'],
      'role-privacy': ['perm-lgpd', 'perm-audit'],
      'role-patient': [],
    };
    const insertRP = db.prepare('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)');
    for (const [roleId, perms] of Object.entries(rolePermsMap)) {
      for (const permId of perms) insertRP.run(roleId, permId);
    }

    const settings: Array<[string, string]> = [
      ['company_name', 'Prontanálises – Medicina Diagnóstica'],
      ['segment', 'Laboratório de análises clínicas e consultas médicas'],
      ['address', 'Av. Capitão Silvio, 61 B – Centro'],
      ['city', 'São Miguel do Guaporé'],
      ['state', 'Rondônia'],
      ['state_abbr', 'RO'],
      ['postal_code', '76932-000'],
      ['country', 'Brasil'],
      ['phone_primary', '(69) 3642-2029'],
      ['phone_whatsapp', '(69) 99311-0907'],
      ['whatsapp_url', 'https://wa.me/556936422029'],
      ['email', 'prontanalises@gmail.com'],
      ['opening_hours', 'Segunda-feira a Sábado, das 06h30 às 17h00'],
      ['opening_hours_detail', 'Segunda a Sexta: 06h30 às 17h00 | Sábado: 06h30 às 12h00'],
      ['results_portal_url', 'https://www.laboratorioprontanalises.com.br/'],
      ['results_mode', 'external'],
      ['instagram_url', 'https://www.instagram.com/prontanalises/'],
      ['facebook_url', 'https://www.facebook.com/profile.php?id=100090144604353'],
      ['logo_url', '/images/original/pront-hor-2.png'],
      ['favicon_url', '/images/original/ICON-PRONT.png'],
      ['primary_color', '#26256c'],
      ['ink_color', '#0c171a'],
      ['surface_tint', '#f2f7f5'],
      ['font_family', 'Rethink Sans'],
      ['cnpj', ''],
      ['technical_director', ''],
      ['counter_exams', ''],
      ['counter_years', ''],
      ['counter_patients', ''],
      ['seo_title', 'Prontanálises Medicina Diagnóstica | Exames e Consultas em São Miguel do Guaporé – RO'],
      ['seo_description', 'A Prontanálises Medicina Diagnóstica oferece exames laboratoriais e consultas médicas em São Miguel do Guaporé, Rondônia. Agende seu atendimento e acesse seus resultados com segurança.'],
      ['gsc_verification', ''],
      ['map_lat', '-11.6939'],
      ['map_lng', '-62.7192'],
      ['pncq_certified_note', 'Controle de Qualidade PNCQ · Plantão 24h · Coletas Domiciliar, Hospitalar e Empresarial'],
    ];
    const insertSetting = db.prepare('INSERT INTO site_settings (`key`, `value`) VALUES (?, ?)');
    for (const [k, v] of settings) insertSetting.run(k, v);

    const menus: Array<[string, string, string, string, number, number, number]> = [
      ['menu-1', 'header', 'Início', '/', 0, 1, 1],
      ['menu-2', 'header', 'Sobre nós', '/sobre-nos', 0, 1, 2],
      ['menu-3', 'header', 'Exames laboratoriais', '/exames-laboratoriais', 0, 1, 3],
      ['menu-4', 'header', 'Consultas médicas', '/consultas-medicas', 0, 1, 4],
      ['menu-5', 'header', 'Corpo clínico', '/corpo-clinico', 0, 1, 5],
      ['menu-6', 'header', 'Convênios', '/convenios', 0, 1, 6],
      ['menu-7', 'header', 'Blog e notícias', '/blog', 0, 1, 7],
      ['menu-8', 'header', 'Contato', '/contato', 0, 1, 8],
      ['menu-9', 'header', 'Área do paciente', '/portal-do-paciente', 0, 1, 9],
    ];
    const insertMenu = db.prepare('INSERT INTO menus (id, location, label, href, is_external, is_visible, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const m of menus) insertMenu.run(...m);

    db.prepare(`
      INSERT INTO banners (id, title, subtitle, description, image_url, cta_primary_label, cta_primary_href, cta_secondary_label, cta_secondary_href, is_active, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)
    `).run(
      'banner-home-1',
      'Diagnósticos rápidos e confiáveis',
      'Exames com segurança, rapidez e acompanhamento profissional.',
      'Na Prontanálises Medicina Diagnóstica, trabalhamos para oferecer um atendimento humanizado, com qualidade e cuidado em todas as etapas.',
      '/images/original/Image-1-1.png',
      'Agendar exame',
      '/agendar',
      'Ver resultados',
      '/resultados-de-exames',
    );

    db.prepare('INSERT INTO pages (id, slug, title, status, meta_title, meta_description) VALUES (?, ?, ?, ?, ?, ?)').run(
      'page-home',
      'home',
      'Página Inicial',
      'published',
      'Prontanálises Medicina Diagnóstica | Exames e Consultas em São Miguel do Guaporé – RO',
      'Exames laboratoriais, consultas médicas, ultrassonografia e exames ocupacionais em São Miguel do Guaporé – RO.',
    );
    db.prepare('INSERT INTO pages (id, slug, title, status, meta_title, meta_description) VALUES (?, ?, ?, ?, ?, ?)').run(
      'page-sobre',
      'sobre-nos',
      'Sobre Nós',
      'published',
      'Sobre a Prontanálises Medicina Diagnóstica | São Miguel do Guaporé – RO',
      'Conheça a história, os valores, o controle de qualidade PNCQ e os diferenciais da Prontanálises Medicina Diagnóstica.',
    );

    const homeSections = [
      ['sec-cards', 'page-home', 'service_cards', 'Atendimento integrado para sua saúde', 'Três pilares de cuidado', null, null, null, null, null, null, null, 1, 1],
      ['sec-about', 'page-home', 'about_us', 'Cuidando da sua saúde com tecnologia, precisão e atendimento humanizado.', 'Sobre nós', 'A Prontanálises Medicina Diagnóstica atua na realização de exames laboratoriais e consultas médicas, oferecendo serviços voltados à prevenção, ao diagnóstico e ao acompanhamento da saúde.\n\nNosso compromisso é proporcionar uma experiência de atendimento acolhedora, com responsabilidade, qualidade e respeito aos nossos pacientes.\n\nValorizamos o cuidado individualizado, a segurança das informações e o aprimoramento contínuo dos nossos serviços.', 'Conheça nossa história', '/sobre-nos', null, null, '/images/original/63-600x525.jpg', JSON.stringify(['Atendimento humanizado', 'Tecnologia laboratorial', 'Cuidado profissional', 'Segurança das informações', 'Compromisso com a qualidade']), 1, 2],
      ['sec-services', 'page-home', 'our_services', 'Sua saúde em boas mãos.', 'Nossos serviços', 'Diagnósticos completos com controle de qualidade PNCQ, coletas domiciliar, hospitalar e empresarial, além de plantão 24h.', null, null, null, null, null, null, 1, 3],
      ['sec-diff', 'page-home', 'differentials', 'Excelência em diagnósticos e cuidado com você.', 'Diferenciais', 'Atuamos com rigor técnico, acolhimento e proteção rigorosa das informações clínicas em todas as etapas do atendimento.', null, null, null, null, null, JSON.stringify(['Atendimento acolhedor', 'Profissionais qualificados', 'Facilidade de agendamento', 'Acesso digital aos resultados', 'Privacidade e proteção de dados', 'Compromisso com a saúde']), 1, 4],
      ['sec-cta', 'page-home', 'booking_cta', 'Precisa realizar exames ou consultas médicas?', 'Agendamento', 'Entre em contato com nossa equipe e encontre as informações necessárias para agendar seu atendimento.', 'Agendar atendimento', '/agendar', 'Falar com nossa equipe', '/contato', null, null, 1, 5],
      ['sec-blog', 'page-home', 'blog_feed', 'Blog & Notícias', 'Conteúdo informativo', 'Orientações sobre preparo de exames, prevenção e cuidados com a saúde.', 'Ver todos os artigos', '/blog', null, null, null, null, 1, 6],
      ['sec-convenios', 'page-home', 'insurance_list', 'Convênios e Parcerias', 'Convênios atendidos', 'Tecnologia, precisão e cuidado profissional para acompanhar sua saúde com segurança.', 'Ver convênios', '/convenios', null, null, null, null, 1, 7],
      ['sec-location', 'page-home', 'location_map', 'Onde estamos em São Miguel do Guaporé', 'Localização', 'Av. Capitão Silvio, 61 B – Centro, São Miguel do Guaporé – RO, CEP 76932-000.', 'Traçar rota', 'https://www.google.com/maps/dir/?api=1&destination=Av.+Capit%C3%A3o+Silvio,+61+B,+S%C3%A3o+Miguel+do+Guapor%C3%A9,+RO,+76932-000', null, null, null, null, 1, 8],
    ];
    const insertSec = db.prepare(`
      INSERT INTO page_sections (id, page_id, section_key, title, subtitle, body, cta_primary_label, cta_primary_href, cta_secondary_label, cta_secondary_href, image_url, extra_json, is_visible, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of homeSections) insertSec.run(...s);

    const servicesData = [
      ['srv-lab', 'exames-laboratoriais', 'Exames Laboratoriais', 'Análises clínicas com precisão, controle de qualidade PNCQ e coletas domiciliar, hospitalar e para empresas.', 'Os exames laboratoriais desempenham um papel fundamental na prevenção, diagnóstico e acompanhamento de diversas doenças. Realizamos análises de sangue, urina, fezes, exames hormonais, toxicológicos e biópsias com agilidade e segurança.', 'Exames laboratoriais', '/images/original/coronavirus-blood-samples-assortment-lab-1275x795.jpg', 'FlaskConical', 'Conhecer exames', '/exames-laboratoriais', 1, 1],
      ['srv-med', 'consultas-medicas', 'Consultas Médicas', 'Atendimento médico qualificado para avaliação clínica, check-up, pré-operatório e orientações preventivas.', 'Manter a saúde em dia começa com a consulta médica. Nossa equipe realiza avaliação individualizada, interpretação de exames, check-ups preventivos e acompanhamento médico contínuo.', 'Consultas médicas', '/images/original/63-600x525.jpg', 'Stethoscope', 'Conhecer consultas', '/consultas-medicas', 1, 2],
      ['srv-usg', 'ultrassonografia-e-imagem', 'Ultrassonografia e Diagnóstico Gráfico', 'Exames de ultrassonografia com e sem Doppler, Eletrocardiograma (ECG), Eletroencefalograma (EEG) e Espirometria.', 'Contamos com estrutura para exames diagnósticos essenciais: ultrassonografia obstétrica, abdominal, tireóide e Doppler, além de ECG, EEG com mapeamento cerebral, espirometria, audiometria e acuidade visual.', 'Diagnóstico por imagem e gráfico', '/images/original/17GB05B68152IlEwCXAU-1275x795.jpg', 'Activity', 'Ver exames diagnósticos', '/exames-laboratoriais', 1, 3],
    ];
    const insertService = db.prepare('INSERT INTO services (id, slug, title, short_description, full_description, category, image_url, icon_name, cta_label, cta_href, is_active, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const srv of servicesData) insertService.run(...srv);

    db.prepare('INSERT INTO specialties (id, slug, name, description, is_active, sort_order) VALUES (?, ?, ?, ?, 1, 1)').run(
      'spec-clinica', 'clinica-medica', 'Clínica Médica', 'Consultas de rotina, check-up, interpretação de exames, avaliação pré-operatória, saúde ocupacional e prevenção.',
    );
    db.prepare('INSERT INTO specialties (id, slug, name, description, is_active, sort_order) VALUES (?, ?, ?, ?, 1, 2)').run(
      'spec-usg', 'ultrassonografia', 'Ultrassonografia', 'Exames de ultrassonografia obstétrica, abdominal, pélvica, mamária, próstata, tireóide e estudos com Doppler.',
    );

    db.prepare(`
      INSERT INTO doctors (id, slug, full_name, photo_url, specialty_id, specialty_label, council_register, rqe, education, experience, biography, available_hours, services_performed, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `).run(
      'doc-sara',
      'dra-sara-r-timm',
      'Dra. Sara R. Timm',
      '/images/original/01.png',
      'spec-usg',
      'Ultrassonografia',
      'CRM/RO 5908',
      '',
      '',
      '',
      'Médica responsável pela realização de exames de ultrassonografia diagnóstica na Prontanálises Medicina Diagnóstica.',
      'Mediante agendamento prévio',
      'Obstétrica 1º, 2º e 3º trimestres; Transvaginal; Abdômen Total; Vias Urinárias; Mamária; Próstata; Tireóide (com e sem Doppler); Região Axilar; Rins e Vias Urinárias; Parede Abdominal; Região Inguinal; Bolsa Testicular (com e sem Doppler); Pelve Feminina; Partes Moles (cisto, lipoma).',
    );

    db.prepare(`
      INSERT INTO doctors (id, slug, full_name, photo_url, specialty_id, specialty_label, council_register, rqe, education, experience, biography, available_hours, services_performed, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `).run(
      'doc-ketury',
      'dra-ketury-naiara',
      'Dra. Kétury Naiara',
      '/images/original/06.png',
      'spec-clinica',
      'Clínica Médica',
      'CRM/RO 9381',
      '',
      '',
      '',
      'Médica atuante em consultas de rotina, check-up preventivo, avaliação pré-operatória e interpretação clínica de exames laboratoriais.',
      'Segunda a Sábado, mediante agendamento',
      'Consulta de Rotina; Check-up; Atestado de Saúde Ocupacional; Prescrições Médicas; Interpretação e Análise de Exames; Avaliação Pré-Operatória; Consultas Preventivas (Câncer de Colo de Útero e Próstata).',
    );

    const examCats: Array<[string, string, string, string, number]> = [
      ['cat-hem', 'hematologia', 'Hematologia', 'Avaliação das células sanguíneas e tipagem sanguínea.', 1],
      ['cat-bio', 'bioquimica', 'Bioquímica', 'Glicemia, perfil lipídico, função renal e hepática.', 2],
      ['cat-hor', 'hormonios', 'Hormônios e Preventivos', 'Avaliações hormonais e exames preventivos como PSA.', 3],
      ['cat-uri', 'urinalise', 'Urinálise', 'Exames de urina para detecção de infecções e avaliação renal.', 4],
      ['cat-tox', 'toxicologia-biopsias', 'Toxicológicos e Biópsias', 'Exames toxicológicos e análises anatomopatológicas.', 5],
      ['cat-img', 'ultrassonografia', 'Ultrassonografia', 'Exames de imagem por ultrassom com e sem Doppler.', 6],
      ['cat-graf', 'cardiologia-neurologia', 'Cardiologia e Neurologia (Gráficos)', 'Eletrocardiograma (ECG) e Eletroencefalograma (EEG).', 7],
      ['cat-ocu', 'medicina-ocupacional', 'Pneumologia e Ocupacionais', 'Espirometria, Audiometria, Acuidade Visual, Admissional, Demissional e Periódico.', 8],
    ];
    const insertCat = db.prepare('INSERT INTO exam_categories (id, slug, name, description, is_active, sort_order) VALUES (?, ?, ?, ?, 1, ?)');
    for (const c of examCats) insertCat.run(...c);

    const examsData: Array<[string, string, string, string, string, string, string, string, string, string, string, string]> = [
      ['ex-hemograma', 'hemograma-completo', 'cat-hem', 'Hemograma Completo', 'Avalia os glóbulos vermelhos, glóbulos brancos e plaquetas no sangue.', 'Auxiliar no diagnóstico e acompanhamento de anemias, infecções, inflamações e alterações hematológicas.', 'Não requer preparo especial. Hidrate-se normalmente antes da coleta.', 'Não obrigatório (dispensa jejum na maioria dos casos; confirme se houver outros exames associados)', 'Sangue total (coleta venosa)', 'Conforme protocolo laboratorial da unidade', 'Segunda a Sábado, a partir das 06h30 (coleta na unidade, domiciliar ou hospitalar)', 'Não suspenda medicamentos de uso contínuo sem orientação médica.'],
      ['ex-tipagem', 'tipagem-sanguinea', 'cat-hem', 'Tipagem Sanguínea (ABO/Rh)', 'Identifica o grupo sanguíneo ABO e o fator Rh.', 'Determinação do tipo sanguíneo para acompanhamento pré-natal, pré-operatório e histórico clínico.', 'Não exige preparo especial.', 'Não exige jejum', 'Sangue total', 'Conforme protocolo laboratorial da unidade', 'Segunda a Sábado, a partir das 06h30', 'Apresentar documento oficial com foto no atendimento.'],
      ['ex-glicemia', 'glicemia', 'cat-bio', 'Glicemia', 'Mede o nível de açúcar (glicose) circulante no sangue.', 'Prevenção, rastreamento e acompanhamento de diabetes mellitus e alterações metabólicas.', 'Evitar ingestão calórica e bebidas açucaradas durante o período de jejum. Água pura pode ser ingerida normalmente.', 'Jejum habitual de 8 a 12 horas, conforme pedido médico', 'Sangue venoso', 'Conforme protocolo laboratorial da unidade', 'Segunda a Sábado, a partir das 06h30', 'Não suspenda medicamentos em uso sem orientação do seu médico.'],
      ['ex-lipidograma', 'colesterol-e-triglicerideos', 'cat-bio', 'Colesterol Total, Frações e Triglicerídeos', 'Avalia os níveis de colesterol total, HDL, LDL e triglicerídeos para saúde cardiovascular.', 'Prevenção de risco cardiovascular e acompanhamento metabólico.', 'Manter alimentação habitual nos dias anteriores, evitar bebidas alcoólicas nas 72 horas prévias quando aplicável e confirmar orientação de jejum com a equipe.', 'Conforme solicitação médica (tradicionalmente 8 a 12 horas ou sem jejum segundo critério clínico)', 'Sangue venoso', 'Conforme protocolo laboratorial da unidade', 'Segunda a Sábado, a partir das 06h30', 'Nunca interrompa medicações contínuas sem orientação médica.'],
      ['ex-renal-hepatica', 'funcao-renal-e-hepatica', 'cat-bio', 'Função Renal e Hepática', 'Avalia marcadores do funcionamento dos rins e do fígado.', 'Investigação preventiva e acompanhamento de tratamentos clínicos.', 'Confirmar com a recepção caso haja combinação com exames que exijam jejum.', 'Jejum recomendado de 8 horas quando associado a perfil metabólico', 'Sangue venoso', 'Conforme protocolo laboratorial da unidade', 'Segunda a Sábado, a partir das 06h30', 'Informe medicamentos em uso no momento da coleta.'],
      ['ex-hormonios', 'exames-hormonais', 'cat-hor', 'Exames Hormonais', 'Dosagem de hormônios para avaliação do equilíbrio endócrino e metabólico.', 'Avaliação da função tireoidiana, saúde reprodutiva, metabólica e acompanhamento clínico.', 'Alguns exames hormonais devem ser colhidos preferencialmente no início da manhã. Confirme orientações específicas no agendamento.', 'Variável conforme o hormônio solicitado', 'Sangue venoso', 'Conforme protocolo laboratorial da unidade', 'Segunda a Sábado, a partir das 06h30', 'Informe uso de reposições hormonais ou medicamentos contínuos.'],
      ['ex-urina', 'exames-de-urina', 'cat-uri', 'Exames de Urina', 'Análise física, química e microscópica da urina.', 'Identificação de infecções urinárias, alterações renais e metabólicas.', 'Realizar higiene íntima prévia e coletar preferencialmente o jato médio da primeira urina da manhã ou conforme orientação da equipe.', 'Não exige jejum', 'Urina (frasco estéril fornecido pelo laboratório)', 'Conforme protocolo laboratorial da unidade', 'Segunda a Sábado, das 06h30 às 17h00', 'Entregar a amostra o quanto antes ao laboratório após a coleta.'],
      ['ex-toxicologico', 'exames-toxicologicos', 'cat-tox', 'Exames Toxicológicos', 'Análise laboratorial toxicológica para finalidades ocupacionais ou regulatórias.', 'Atendimento a exigências trabalhistas, renovação de CNH e medicina do trabalho.', 'Levar documento oficial com foto e CNH (quando aplicável). Não é necessário jejum.', 'Não exige jejum', 'Amostra biológica conforme protocolo oficial', 'Conforme prazo do laboratório de referência', 'Segunda a Sábado, com agendamento', 'Consulte valores e prazos diretamente com nossa recepção.'],
      ['ex-biopsias', 'biopsias', 'cat-tox', 'Biópsias (Anatomopatológico)', 'Recebimento e encaminhamento diagnóstico de amostras para estudo anatomopatológico.', 'Investigação diagnóstica celular e tecidual.', 'Apresentar pedido médico detalhado e amostra devidamente identificada no frasco apropriado.', 'Não aplicável', 'Fragmento tecidual / amostra específica', 'Conforme complexidade da análise', 'Segunda a Sábado, das 06h30 às 17h00', 'Entrar em contato com a equipe para orientações de acondicionamento.'],
      ['ex-usg', 'ultrassonografia-diagnostica', 'cat-img', 'Ultrassonografia (Geral e com Doppler)', 'Exames de ultrassonografia obstétrica (1º, 2º e 3º), transvaginal, abdômen total, vias urinárias, mamária, próstata, tireóide, partes moles e Doppler.', 'Avaliação anatômica e funcional não invasiva por ultrassom.', 'Exames de abdômen total requerem jejum e bexiga cheia; vias urinárias/próstata/pelve requerem ingestão prévia de água. Confirme no agendamento.', 'Variável conforme região examinada (abdômen exige jejum)', 'Exame de imagem realizado em consultório', 'Entrega imediata ou conforme avaliação médica', 'Mediante agendamento com a Dra. Sara R. Timm (CRM/RO 5908)', 'Levar exames de imagem anteriores relacionados, se possuir.'],
      ['ex-ecg', 'eletrocardiograma-ecg', 'cat-graf', 'Eletrocardiograma (ECG)', 'Avalia a atividade elétrica do coração de forma rápida e indolor.', 'Avaliação cardiológica preventiva, pré-operatória e ocupacional.', 'Evitar uso de cremes ou óleos na região do tórax no dia do exame. Usar roupas confortáveis.', 'Não exige jejum', 'Exame gráfico cardiológico', 'Conforme emissão do laudo', 'Mediante agendamento e disponibilidade na unidade', 'Não suspenda medicamentos cardiológicos sem orientação médica.'],
      ['ex-eeg', 'eletroencefalograma-eeg', 'cat-graf', 'Eletroencefalograma (EEG)', 'Avalia a atividade elétrica cerebral, com mapeamento cerebral e finalidade ocupacional.', 'Investigação neurológica e exames ocupacionais específicos.', 'Lavar os cabelos na noite anterior ou no dia do exame apenas com xampu neutro, sem cremes, gel ou condicionador, e manter cabelos secos.', 'Não exige jejum', 'Exame gráfico neurológico', 'Conforme emissão do laudo', 'Mediante agendamento prévio', 'Não suspenda medicações de uso contínuo sem autorização do médico solicitante.'],
      ['ex-espirometria', 'espirometria', 'cat-ocu', 'Espirometria (com Broncodilatador e Ocupacional)', 'Avalia a capacidade respiratória e a função pulmonar.', 'Diagnóstico respiratório e acompanhamento em saúde ocupacional.', 'Evitar refeições muito volumosas, café ou chá preto nas horas que antecedem o exame. Siga orientações da equipe sobre broncodilatadores apenas se prescrito pelo médico.', 'Não exige jejum', 'Exame funcional respiratório', 'Conforme emissão do laudo', 'Mediante agendamento prévio', 'Em caso de dúvidas sobre uso de bombinhas/inaladores, consulte seu médico antes do exame.'],
      ['ex-ocupacionais', 'exames-ocupacionais-audiometria-acuidade', 'cat-ocu', 'Exames Ocupacionais (Admissional, Demissional, Periódico, Audiometria e Acuidade Visual)', 'Bateria completa para saúde do trabalhador e empresas parceiras.', 'Emissão de avaliações ocupacionais admissionais, demissionais, periódicas, audiometria e acuidade visual.', 'Para audiometria, recomenda-se repouso auditivo de 14 horas antes do exame. Levar documento com foto e guia empresarial.', 'Não exige jejum (exceto se combinado com glicemia)', 'Avaliação clínica e ocupacional', 'Conforme protocolo ocupacional', 'Atendimento para empresas e colaboradores mediante agendamento', 'Realizamos coletas e atendimento voltado a empresas.'],
    ];
    const insertExam = db.prepare(`
      INSERT INTO exam_catalog (id, slug, category_id, name, short_description, purpose, preparation_instructions, fasting_required, sample_type, estimated_turnaround, availability_info, additional_notes, clinically_reviewed, reviewed_by, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Equipe Técnica Prontanálises', 1)
    `);
    for (const ex of examsData) insertExam.run(...ex);

    const partners: Array<[string, string, string, string, string, number]> = [
      ['conv-astir', 'ASTIR', 'astir', '/images/original/ASTIR-1.png', 'Associação Tiradentes — convênio confirmado na Prontanálises.', 1],
      ['conv-ad', 'Assembleia de Deus', 'assembleia-de-deus', '/images/original/LogotipoAD.png', 'Parceria e convênio institucional confirmado.', 2],
      ['conv-sttr', 'STTR', 'sttr', '/images/original/STTR-OK.png', 'Sindicato dos Trabalhadores e Trabalhadoras Rurais — convênio confirmado.', 3],
      ['conv-cimcero', 'CIMCERO', 'cimcero', '/images/original/logo_footer.png', 'Consórcio Intermunicipal da Região Centro-Leste de Rondônia — convênio confirmado.', 4],
    ];
    const insertPartner = db.prepare('INSERT INTO insurance_providers (id, name, slug, logo_url, description, is_confirmed, is_active, sort_order) VALUES (?, ?, ?, ?, ?, 1, 1, ?)');
    for (const pt of partners) insertPartner.run(...pt);

    db.prepare('INSERT INTO blog_categories (id, slug, name, description) VALUES (?, ?, ?, ?)').run(
      'bcat-exames', 'exames', 'Exames', 'Orientações sobre preparo, coleta e importância dos exames laboratoriais.'
    );
    db.prepare('INSERT INTO blog_categories (id, slug, name, description) VALUES (?, ?, ?, ?)').run(
      'bcat-prevencao', 'prevencao-e-saude', 'Prevenção e Saúde', 'Artigos informativos sobre prevenção, check-up e consultas médicas.'
    );

    const blogPosts: Array<[string, string, string, string, string, string | null, string, string, string, string | null]> = [
      ['post-rotina', 'por-que-fazer-exames-de-rotina-pode-salvar-sua-vida', 'Por que fazer exames de rotina pode salvar sua vida?', 'Cuidar da saúde vai muito além de procurar um médico apenas quando surgem sintomas. Os exames de rotina são fundamentais para prevenir doenças e garantir qualidade de vida.', '<p>Cuidar da saúde vai muito além de procurar um médico apenas quando surgem sintomas. Os exames de rotina são fundamentais para prevenir doenças e garantir qualidade de vida.</p>\n<p>Muitas doenças se desenvolvem de forma silenciosa, como diabetes, colesterol alto e problemas hormonais. Quando descobertas cedo, as chances de tratamento são muito maiores e mais eficazes.</p>\n<h3>O que são exames de rotina?</h3>\n<p>São exames realizados periodicamente para avaliar o funcionamento do organismo, mesmo quando a pessoa aparentemente está saudável.</p>\n<h3>Quais são os principais exames?</h3>\n<ul><li>Hemograma completo</li><li>Glicemia (açúcar no sangue)</li><li>Colesterol e triglicerídeos</li><li>Exames hormonais</li><li>Função renal e hepática</li></ul>\n<h3>De quanto em quanto tempo fazer?</h3>\n<p>O ideal é realizar pelo menos uma vez por ano, mas isso pode variar de acordo com a idade, histórico familiar e orientação médica.</p>\n<h3>Por que isso é tão importante?</h3>\n<p>Porque identificar um problema no início pode evitar complicações graves no futuro. Cuide da sua saúde hoje. Agende seus exames na Prontanálises e tenha mais tranquilidade para viver bem.</p>', '/images/original/coronavirus-blood-samples-assortment-lab-1275x795.jpg', 'bcat-exames', 'Equipe Prontanálises', 'published', '2025-05-03 09:00:00'],
      ['post-jejum', 'preciso-estar-em-jejum-para-fazer-exame-de-sangue', 'Preciso estar em jejum para fazer exame de sangue?', 'Essa é uma das dúvidas mais comuns entre pacientes. Afinal, todo exame de sangue exige jejum? A resposta é: nem sempre.', '<p>Essa é uma das dúvidas mais comuns entre pacientes. Afinal, todo exame de sangue exige jejum? A resposta é: nem sempre.</p>\n<h3>O que é o jejum para exames?</h3>\n<p>Jejum significa ficar um período sem ingerir alimentos antes da coleta, geralmente de 8 a 12 horas, dependendo do exame.</p>\n<h3>Quais exames exigem jejum?</h3>\n<ul><li>Glicemia</li><li>Colesterol e triglicerídeos (conforme solicitação médica)</li><li>Alguns exames hormonais</li></ul>\n<h3>Quais não precisam de jejum?</h3>\n<ul><li>Hemograma completo</li><li>Tipagem sanguínea</li><li>Alguns exames de rotina</li></ul>\n<h3>O que acontece se não fizer jejum corretamente?</h3>\n<p>Os resultados podem ser alterados, o que pode levar a interpretações erradas e até necessidade de repetir o exame.</p>\n<h3>Dicas importantes</h3>\n<ul><li>Evite bebidas açucaradas</li><li>Pode beber água normalmente</li><li>Siga sempre a orientação do laboratório</li></ul>\n<p>Antes de fazer seu exame, fale com a equipe da Prontanálises e evite erros. Estamos prontos para te orientar.</p>', '/images/original/B7706g4585af6tsZx8nN-1275x795.jpg', 'bcat-exames', 'Equipe Prontanálises', 'published', '2025-04-27 09:00:00'],
      ['post-checkup', 'check-up-completo-quais-exames-voce-realmente-precisa-fazer', 'Check-up completo: quais exames você realmente precisa fazer?', 'Fazer um check-up regularmente é uma das melhores formas de prevenir doenças e manter a saúde em dia. Saiba quais exames costumam ser solicitados.', '<p>Fazer um check-up regularmente é uma das melhores formas de prevenir doenças e manter a saúde em dia. Mas você sabe quais exames realmente são necessários?</p>\n<h3>O que é um check-up?</h3>\n<p>É um conjunto de exames que avaliam o estado geral da saúde, ajudando na prevenção e no diagnóstico precoce de doenças.</p>\n<h3>Exames mais comuns em um check-up</h3>\n<ul><li>Hemograma completo</li><li>Glicemia</li><li>Colesterol total e frações</li><li>Triglicerídeos</li><li>Função renal</li><li>Função hepática</li></ul>\n<h3>Existe diferença entre homens e mulheres?</h3>\n<p>Sim. Alguns exames são específicos, como PSA para homens, exames hormonais femininos e avaliações específicas conforme idade.</p>\n<h3>Quem deve fazer check-up?</h3>\n<p>Todos! Principalmente pessoas acima de 30 anos, quem tem histórico familiar de doenças e pessoas com rotina estressante ou sedentária. Não espere sintomas aparecerem. Faça seu check-up na Prontanálises e cuide da sua saúde com quem entende do assunto.</p>', '/images/original/BgfADJFh60d3HEcAZbQv-1275x795.jpg', 'bcat-exames', 'Equipe Prontanálises', 'published', '2025-04-27 08:30:00'],
      ['post-processo', 'exames-laboratoriais-entenda-como-funciona-o-processo', 'Exames laboratoriais: entenda como funciona o processo', 'Muitas pessoas têm dúvidas ou até receio sobre como funcionam os exames laboratoriais. Entender o processo pode trazer mais tranquilidade e confiança.', '<p>Muitas pessoas têm dúvidas ou até receio sobre como funcionam os exames laboratoriais. Entender o processo pode trazer mais tranquilidade e confiança.</p>\n<h3>Como é feita a coleta?</h3>\n<p>A coleta é simples e rápida. Pode ser realizada com amostras de sangue, urina ou outros materiais, dependendo do exame.</p>\n<h3>O que acontece depois da coleta?</h3>\n<p>As amostras são encaminhadas para análise em equipamentos modernos, garantindo precisão nos resultados.</p>\n<h3>Quanto tempo demora o resultado?</h3>\n<p>Depende do tipo de exame. Alguns ficam prontos no mesmo dia, enquanto outros podem levar alguns dias.</p>\n<h3>Os exames são seguros?</h3>\n<p>Sim. Laboratórios sérios seguem padrões rigorosos de qualidade, garantindo resultados confiáveis.</p>\n<h3>Por que escolher um laboratório de confiança?</h3>\n<p>Porque a precisão do exame é essencial para um diagnóstico correto. Na Prontanálises, você conta com qualidade, agilidade e confiança em cada resultado.</p>', '/images/original/17GB05B68152IlEwCXAU-1275x795.jpg', 'bcat-exames', 'Equipe Prontanálises', 'published', '2025-04-27 08:00:00'],
      ['draft-preparo', 'como-se-preparar-para-exames-laboratoriais', 'Como se preparar para exames laboratoriais', 'Rascunho editorial para revisão técnica sobre boas práticas antes da realização de exames.', '<p>[Rascunho aguardando revisão técnica] Orientações gerais sobre hidratação, jejum, horários de coleta e informe de medicações sem suspensão por conta própria.</p>', null, 'bcat-exames', 'Equipe Editorial', 'draft', null],
      ['draft-prevencao', 'a-importancia-da-prevencao', 'A importância da prevenção', 'Rascunho editorial para revisão técnica sobre medicina preventiva e acompanhamento periódico.', '<p>[Rascunho aguardando revisão técnica] O acompanhamento regular permite identificar alterações precoces com segurança e orientação médica.</p>', null, 'bcat-prevencao', 'Equipe Editorial', 'draft', null],
      ['draft-quando-procurar', 'quando-procurar-atendimento-medico', 'Quando procurar atendimento médico', 'Rascunho editorial para revisão técnica sobre sinais de atenção e consultas preventivas.', '<p>[Rascunho aguardando revisão técnica] Orientações informativas sobre o momento adequado para agendar consulta clínica.</p>', null, 'bcat-prevencao', 'Equipe Editorial', 'draft', null],
      ['draft-resultados-internet', 'como-acessar-resultados-pela-internet', 'Como acessar resultados pela internet', 'Rascunho editorial sobre o passo a passo seguro de acesso ao portal de resultados.', '<p>[Rascunho aguardando revisão técnica] Passo a passo para acessar o portal oficial www.laboratorioprontanalises.com.br com seu protocolo e senha individual.</p>', null, 'bcat-exames', 'Equipe Editorial', 'draft', null],
      ['draft-cuidados-coleta', 'cuidados-antes-da-coleta-de-sangue', 'Cuidados antes da coleta de sangue', 'Rascunho editorial sobre repouso, hidratação e cuidados após a punção venosa.', '<p>[Rascunho aguardando revisão técnica] Recomendações de conforto e segurança antes e depois da coleta sanguínea.</p>', null, 'bcat-exames', 'Equipe Editorial', 'draft', null],
      ['draft-saude-preventiva', 'saude-preventiva-e-qualidade-de-vida', 'Saúde preventiva e qualidade de vida', 'Rascunho editorial sobre hábitos saudáveis combinados ao acompanhamento laboratorial e médico.', '<p>[Rascunho aguardando revisão técnica] Conteúdo informativo para revisão do responsável técnico antes da publicação.</p>', null, 'bcat-prevencao', 'Equipe Editorial', 'draft', null],
    ];
    const insertPost = db.prepare(`
      INSERT INTO blog_posts (id, slug, title, excerpt, content_html, cover_image_url, category_id, author_name, technical_reviewer, status, comments_enabled, meta_title, meta_description, published_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Revisão Técnica Prontanálises', ?, 0, ?, ?, ?)
    `);
    for (const [id, slug, title, excerpt, content, cover, catId, author, status, pubAt] of blogPosts) {
      insertPost.run(id, slug, title, excerpt, content, cover, catId, author, status, `${title} | Prontanálises`, excerpt, pubAt);
    }

    const insertAvail = db.prepare('INSERT INTO availability (id, service_type, doctor_id, day_of_week, start_time, end_time, slot_minutes, max_per_slot, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)');
    for (let dow = 1; dow <= 5; dow++) {
      insertAvail.run(`avail-lab-${dow}`, 'Exame Laboratorial', null, dow, '06:30', '16:30', 30, 4);
      insertAvail.run(`avail-doc-ketury-${dow}`, 'Consulta Médica', 'doc-ketury', dow, '08:00', '16:30', 30, 1);
      insertAvail.run(`avail-doc-sara-${dow}`, 'Ultrassonografia', 'doc-sara', dow, '08:00', '16:00', 30, 1);
    }
    insertAvail.run('avail-lab-6', 'Exame Laboratorial', null, 6, '06:30', '11:30', 30, 3);
    insertAvail.run('avail-doc-ketury-6', 'Consulta Médica', 'doc-ketury', 6, '08:00', '11:30', 30, 1);

    const integrationsData: Array<[string, string, string, number, string, string, string]> = [
      ['int-portal-externo', 'Portal Laboratorial Existente', 'Resultados', 1, 'https://www.laboratorioprontanalises.com.br/', JSON.stringify({ mode: 'redirect' }), 'Portal oficial em produção utilizado pela clínica para consulta de laudos.'],
      ['int-lab-api', 'API Oficial do Sistema Laboratorial', 'Resultados', 0, '', JSON.stringify({ authType: 'bearer' }), 'Mantida desativada até configuração de credenciais oficiais pelo fornecedor do LIS.'],
      ['int-whatsapp', 'WhatsApp Business API', 'Notificações', 0, 'https://wa.me/556936422029', JSON.stringify({ phone: '(69) 99311-0907' }), 'Atendimento direto via link oficial; disparo automático via API aguardando credenciais em produção.'],
      ['int-smtp', 'Serviço de E-mail (SMTP)', 'Notificações', 0, '', JSON.stringify({ port: 587 }), 'Envio transacional de confirmações genéricas e recuperação de senha mediante variáveis SMTP_*.'],
      ['int-maps', 'Google Maps Platform', 'Localização', 0, 'https://www.google.com/maps/dir/?api=1&destination=Av.+Capit%C3%A3o+Silvio,+61+B,+S%C3%A3o+Miguel+do+Guapor%C3%A9,+RO,+76932-000', JSON.stringify({ fallback: 'openstreetmap' }), 'Mapa interativo operando via OpenStreetMap até habilitação opcional da chave Google Maps.'],
      ['int-gsc', 'Google Search Console', 'SEO', 0, '', JSON.stringify({}), 'Configure o código de meta tag de verificação no painel administrativo ou variável GOOGLE_SEARCH_CONSOLE_VERIFICATION.'],
      ['int-gemini', 'Gemini AI (Opcional)', 'Inteligência Artificial', 0, '', JSON.stringify({}), 'Integração opcional mantida desativada; o site institucional e administrativo não dependem de IA.'],
    ];
    const insertInt = db.prepare('INSERT INTO integrations (id, slug, name, category, is_enabled, endpoint_url, config_json, documentation) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const [id, name, cat, enabled, url, cfg, doc] of integrationsData) {
      insertInt.run(id, id, name, cat, enabled, url, cfg, doc);
    }

    const mediaSeed = [
      ['med-logo', 'pront-hor-2.png', '/images/original/pront-hor-2.png', 'image/png', 85000, 'Logotipo oficial Prontanálises Medicina Diagnóstica'],
      ['med-icon', 'ICON-PRONT.png', '/images/original/ICON-PRONT.png', 'image/png', 24000, 'Ícone oficial Prontanálises'],
      ['med-hero', 'Image-1-1.png', '/images/original/Image-1-1.png', 'image/png', 210000, 'Atendimento clínico Prontanálises'],
      ['med-lab', 'coronavirus-blood-samples-assortment-lab-1275x795.jpg', '/images/original/coronavirus-blood-samples-assortment-lab-1275x795.jpg', 'image/jpeg', 145000, 'Amostras laboratoriais Prontanálises'],
      ['med-cons', '63-600x525.jpg', '/images/original/63-600x525.jpg', 'image/jpeg', 78000, 'Consulta médica Prontanálises'],
    ];
    const insertMedia = db.prepare('INSERT INTO media (id, filename, url, mime_type, size_bytes, alt_text) VALUES (?, ?, ?, ?, ?, ?)');
    for (const m of mediaSeed) insertMedia.run(...m);

    db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run('001_initial_schema', nowUtcSql());
    db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run('002_seed_institutional_data', nowUtcSql());

    db.prepare('INSERT INTO audit_logs (id, user_id, user_email, operation_type, resource, outcome, metadata_json) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      crypto.randomUUID(),
      'system',
      'system@prontanalises',
      'SYSTEM_INIT',
      'database',
      'SUCCESS',
      JSON.stringify({ note: 'Base inicial Prontanálises criada sem contas administrativas padrão.' }),
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
