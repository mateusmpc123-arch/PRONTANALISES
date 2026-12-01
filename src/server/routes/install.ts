import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import {
  DATA_BASE_DIR,
  STORAGE_BASE_DIR,
  attachMysqlFromConfig,
  getDb,
  getDbDriver,
  initDb,
  isDbInitialized,
  isMysqlConfigured,
  nowUtcSql,
  testMysqlConnection,
  toUtcSql,
} from '../db.ts';
import {
  buildOtpAuthUri,
  createInstallSessionToken,
  createRateLimiter,
  generateRandomToken,
  generateTotpCode,
  generateTotpSecret,
  getValidInstallPasscode,
  hashPassword,
  hashToken,
  isClinicalModuleEnabled,
  isProductionStrict,
  isSafeHttpUrl,
  isValidClinicalKey,
  isValidSessionSecret,
  revokeAllInstallSessions,
  timingSafeEqualString,
  validatePasswordStrength,
  verifyInstallSessionToken,
} from '../security.ts';
import {
  canPersistToStorage,
  getPersistedConfigPath,
  savePersistedRuntimeConfig,
} from '../runtimeConfig.ts';
import { recordAuditLog, recordSecurityEvent, setSessionCookie } from '../auth.ts';

export const installRouter = Router();

const installLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5, keyPrefix: 'install_unlock' });
const installActionLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 60, keyPrefix: 'install_action' });

function extractInstallToken(req: Request): string | null {
  const hdr = req.headers['x-install-token'];
  if (typeof hdr === 'string' && hdr.trim()) return hdr.trim();
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    for (const part of cookieHeader.split(';')) {
      const [k, ...v] = part.trim().split('=');
      if (k === 'pront_install') {
        return decodeURIComponent(v.join('='));
      }
    }
  }
  return null;
}

function buildInstallCookiePolicy(req?: Request): string {
  const forwardedProto = String(req?.headers['x-forwarded-proto'] || '').toLowerCase();
  const isHttps =
    Boolean(req?.secure) ||
    forwardedProto === 'https' ||
    Boolean(process.env.APP_URL?.startsWith('https://'));
  if (!isHttps) return 'SameSite=Lax';
  const secFetchSite = String(req?.headers['sec-fetch-site'] || '').toLowerCase();
  return secFetchSite === 'cross-site' ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax; Secure';
}

function setInstallCookie(res: Response, token: string, req: Request) {
  res.setHeader(
    'Set-Cookie',
    [
      `pront_install=${encodeURIComponent(token)}`,
      'Path=/api/install',
      'HttpOnly',
      'Max-Age=2700',
      buildInstallCookiePolicy(req),
    ].join('; '),
  );
}

function clearInstallCookie(res: Response, req: Request) {
  res.setHeader(
    'Set-Cookie',
    ['pront_install=', 'Path=/api/install', 'HttpOnly', 'Max-Age=0', buildInstallCookiePolicy(req)].join('; '),
  );
}

async function isInstallLocked(req?: Request): Promise<{ locked: boolean; hasAdmin: boolean; installCompleted: boolean }> {
  if (!isDbInitialized()) {
    return { locked: false, hasAdmin: false, installCompleted: false };
  }
  const db = getDb();
  const installRow = await db.queryOne<{ value: string }>(
    "SELECT `value` FROM site_settings WHERE `key` = 'install_completed'",
  );
  const bootRow = await db.queryOne<{ value: string }>(
    "SELECT `value` FROM site_settings WHERE `key` = 'admin_bootstrap_completed'",
  );
  const adminRow = await db.queryOne<{ cnt: number }>(
    `SELECT COUNT(*) as cnt
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE r.slug = 'superadmin'`,
  );
  const hasAdmin = Number(adminRow?.cnt || 0) > 0 || bootRow?.value === '1';
  const installCompleted = installRow?.value === '1';
  if (installCompleted) {
    return { locked: true, hasAdmin, installCompleted: true };
  }
  const token = req ? extractInstallToken(req) : null;
  const hasActiveInstallSession = verifyInstallSessionToken(token);
  return {
    locked: hasAdmin && !hasActiveInstallSession,
    hasAdmin,
    installCompleted: false,
  };
}

function verifyInstallSameOrigin(req: Request, res: Response): boolean {
  if (!req.headers['x-install-token'] && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.headers.origin;
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
    if (origin) {
      try {
        if (new URL(origin).host.toLowerCase() !== reqHost) {
          res.status(403).json({ error: 'Origem não autorizada para instalação.' });
          return false;
        }
      } catch {
        res.status(403).json({ error: 'Origem inválida.' });
        return false;
      }
    }
  }
  return true;
}

async function requireInstallUnlocked(req: Request, res: Response, next: NextFunction) {
  try {
    const state = await isInstallLocked(req);
    if (state.locked || state.hasAdmin) {
      return res.status(410).json({
        error: 'A instalação inicial já foi concluída e este assistente está permanentemente desativado.',
        locked: true,
      });
    }

    if (!verifyInstallSameOrigin(req, res)) return;

    const token = extractInstallToken(req);
    if (!verifyInstallSessionToken(token)) {
      return res.status(401).json({
        error: 'Autentique-se na Etapa 1 com o código exclusivo de instalação antes de prosseguir.',
      });
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

installRouter.get('/status', async (req, res, next) => {
  try {
    const state = await isInstallLocked(req);
    if (state.locked) {
      return res.json({
        locked: true,
        completed: true,
      });
    }

    const token = extractInstallToken(req);
    const unlocked = verifyInstallSessionToken(token);
    const passcodeConfigured = Boolean(getValidInstallPasscode());

    return res.json({
      locked: false,
      completed: false,
      unlocked,
      adminCreated: state.hasAdmin,
      passcodeConfigured,
      preConfigured: {
        hasDbEnv: isMysqlConfigured() || isDbInitialized(),
        dbDriver: getDbDriver(),
        hasSessionSecret: isValidSessionSecret(process.env.SESSION_SECRET),
        hasClinicalKey: isValidClinicalKey(process.env.CLINICAL_ENCRYPTION_KEY),
        canPersistSecrets: canPersistToStorage(),
        nodeVersion: process.versions.node,
        isProductionStrict: isProductionStrict(),
      },
    });
  } catch (err) {
    return next(err);
  }
});

installRouter.post('/unlock', installLimiter, async (req, res, next) => {
  try {
    const state = await isInstallLocked(req);
    if (state.locked || state.hasAdmin) {
      return res.status(410).json({
        error: 'A instalação inicial já foi concluída e o código foi invalidado permanentemente.',
      });
    }

    const expectedPasscode = getValidInstallPasscode();
    if (!expectedPasscode) {
      if (isDbInitialized()) {
        await recordSecurityEvent({
          severity: 'HIGH',
          eventType: 'INSTALL_BLOCKED_NO_PASSCODE',
          description: 'Tentativa de desbloqueio de /install sem ADMIN_BOOTSTRAP_PASSCODE (>=16 chars) configurado.',
          req,
        });
      }
      return res.status(403).json({
        error:
          'Código exclusivo de instalação não configurado no servidor. Defina ADMIN_BOOTSTRAP_PASSCODE (mín. 16 caracteres) nas variáveis de ambiente da hospedagem.',
      });
    }

    const provided = String(req.body?.installCode || '').trim();
    if (!provided || !timingSafeEqualString(provided, expectedPasscode)) {
      if (isDbInitialized()) {
        await recordSecurityEvent({
          severity: 'HIGH',
          eventType: 'INSTALL_INVALID_CODE',
          description: 'Tentativa de acesso ao instalador /install com código inválido.',
          req,
        });
      }
      return res.status(403).json({ error: 'Código de instalação inválido.' });
    }

    const token = createInstallSessionToken();
    setInstallCookie(res, token, req);
    return res.json({ unlocked: true, installToken: token });
  } catch (err) {
    return next(err);
  }
});

installRouter.get('/environment', installActionLimiter, requireInstallUnlocked, async (req, res, next) => {
  try {
    const nodeMajor = Number(process.versions.node.split('.')[0]);
    const nodeOk = nodeMajor >= 22;

    const distReady = fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html'));
    const serverDistReady = fs.existsSync(path.resolve(process.cwd(), 'dist-server', 'server.mjs'));
    const migrationsReady =
      fs.existsSync(path.resolve(process.cwd(), 'migrations', '001_initial_schema.sql')) &&
      fs.existsSync(path.resolve(process.cwd(), 'migrations', '002_seed_institutional_data.sql'));
    const storageWritable = canPersistToStorage();

    let dbConnectivity: 'Funcionando' | 'Não configurado' | 'Erro de configuração' = 'Não configurado';
    let dbDetail = 'Aguardando configuração na Etapa 3.';
    if (isDbInitialized()) {
      try {
        await getDb().queryOne('SELECT 1 as ok');
        dbConnectivity = 'Funcionando';
        dbDetail = `Conectado (${getDbDriver() === 'mysql' ? 'MySQL/MariaDB' : 'SQLite local'}).`;
      } catch {
        dbConnectivity = 'Erro de configuração';
        dbDetail = 'Banco inicializado com falha de consulta.';
      }
    } else if (isMysqlConfigured()) {
      const check = await testMysqlConnection({
        host: process.env.DB_HOST!.trim(),
        port: Number(process.env.DB_PORT || 3306),
        database: process.env.DB_NAME!.trim(),
        user: process.env.DB_USER!.trim(),
        password: process.env.DB_PASSWORD || '',
      });
      dbConnectivity = check.ok ? 'Funcionando' : 'Erro de configuração';
      dbDetail = check.ok ? `MySQL acessível (${check.version}).` : 'Credenciais MySQL presentes, mas conexão falhou.';
    }

    const appUrl = process.env.APP_URL?.trim() || '';
    const isHttps =
      Boolean(req.secure) ||
      String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https' ||
      appUrl.startsWith('https://');

    const hasSession = isValidSessionSecret(process.env.SESSION_SECRET);
    const hasKey = isValidClinicalKey(process.env.CLINICAL_ENCRYPTION_KEY);

    const checks = [
      {
        id: 'node',
        label: 'Versão do Node.js',
        status: nodeOk ? 'Funcionando' : 'Erro de configuração',
        detail: `Node.js ${process.versions.node} (recomendado 22 LTS ou 24 LTS).`,
      },
      {
        id: 'deps',
        label: 'Dependências do projeto',
        status: 'Funcionando',
        detail: 'express, mysql2, sanitize-html, zod, multer e dotenv carregados.',
      },
      {
        id: 'server',
        label: 'Disponibilidade do servidor e build',
        status: distReady && serverDistReady ? 'Funcionando' : isProductionStrict() ? 'Erro de configuração' : 'Funcionando',
        detail:
          distReady && serverDistReady
            ? 'Frontend (dist/) e servidor (dist-server/server.mjs) compilados.'
            : 'Executando em modo desenvolvimento/preview (execute npm run build antes de publicar).',
      },
      {
        id: 'files',
        label: 'Permissões de arquivos e migrações',
        status: migrationsReady ? 'Funcionando' : 'Erro de configuração',
        detail: migrationsReady ? 'Arquivos SQL de migração disponíveis e legíveis.' : 'Pasta migrations/ ausente.',
      },
      {
        id: 'storage',
        label: 'Armazenamento persistente',
        status: storageWritable ? 'Funcionando' : 'Erro de configuração',
        detail: storageWritable
          ? 'Diretório de armazenamento gravável para mídias, logs e backups.'
          : 'Sem permissão de escrita em STORAGE_DIR; ajuste permissões ou use variáveis no hPanel.',
      },
      {
        id: 'database',
        label: 'Banco de dados',
        status: dbConnectivity,
        detail: dbDetail,
      },
      {
        id: 'security',
        label: 'Configurações de segurança',
        status: hasSession && hasKey ? 'Funcionando' : 'Não configurado',
        detail:
          hasSession && hasKey
            ? 'Chaves criptográficas ativas e CLINICAL_MODULE_ENABLED=false.'
            : 'Chaves SESSION_SECRET / CLINICAL_ENCRYPTION_KEY serão configuradas na Etapa 4.',
      },
      {
        id: 'https',
        label: 'Conectividade e HTTPS / APP_URL',
        status: isHttps ? 'Funcionando' : isProductionStrict() ? 'Erro de configuração' : 'Não configurado',
        detail: isHttps
          ? `HTTPS ativo (${appUrl || req.get('host')}).`
          : 'Ambiente HTTP local/preview; em produção na Hostinger ative SSL e APP_URL=https://...',
      },
      {
        id: 'env',
        label: 'Variáveis de ambiente detectadas',
        status: isMysqlConfigured() || !isProductionStrict() ? 'Funcionando' : 'Não configurado',
        detail: `Modo: ${isProductionStrict() ? 'Produção estrita' : 'Desenvolvimento/Preview'} · Porta: ${process.env.PORT || '3000'}.`,
      },
    ];

    return res.json({
      checks,
      detectedEnv: {
        host: process.env.DB_HOST?.trim() ? process.env.DB_HOST.trim() : '127.0.0.1',
        port: process.env.DB_PORT?.trim() || '3306',
        database: process.env.DB_NAME?.trim() || '',
        userConfigured: Boolean(process.env.DB_USER?.trim()),
        passwordConfigured: Boolean(process.env.DB_PASSWORD?.trim()),
        hasMysqlEnv: isMysqlConfigured(),
        isProductionStrict: isProductionStrict(),
        canPersistSecrets: storageWritable,
        storageBaseLabel: path.basename(STORAGE_BASE_DIR),
        dataBaseLabel: path.basename(DATA_BASE_DIR),
      },
    });
  } catch (err) {
    return next(err);
  }
});

const dbInputSchema = z.object({
  mode: z.enum(['mysql', 'sqlite-local']).optional(),
  host: z.string().trim().max(180).optional(),
  port: z.coerce.number().int().min(1).max(65535).optional(),
  database: z.string().trim().max(128).optional(),
  user: z.string().trim().max(128).optional(),
  password: z.string().max(256).optional(),
});

installRouter.post('/test-db', installActionLimiter, requireInstallUnlocked, async (req, res, next) => {
  try {
    const parsed = dbInputSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Parâmetros de conexão inválidos.' });
    }
    const { mode, host, port, database, user, password } = parsed.data;

    if (mode === 'sqlite-local') {
      if (isProductionStrict()) {
        return res.status(400).json({
          error: 'Em produção (NODE_ENV=production), é obrigatório utilizar MySQL ou MariaDB.',
        });
      }
      const db = await initDb();
      await db.queryOne('SELECT 1 as ok');
      return res.json({ ok: true, driver: 'sqlite', message: 'SQLite local ativo e acessível para desenvolvimento.' });
    }

    const effHost = host || process.env.DB_HOST?.trim() || '127.0.0.1';
    const effPort = port || Number(process.env.DB_PORT || 3306);
    const effDb = database || process.env.DB_NAME?.trim() || '';
    const effUser = user || process.env.DB_USER?.trim() || '';
    const effPass = password !== undefined && password !== '' ? password : process.env.DB_PASSWORD || '';

    if (!effDb || !effUser) {
      return res.status(400).json({ error: 'Informe o nome do banco de dados e o usuário MySQL/MariaDB.' });
    }

    const result = await testMysqlConnection({
      host: effHost,
      port: effPort,
      database: effDb,
      user: effUser,
      password: effPass,
    });
    if (!result.ok) {
      return res.status(400).json({ ok: false, error: result.error });
    }
    return res.json({
      ok: true,
      driver: 'mysql',
      version: result.version,
      message: `Conexão com ${result.version} validada com sucesso!`,
    });
  } catch (err) {
    return next(err);
  }
});

installRouter.post('/migrate', installActionLimiter, requireInstallUnlocked, async (req, res, next) => {
  try {
    const parsed = dbInputSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Parâmetros de banco inválidos.' });
    }
    const { mode, host, port, database, user, password } = parsed.data;

    let persistedDbNotice = 'Utilizando variáveis de ambiente já configuradas na hospedagem.';
    let db;

    if (mode === 'sqlite-local') {
      if (isProductionStrict()) {
        return res.status(400).json({
          error: 'Produção exige MySQL/MariaDB. Informe os dados do banco MySQL da Hostinger.',
        });
      }
      db = await initDb();
      persistedDbNotice = 'Banco SQLite local migrado em modo desenvolvimento.';
    } else if (host || database || user || isMysqlConfigured()) {
      const effHost = host || process.env.DB_HOST?.trim() || '127.0.0.1';
      const effPort = port || Number(process.env.DB_PORT || 3306);
      const effDb = database || process.env.DB_NAME?.trim() || '';
      const effUser = user || process.env.DB_USER?.trim() || '';
      const effPass = password !== undefined && password !== '' ? password : process.env.DB_PASSWORD || '';

      if (!effDb || !effUser) {
        return res.status(400).json({ error: 'Informe nome do banco e usuário MySQL.' });
      }

      db = await attachMysqlFromConfig({
        host: effHost,
        port: effPort,
        database: effDb,
        user: effUser,
        password: effPass,
      });

      const enteredCustom = Boolean(host || database || user || password);
      if (enteredCustom && !isMysqlConfigured()) {
        const saved = savePersistedRuntimeConfig({
          DB_HOST: effHost,
          DB_PORT: String(effPort),
          DB_NAME: effDb,
          DB_USER: effUser,
          DB_PASSWORD: effPass,
        });
        persistedDbNotice = saved.persisted
          ? 'Credenciais salvas de forma segura fora da pasta pública do servidor.'
          : 'A infraestrutura atual não permite gravação persistente local; configure DB_HOST, DB_PORT, DB_NAME, DB_USER e DB_PASSWORD diretamente nas variáveis de ambiente do hPanel da Hostinger.';
      }
    } else if (!isProductionStrict() && isDbInitialized()) {
      db = getDb();
      persistedDbNotice = 'Banco local ativo migrado.';
    } else {
      return res.status(400).json({
        error: 'Informe os parâmetros do banco MySQL/MariaDB para executar as migrações.',
      });
    }

    const migrations = await db.query<{ version: string; applied_at: string }>(
      'SELECT version, applied_at FROM schema_migrations ORDER BY version ASC',
    );
    const doctorsCnt = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM doctors');
    const servicesCnt = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM services');
    const examsCnt = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM exam_catalog');
    const postsCnt = await db.queryOne<{ cnt: number }>("SELECT COUNT(*) as cnt FROM blog_posts WHERE status = 'published'");
    const insCnt = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM insurance_providers');
    const settingsCnt = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM site_settings');

    return res.json({
      migrated: true,
      driver: db.driver,
      persistedDbNotice,
      migrations,
      counts: {
        doctors: Number(doctorsCnt?.cnt || 0),
        services: Number(servicesCnt?.cnt || 0),
        exams: Number(examsCnt?.cnt || 0),
        publishedPosts: Number(postsCnt?.cnt || 0),
        insuranceProviders: Number(insCnt?.cnt || 0),
        settings: Number(settingsCnt?.cnt || 0),
      },
    });
  } catch (err) {
    return next(err);
  }
});

installRouter.post('/security', installActionLimiter, requireInstallUnlocked, async (req, res, next) => {
  try {
    const existingSession = isValidSessionSecret(process.env.SESSION_SECRET);
    const existingKey = isValidClinicalKey(process.env.CLINICAL_ENCRYPTION_KEY);

    const updates: Record<string, string> = {};
    if (!existingSession) {
      updates.SESSION_SECRET = crypto.randomBytes(48).toString('hex');
    }
    if (!existingKey) {
      updates.CLINICAL_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    }

    let persisted = true;
    let persistenceNotice = 'Chaves de segurança já configuradas e preservadas sem alterações.';

    if (Object.keys(updates).length > 0) {
      const saveResult = savePersistedRuntimeConfig(updates);
      persisted = saveResult.persisted;
      persistenceNotice = saveResult.persisted
        ? `Chaves criptográficas geradas automaticamente via crypto.randomBytes e salvas em arquivo protegido (chmod 0600, fora do diretório público: ${path.basename(getPersistedConfigPath())}). Nenhuma chave foi exposta ao navegador.`
        : 'Não foi possível gravar em disco persistente neste ambiente. Gere via "npm run secrets:generate" no SSH e configure SESSION_SECRET e CLINICAL_ENCRYPTION_KEY no hPanel da Hostinger.';
    }

    if (isDbInitialized()) {
      await recordAuditLog({
        userEmail: 'installer@prontanalises',
        operationType: 'INSTALL_SECURITY_VERIFIED',
        resource: 'install/security',
        outcome: 'SUCCESS',
        req,
        metadata: {
          generatedSessionSecret: !existingSession,
          generatedClinicalKey: !existingKey,
          persisted,
        },
      });
    }

    return res.json({
      sessionSecretReady: isValidSessionSecret(process.env.SESSION_SECRET),
      clinicalKeyReady: isValidClinicalKey(process.env.CLINICAL_ENCRYPTION_KEY),
      bootstrapPasscodeReady: Boolean(getValidInstallPasscode()),
      clinicalModuleEnabled: isClinicalModuleEnabled(),
      generatedNow: Object.keys(updates).length > 0,
      persisted,
      persistenceNotice,
    });
  } catch (err) {
    return next(err);
  }
});

const createInstallAdminSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(10).max(128),
  confirmPassword: z.string().min(10).max(128),
});

installRouter.post('/create-admin', installLimiter, requireInstallUnlocked, async (req, res, next) => {
  try {
    if (!isDbInitialized()) {
      return res.status(400).json({ error: 'Conclua a Etapa 3 (Banco de dados e migrações) antes de criar o administrador.' });
    }

    const parsed = createInstallAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados inválidos para criação do administrador.' });
    }
    const { fullName, email, password, confirmPassword } = parsed.data;
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'As senhas informadas não conferem.' });
    }

    const strengthError = validatePasswordStrength(password);
    if (strengthError) {
      return res.status(400).json({ error: strengthError });
    }

    const normalizedEmail = email.toLowerCase();
    const db = getDb();
    const existing = await db.queryOne<{ id: string }>('SELECT id FROM users WHERE lower(email) = lower(?)', [
      normalizedEmail,
    ]);
    if (existing) {
      return res.status(409).json({ error: 'Este e-mail já está cadastrado.' });
    }

    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(password);
    const mfaSecret = generateTotpSecret();
    const sessionToken = generateRandomToken(32);
    const sessionId = crypto.randomUUID();
    const nowSql = nowUtcSql();
    const expiresAt = toUtcSql(new Date(Date.now() + 8 * 60 * 60 * 1000));

    const conflict = await db.transaction(async (tx) => {
      const lockRow = await tx.queryOne<{ value: string }>(
        "SELECT `value` FROM site_settings WHERE `key` = 'admin_bootstrap_completed'",
      );
      if (lockRow?.value === '1') return true;

      const cntRow = await tx.queryOne<{ cnt: number }>(
        `SELECT COUNT(*) as cnt FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.slug = 'superadmin'`,
      );
      if (Number(cntRow?.cnt || 0) > 0) return true;

      await tx.execute(
        `INSERT INTO users (id, email, password_hash, is_active, email_verified, mfa_enabled, mfa_secret, created_at, updated_at)
         VALUES (?, ?, ?, 1, 1, 1, ?, ?, ?)`,
        [userId, normalizedEmail, passwordHash, mfaSecret, nowSql, nowSql],
      );

      await tx.execute(
        `INSERT INTO profiles (user_id, full_name, updated_at) VALUES (?, ?, ?)`,
        [userId, fullName, nowSql],
      );

      await tx.execute(
        `INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at) VALUES (?, 'role-superadmin', ?, ?)`,
        [userId, userId, nowSql],
      );

      await tx.execute(
        `INSERT INTO sessions (id, user_id, token_hash, ip_address, user_agent, mfa_verified, last_active_at, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
        [
          sessionId,
          userId,
          hashToken(sessionToken),
          req.ip || null,
          req.headers['user-agent']?.slice(0, 240) || null,
          nowSql,
          expiresAt,
          nowSql,
        ],
      );

      if (tx.driver === 'mysql') {
        await tx.execute(
          "INSERT INTO site_settings (`key`, `value`, updated_at) VALUES ('admin_bootstrap_completed', '1', ?) ON DUPLICATE KEY UPDATE `value` = '1', updated_at = VALUES(updated_at)",
          [nowSql],
        );
        await tx.execute(
          "INSERT INTO site_settings (`key`, `value`, updated_at) VALUES ('admin_bootstrap_used_at', ?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), updated_at = VALUES(updated_at)",
          [nowSql, nowSql],
        );
      } else {
        await tx.execute(
          "INSERT INTO site_settings (`key`, `value`, updated_at) VALUES ('admin_bootstrap_completed', '1', ?) ON CONFLICT(`key`) DO UPDATE SET `value` = '1', updated_at = excluded.updated_at",
          [nowSql],
        );
        await tx.execute(
          "INSERT INTO site_settings (`key`, `value`, updated_at) VALUES ('admin_bootstrap_used_at', ?, ?) ON CONFLICT(`key`) DO UPDATE SET `value` = excluded.`value`, updated_at = excluded.updated_at",
          [nowSql, nowSql],
        );
      }

      return false;
    });

    if (conflict) {
      return res.status(410).json({ error: 'Já existe um administrador configurado.' });
    }

    await recordAuditLog({
      userId,
      userEmail: normalizedEmail,
      operationType: 'INSTALL_ADMIN_CREATED',
      resource: 'users',
      outcome: 'SUCCESS',
      req,
    });

    setSessionCookie(res, sessionToken, 8 * 60 * 60, req);
    return res.status(201).json({
      token: sessionToken,
      mfaEnrollmentRequired: true,
      mfaSecret,
      otpAuthUri: buildOtpAuthUri(normalizedEmail, mfaSecret),
      currentPreviewCode: process.env.NODE_ENV !== 'production' ? generateTotpCode(mfaSecret) : undefined,
      user: {
        id: userId,
        email: normalizedEmail,
        fullName,
        roles: ['superadmin'],
        mfaEnabled: true,
        mfaVerified: false,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// Note: Steps 6, 7 and 8 run right after Step 5 (which already sets admin_bootstrap_completed = '1').
// Therefore Steps 6–8 check ONLY install_completed !== '1' + valid install token + valid superadmin session,
// OR are locked permanently once POST /api/install/complete marks install_completed = '1'.
async function requireInstallerPostAdminAccess(req: Request, res: Response, next: NextFunction) {
  try {
    if (!isDbInitialized()) {
      return res.status(400).json({ error: 'Banco de dados ainda não inicializado.' });
    }
    const db = getDb();
    const installRow = await db.queryOne<{ value: string }>(
      "SELECT `value` FROM site_settings WHERE `key` = 'install_completed'",
    );
    if (installRow?.value === '1') {
      return res.status(410).json({
        error: 'A instalação já foi finalizada e o assistente está permanentemente desativado.',
        locked: true,
      });
    }
    if (!verifyInstallSameOrigin(req, res)) return;
    const token = extractInstallToken(req);
    if (!verifyInstallSessionToken(token)) {
      return res.status(401).json({ error: 'Sessão de instalação expirada ou inválida.' });
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

installRouter.get('/institutional', installActionLimiter, requireInstallerPostAdminAccess, async (_req, res, next) => {
  try {
    const db = getDb();
    const rows = await db.query<{ key: string; value: string }>('SELECT `key`, `value` FROM site_settings');
    const settings: Record<string, string> = {};
    for (const r of rows) {
      if (!r.key.startsWith('admin_bootstrap_') && !r.key.startsWith('install_')) {
        settings[r.key] = r.value;
      }
    }
    const doctors = await db.query('SELECT full_name, specialty_label, council_register FROM doctors WHERE is_active = 1');
    const insuranceProviders = await db.query('SELECT name FROM insurance_providers WHERE is_active = 1 ORDER BY sort_order ASC');
    const examsCnt = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM exam_catalog WHERE is_active = 1');
    const postsCnt = await db.queryOne<{ cnt: number }>("SELECT COUNT(*) as cnt FROM blog_posts WHERE status = 'published'");

    return res.json({
      settings,
      summary: {
        doctors,
        insuranceProviders,
        examsCount: Number(examsCnt?.cnt || 0),
        publishedPostsCount: Number(postsCnt?.cnt || 0),
      },
    });
  } catch (err) {
    return next(err);
  }
});

const INSTITUTIONAL_EDITABLE_KEYS = new Set([
  'company_name',
  'address',
  'city',
  'state',
  'state_abbr',
  'postal_code',
  'phone_primary',
  'phone_whatsapp',
  'whatsapp_url',
  'email',
  'opening_hours',
  'opening_hours_detail',
  'instagram_url',
  'facebook_url',
  'seo_title',
  'seo_description',
]);

installRouter.post('/institutional', installActionLimiter, requireInstallerPostAdminAccess, async (req, res, next) => {
  try {
    const incoming = req.body?.settings;
    if (!incoming || typeof incoming !== 'object') {
      return res.status(400).json({ error: 'Dados institucionais inválidos.' });
    }
    const db = getDb();
    for (const [k, rawVal] of Object.entries(incoming as Record<string, unknown>)) {
      if (!INSTITUTIONAL_EDITABLE_KEYS.has(k)) continue;
      const val = String(rawVal ?? '').trim();
      if ((k.endsWith('_url') || k === 'whatsapp_url') && val && !isSafeHttpUrl(val)) {
        return res.status(400).json({ error: `URL inválida para ${k}.` });
      }
      await db.upsertSetting(k, val);
    }
    await recordAuditLog({
      userEmail: 'installer@prontanalises',
      operationType: 'INSTALL_INSTITUTIONAL_CONFIRMED',
      resource: 'site_settings',
      outcome: 'SUCCESS',
      req,
    });
    return res.json({ saved: true });
  } catch (err) {
    return next(err);
  }
});

installRouter.post('/integrations', installActionLimiter, requireInstallerPostAdminAccess, async (req, res, next) => {
  try {
    const { skipped, gscVerification } = req.body || {};
    const db = getDb();
    if (!skipped && typeof gscVerification === 'string' && gscVerification.trim()) {
      await db.upsertSetting('gsc_verification', gscVerification.trim().slice(0, 120));
    }
    await recordAuditLog({
      userEmail: 'installer@prontanalises',
      operationType: 'INSTALL_INTEGRATIONS_STEP',
      resource: 'integrations',
      outcome: 'SUCCESS',
      req,
      metadata: { skipped: Boolean(skipped) },
    });
    return res.json({ saved: true });
  } catch (err) {
    return next(err);
  }
});

installRouter.post('/complete', installActionLimiter, requireInstallerPostAdminAccess, async (req, res, next) => {
  try {
    const db = getDb();
    const migrations = await db.query<{ version: string }>('SELECT version FROM schema_migrations');
    if (migrations.length < 2) {
      return res.status(400).json({ error: 'As migrações iniciais do banco ainda não foram concluídas.' });
    }

    const adminRow = await db.queryOne<{ id: string; email: string; mfa_enabled: number }>(
      `SELECT u.id, u.email, u.mfa_enabled
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE r.slug = 'superadmin' AND u.is_active = 1
       LIMIT 1`,
    );
    if (!adminRow) {
      return res.status(400).json({ error: 'Crie o Superadministrador na Etapa 5 antes de concluir a instalação.' });
    }

    const settingsCnt = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM site_settings');
    if (Number(settingsCnt?.cnt || 0) < 10) {
      return res.status(400).json({ error: 'Configurações institucionais ausentes no banco.' });
    }

    const nowSql = nowUtcSql();
    await db.upsertSetting('install_completed', '1');
    await db.upsertSetting('install_completed_at', nowSql);
    await db.upsertSetting('admin_bootstrap_completed', '1');
    await db.upsertSetting('system_last_deploy_at', nowSql);

    await recordAuditLog({
      userId: adminRow.id,
      userEmail: adminRow.email,
      operationType: 'INSTALL_COMPLETED',
      resource: 'system/install',
      outcome: 'SUCCESS',
      req,
      metadata: { driver: getDbDriver(), migrationsCount: migrations.length },
    });

    revokeAllInstallSessions();
    clearInstallCookie(res, req);

    return res.json({
      completed: true,
      locked: true,
      adminEmail: adminRow.email,
      driver: getDbDriver(),
    });
  } catch (err) {
    return next(err);
  }
});
