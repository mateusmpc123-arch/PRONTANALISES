import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, nowUtcSql, parseUtcDateMs, toUtcSql } from '../db.ts';
import {
  buildOtpAuthUri,
  createRateLimiter,
  generateRandomToken,
  generateTotpCode,
  generateTotpSecret,
  getValidInstallPasscode,
  hashPassword,
  hashToken,
  timingSafeEqualString,
  validatePasswordStrength,
  verifyPassword,
  verifyTotpCode,
} from '../security.ts';
import {
  AuthedRequest,
  clearSessionCookie,
  getUserRolesAndPermissions,
  recordAuditLog,
  recordSecurityEvent,
  requireAuth,
  setSessionCookie,
} from '../auth.ts';

export const authRouter = Router();

const authLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 25, keyPrefix: 'auth' });
const bootstrapLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5, keyPrefix: 'bootstrap' });

async function hasSuperadmin(): Promise<boolean> {
  const db = getDb();
  const lockRow = await db.queryOne<{ value: string }>(
    "SELECT `value` FROM site_settings WHERE `key` IN ('admin_bootstrap_completed', 'install_completed') AND `value` = '1' LIMIT 1",
  );
  if (lockRow?.value === '1') return true;

  const row = await db.queryOne<{ cnt: number }>(
    `SELECT COUNT(*) as cnt
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE r.slug = 'superadmin'`,
  );
  return Number(row?.cnt || 0) > 0;
}

function getValidBootstrapPasscode(): string | null {
  return getValidInstallPasscode();
}

authRouter.get('/bootstrap-status', async (_req, res, next) => {
  try {
    const needsBootstrap = !(await hasSuperadmin());
    const bootstrapEnabled = Boolean(getValidBootstrapPasscode());
    return res.json({
      needsBootstrap,
      requiresPasscode: true,
      bootstrapEnabled,
    });
  } catch (err) {
    return next(err);
  }
});

const bootstrapSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(10).max(128),
  bootstrapPasscode: z.string().trim().min(1, 'Código de inicialização obrigatório.'),
});

authRouter.post('/bootstrap-admin', bootstrapLimiter, async (req, res) => {
  try {
    if (await hasSuperadmin()) {
      await recordSecurityEvent({
        severity: 'MEDIUM',
        eventType: 'BOOTSTRAP_ATTEMPT_AFTER_COMPLETION',
        description: 'Tentativa de acesso à rota de bootstrap após criação do Superadministrador.',
        req,
      });
      return res.status(410).json({
        error: 'A configuração inicial do administrador já foi concluída e esta rota está permanentemente desativada.',
      });
    }

    const envPasscode = getValidBootstrapPasscode();
    if (!envPasscode) {
      await recordSecurityEvent({
        severity: 'HIGH',
        eventType: 'BOOTSTRAP_BLOCKED_NO_PASSCODE',
        description: 'Tentativa de bootstrap web sem ADMIN_BOOTSTRAP_PASSCODE válido (>=16 caracteres) configurado no servidor.',
        req,
      });
      return res.status(403).json({
        error:
          'Inicialização web bloqueada por segurança: defina ADMIN_BOOTSTRAP_PASSCODE (mín. 16 caracteres) no servidor ou execute "npm run admin:create" via terminal SSH.',
      });
    }

    const parsed = bootstrapSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados inválidos para criação do administrador.' });
    }
    const { fullName, email, password, bootstrapPasscode } = parsed.data;
    if (!timingSafeEqualString(bootstrapPasscode, envPasscode)) {
      await recordSecurityEvent({
        severity: 'HIGH',
        eventType: 'BOOTSTRAP_INVALID_PASSCODE',
        description: 'Tentativa de bootstrap administrativo com código incorreto.',
        req,
      });
      return res.status(403).json({ error: 'Código de inicialização inválido.' });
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
      return res.status(410).json({ error: 'Administrador já configurado.' });
    }

    await recordAuditLog({
      userId,
      userEmail: normalizedEmail,
      operationType: 'ADMIN_BOOTSTRAP',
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
    console.error('Bootstrap error:', err);
    return res.status(500).json({ error: 'Erro ao criar administrador inicial.' });
  }
});

const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(160),
  password: z.string().min(1).max(128),
});

authRouter.post('/login', authLimiter, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Informe suas credenciais de acesso.' });
    }
    const rawId = parsed.data.identifier.trim();
    const cleanedCpf = rawId.replace(/\D/g, '');
    const db = getDb();

    const user = await db.queryOne<{
      id: string;
      email: string;
      password_hash: string;
      is_active: number;
      mfa_enabled: number;
      mfa_secret: string | null;
      failed_login_attempts: number;
      locked_until: string | null;
      full_name: string | null;
    }>(
      `SELECT u.*, p.full_name
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE lower(u.email) = lower(?) OR (u.cpf IS NOT NULL AND u.cpf = ?)`,
      [rawId, cleanedCpf || '__NONE__'],
    );

    if (!user) {
      await recordAuditLog({
        userEmail: rawId,
        operationType: 'LOGIN_FAILED',
        resource: 'auth/login',
        outcome: 'FAILURE',
        req,
      });
      return res.status(401).json({ error: 'Credenciais inválidas.' });
    }

    const lockedUntilMs = parseUtcDateMs(user.locked_until);
    if (!Number.isNaN(lockedUntilMs) && lockedUntilMs > Date.now()) {
      await recordSecurityEvent({
        severity: 'MEDIUM',
        eventType: 'LOCKED_ACCOUNT_ATTEMPT',
        description: `Tentativa em conta bloqueada: ${user.email}`,
        req,
      });
      return res.status(423).json({
        error: 'Conta temporariamente bloqueada por excesso de tentativas. Tente novamente em 15 minutos.',
      });
    }

    if (Number(user.is_active) !== 1) {
      return res.status(403).json({ error: 'Usuário desativado.' });
    }

    const valid = await verifyPassword(parsed.data.password, user.password_hash);
    if (!valid) {
      const nextAttempts = Number(user.failed_login_attempts || 0) + 1;
      const lockUntil = nextAttempts >= 5 ? toUtcSql(new Date(Date.now() + 15 * 60 * 1000)) : null;
      await db.execute('UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?', [
        nextAttempts,
        lockUntil,
        user.id,
      ]);
      await recordAuditLog({
        userId: user.id,
        userEmail: user.email,
        operationType: 'LOGIN_FAILED',
        resource: 'auth/login',
        outcome: 'FAILURE',
        req,
        metadata: { attempts: nextAttempts },
      });
      return res.status(401).json({ error: 'Credenciais inválidas.' });
    }

    const nowSql = nowUtcSql();
    await db.execute('UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?', [
      nowSql,
      user.id,
    ]);

    const rp = await getUserRolesAndPermissions(user.id);
    let mfaSecret = user.mfa_secret;
    let mfaEnrollmentUri: string | undefined;
    let mfaEnabled = Number(user.mfa_enabled) === 1;

    if (rp.isStaff && !mfaSecret) {
      mfaSecret = generateTotpSecret();
      mfaEnabled = true;
      await db.execute('UPDATE users SET mfa_enabled = 1, mfa_secret = ?, updated_at = ? WHERE id = ?', [
        mfaSecret,
        nowSql,
        user.id,
      ]);
      mfaEnrollmentUri = buildOtpAuthUri(user.email, mfaSecret);
    }

    const sessionToken = generateRandomToken(32);
    const sessionId = crypto.randomUUID();
    const expiresAt = toUtcSql(new Date(Date.now() + 8 * 60 * 60 * 1000));
    const mfaVerifiedInitial = mfaEnabled ? 0 : 1;

    await db.execute(
      `INSERT INTO sessions (id, user_id, token_hash, ip_address, user_agent, mfa_verified, last_active_at, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sessionId,
        user.id,
        hashToken(sessionToken),
        req.ip || null,
        req.headers['user-agent']?.slice(0, 240) || null,
        mfaVerifiedInitial,
        nowSql,
        expiresAt,
        nowSql,
      ],
    );

    await recordAuditLog({
      userId: user.id,
      userEmail: user.email,
      operationType: mfaEnabled ? 'LOGIN_MFA_PENDING' : 'LOGIN_SUCCESS',
      resource: 'auth/login',
      outcome: 'SUCCESS',
      req,
    });

    setSessionCookie(res, sessionToken, 8 * 60 * 60, req);
    return res.json({
      token: sessionToken,
      mfaRequired: mfaEnabled,
      mfaEnrollmentRequired: Boolean(mfaEnrollmentUri),
      otpAuthUri: mfaEnrollmentUri,
      mfaSecret: mfaEnrollmentUri ? mfaSecret : undefined,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name || user.email,
        roles: rp.roles,
        permissions: rp.permissions,
        isStaff: rp.isStaff,
        mfaEnabled,
        mfaVerified: mfaVerifiedInitial === 1,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Erro interno ao processar autenticação.' });
  }
});

authRouter.post('/mfa/verify', authLimiter, requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const code = String(req.body?.code || '').trim();
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Informe um código de 6 dígitos válido.' });
    }
    const db = getDb();
    const user = await db.queryOne<{ mfa_secret: string | null }>('SELECT mfa_secret FROM users WHERE id = ?', [
      req.auth!.userId,
    ]);
    if (!user?.mfa_secret) {
      return res.status(400).json({ error: 'MFA não configurado para esta conta.' });
    }
    if (!verifyTotpCode(user.mfa_secret, code)) {
      await recordAuditLog({
        userId: req.auth!.userId,
        userEmail: req.auth!.email,
        operationType: 'MFA_FAILED',
        resource: 'auth/mfa/verify',
        outcome: 'FAILURE',
        req,
      });
      return res.status(401).json({ error: 'Código de verificação inválido ou expirado.' });
    }

    await db.execute('UPDATE sessions SET mfa_verified = 1 WHERE id = ?', [req.auth!.sessionId]);
    await db.execute('UPDATE users SET mfa_enabled = 1, updated_at = ? WHERE id = ?', [nowUtcSql(), req.auth!.userId]);
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'MFA_VERIFIED',
      resource: 'auth/mfa/verify',
      outcome: 'SUCCESS',
      req,
    });

    return res.json({ verified: true });
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/mfa/enroll', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const secret = generateTotpSecret();
    await db.execute('UPDATE users SET mfa_secret = ?, updated_at = ? WHERE id = ?', [
      secret,
      nowUtcSql(),
      req.auth!.userId,
    ]);
    return res.json({
      mfaSecret: secret,
      otpAuthUri: buildOtpAuthUri(req.auth!.email, secret),
    });
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/mfa/disable', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    if (req.auth!.isStaff) {
      return res.status(403).json({ error: 'A autenticação multifator é obrigatória para a equipe interna.' });
    }
    const password = String(req.body?.password || '');
    const db = getDb();
    const row = await db.queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [
      req.auth!.userId,
    ]);
    if (!row || !(await verifyPassword(password, row.password_hash))) {
      return res.status(401).json({ error: 'Senha atual incorreta.' });
    }
    await db.execute('UPDATE users SET mfa_enabled = 0, mfa_secret = NULL, updated_at = ? WHERE id = ?', [
      nowUtcSql(),
      req.auth!.userId,
    ]);
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'MFA_DISABLED',
      resource: 'auth/mfa/disable',
      outcome: 'SUCCESS',
      req,
    });
    return res.json({ disabled: true });
  } catch (err) {
    return next(err);
  }
});

const patientRegisterSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(8).max(30),
  cpf: z.string().trim().optional(),
  birthDate: z.string().trim().optional(),
  password: z.string().min(10).max(128),
  privacyAccepted: z.boolean().refine((v) => v === true, 'É necessário confirmar a leitura da Política de Privacidade.'),
});

authRouter.post('/patient/register', authLimiter, async (req, res) => {
  try {
    const parsed = patientRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados cadastrais inválidos.' });
    }
    const { fullName, email, phone, cpf, birthDate, password } = parsed.data;
    const strengthError = validatePasswordStrength(password);
    if (strengthError) {
      return res.status(400).json({ error: strengthError });
    }

    const normalizedEmail = email.toLowerCase();
    const cleanedCpf = cpf ? cpf.replace(/\D/g, '') : null;
    if (cleanedCpf && cleanedCpf.length !== 11) {
      return res.status(400).json({ error: 'CPF inválido. Informe 11 dígitos ou deixe em branco.' });
    }

    const db = getDb();
    const existing = await db.queryOne<{ id: string }>(
      'SELECT id FROM users WHERE lower(email) = lower(?) OR (cpf IS NOT NULL AND cpf = ?)',
      [normalizedEmail, cleanedCpf || '__NONE__'],
    );
    if (existing) {
      return res.status(409).json({ error: 'Já existe uma conta cadastrada com este e-mail ou CPF.' });
    }

    const userId = crypto.randomUUID();
    const patientId = crypto.randomUUID();
    const passwordHash = await hashPassword(password);
    const sessionToken = generateRandomToken(32);
    const sessionId = crypto.randomUUID();
    const nowSql = nowUtcSql();
    const expiresAt = toUtcSql(new Date(Date.now() + 8 * 60 * 60 * 1000));

    await db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO users (id, email, cpf, password_hash, is_active, email_verified, mfa_enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, 0, 0, ?, ?)`,
        [userId, normalizedEmail, cleanedCpf, passwordHash, nowSql, nowSql],
      );

      await tx.execute('INSERT INTO profiles (user_id, full_name, phone, birth_date, updated_at) VALUES (?, ?, ?, ?, ?)', [
        userId,
        fullName,
        phone,
        birthDate || null,
        nowSql,
      ]);

      await tx.execute("INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, 'role-patient', ?)", [
        userId,
        nowSql,
      ]);

      const prePatient = cleanedCpf
        ? await tx.queryOne<{ id: string }>('SELECT id FROM patients WHERE cpf = ? AND user_id IS NULL', [cleanedCpf])
        : undefined;
      if (prePatient) {
        await tx.execute(
          'UPDATE patients SET user_id = ?, email = ?, phone = ?, full_name = ?, updated_at = ? WHERE id = ?',
          [userId, normalizedEmail, phone, fullName, nowSql, prePatient.id],
        );
      } else {
        await tx.execute(
          `INSERT INTO patients (id, user_id, full_name, cpf, birth_date, phone, email, identity_validated, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
          [patientId, userId, fullName, cleanedCpf, birthDate || null, phone, normalizedEmail, nowSql, nowSql],
        );
      }

      await tx.execute(
        `INSERT INTO consent_records (id, subject_identifier, purpose, legal_basis, granted, created_at)
         VALUES (?, ?, ?, ?, 1, ?)`,
        [
          crypto.randomUUID(),
          normalizedEmail,
          'Cadastro no Portal do Paciente e Agendamentos',
          'Art. 7º, V e Art. 11, II, "f" da LGPD (Tutela da saúde e execução de procedimentos)',
          nowSql,
        ],
      );

      await tx.execute(
        `INSERT INTO sessions (id, user_id, token_hash, ip_address, user_agent, mfa_verified, last_active_at, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`,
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
    });

    await recordAuditLog({
      userId,
      userEmail: normalizedEmail,
      operationType: 'PATIENT_REGISTERED',
      resource: 'patients',
      outcome: 'SUCCESS',
      req,
    });

    setSessionCookie(res, sessionToken, 8 * 60 * 60, req);
    return res.status(201).json({
      token: sessionToken,
      user: {
        id: userId,
        email: normalizedEmail,
        fullName,
        roles: ['paciente'],
        permissions: [],
        isStaff: false,
        mfaEnabled: false,
        mfaVerified: true,
      },
    });
  } catch (err) {
    console.error('Patient register error:', err);
    return res.status(500).json({ error: 'Não foi possível concluir o cadastro.' });
  }
});

authRouter.post('/forgot-password', authLimiter, async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ error: 'Informe o e-mail cadastrado.' });
    }
    const db = getDb();
    const user = await db.queryOne<{ id: string; email: string }>(
      'SELECT id, email FROM users WHERE lower(email) = ?',
      [email],
    );
    const smtpReady = Boolean(
      process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim(),
    );
    let devToken: string | undefined;
    if (user) {
      const rawToken = generateRandomToken(24);
      const expiresAt = toUtcSql(new Date(Date.now() + 30 * 60 * 1000));
      await db.execute(
        'INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
        [crypto.randomUUID(), user.id, hashToken(rawToken), expiresAt, nowUtcSql()],
      );
      await recordAuditLog({
        userId: user.id,
        userEmail: user.email,
        operationType: 'PASSWORD_RESET_REQUESTED',
        resource: 'auth/forgot-password',
        outcome: 'SUCCESS',
        req,
        metadata: { smtpConfigured: smtpReady },
      });
      if (!smtpReady && process.env.NODE_ENV !== 'production') {
        devToken = rawToken;
      }
    }
    return res.json({
      message: smtpReady
        ? 'Se o e-mail estiver cadastrado, enviaremos instruções temporárias para redefinição de senha.'
        : 'Solicitação registrada. Caso o envio automático por e-mail (SMTP) não esteja ativo no ambiente, solicite um token temporário à recepção ou administração.',
      devResetToken: devToken,
    });
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/reset-password', authLimiter, async (req, res, next) => {
  try {
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    const strengthError = validatePasswordStrength(newPassword);
    if (strengthError) return res.status(400).json({ error: strengthError });

    const db = getDb();
    const tokenRow = await db.queryOne<{ id: string; user_id: string; expires_at: string; used_at: string | null }>(
      'SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ?',
      [hashToken(token)],
    );

    const expMs = parseUtcDateMs(tokenRow?.expires_at);
    if (!tokenRow || tokenRow.used_at || Number.isNaN(expMs) || expMs <= Date.now()) {
      return res.status(400).json({ error: 'Token de redefinição inválido ou expirado.' });
    }

    const newHash = await hashPassword(newPassword);
    const nowSql = nowUtcSql();
    await db.transaction(async (tx) => {
      await tx.execute(
        'UPDATE users SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?',
        [newHash, nowSql, tokenRow.user_id],
      );
      await tx.execute('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?', [nowSql, tokenRow.id]);
      await tx.execute('UPDATE sessions SET revoked_at = ? WHERE user_id = ?', [nowSql, tokenRow.user_id]);
    });

    await recordAuditLog({
      userId: tokenRow.user_id,
      operationType: 'PASSWORD_RESET_COMPLETED',
      resource: 'auth/reset-password',
      outcome: 'SUCCESS',
      req,
    });

    return res.json({ message: 'Senha redefinida com sucesso. Todas as sessões anteriores foram encerradas.' });
  } catch (err) {
    return next(err);
  }
});

authRouter.get('/me', requireAuth, (req: AuthedRequest, res) => {
  return res.json({ user: req.auth });
});

authRouter.get('/sessions', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const rows = await db.query<Record<string, unknown>>(
      `SELECT id, ip_address, user_agent, mfa_verified, last_active_at, expires_at, created_at
       FROM sessions
       WHERE user_id = ? AND revoked_at IS NULL
       ORDER BY last_active_at DESC`,
      [req.auth!.userId],
    );
    return res.json({
      currentSessionId: req.auth!.sessionId,
      sessions: rows,
    });
  } catch (err) {
    return next(err);
  }
});

authRouter.delete('/sessions/:id', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const target = await db.queryOne<{ id: string; user_id: string }>('SELECT id, user_id FROM sessions WHERE id = ?', [
      req.params.id,
    ]);
    if (!target || target.user_id !== req.auth!.userId) {
      return res.status(404).json({ error: 'Sessão não encontrada.' });
    }
    await db.execute('UPDATE sessions SET revoked_at = ? WHERE id = ?', [nowUtcSql(), target.id]);
    return res.json({ revoked: true });
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/change-password', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    const strengthError = validatePasswordStrength(newPassword);
    if (strengthError) return res.status(400).json({ error: strengthError });

    const db = getDb();
    const user = await db.queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [
      req.auth!.userId,
    ]);
    if (!user || !(await verifyPassword(currentPassword, user.password_hash))) {
      return res.status(401).json({ error: 'Senha atual incorreta.' });
    }
    const newHash = await hashPassword(newPassword);
    const nowSql = nowUtcSql();
    await db.execute('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [newHash, nowSql, req.auth!.userId]);
    await db.execute('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ?', [
      nowSql,
      req.auth!.userId,
      req.auth!.sessionId,
    ]);
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'PASSWORD_CHANGED',
      resource: 'auth/change-password',
      outcome: 'SUCCESS',
      req,
    });
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/logout', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    await db.execute('UPDATE sessions SET revoked_at = ? WHERE id = ?', [nowUtcSql(), req.auth!.sessionId]);
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'LOGOUT',
      resource: 'auth/logout',
      outcome: 'SUCCESS',
      req,
    });
    clearSessionCookie(res, req);
    return res.json({ loggedOut: true });
  } catch (err) {
    return next(err);
  }
});
