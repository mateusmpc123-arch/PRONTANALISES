import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getDb, nowUtcSql, parseUtcDateMs } from './db.ts';
import { hashToken } from './security.ts';

export interface AuthContext {
  userId: string;
  email: string;
  fullName: string;
  sessionId: string;
  mfaVerified: boolean;
  mfaEnabled: boolean;
  roles: string[];
  permissions: string[];
  isStaff: boolean;
}

export interface AuthedRequest extends Request {
  auth?: AuthContext;
}

const SESSION_INACTIVITY_MINUTES = 45;

export async function recordAuditLog(params: {
  userId?: string | null;
  userEmail?: string | null;
  operationType: string;
  resource: string;
  outcome: 'SUCCESS' | 'DENIED' | 'FAILURE';
  req?: Request;
  metadata?: Record<string, unknown>;
}) {
  try {
    const db = getDb();
    await db.execute(
      `INSERT INTO audit_logs (id, user_id, user_email, operation_type, resource, outcome, ip_address, user_agent, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        params.userId ?? null,
        params.userEmail ?? null,
        params.operationType,
        params.resource,
        params.outcome,
        params.req?.ip || params.req?.socket?.remoteAddress || null,
        params.req?.headers['user-agent']?.slice(0, 240) || null,
        params.metadata ? JSON.stringify(params.metadata) : null,
        nowUtcSql(),
      ],
    );
  } catch (err) {
    console.error('Audit log error:', err);
  }
}

export async function recordSecurityEvent(params: {
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  eventType: string;
  description: string;
  req?: Request;
}) {
  try {
    const db = getDb();
    await db.execute(
      `INSERT INTO security_events (id, severity, event_type, description, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        params.severity,
        params.eventType,
        params.description,
        params.req?.ip || params.req?.socket?.remoteAddress || null,
        nowUtcSql(),
      ],
    );
  } catch (err) {
    console.error('Security event error:', err);
  }
}

export function extractBearerOrCookieToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const parts = cookieHeader.split(';');
    for (const part of parts) {
      const [k, ...v] = part.trim().split('=');
      if (k === 'pront_session') {
        return decodeURIComponent(v.join('='));
      }
    }
  }
  return null;
}

export async function getUserRolesAndPermissions(userId: string) {
  const db = getDb();
  const rolesRows = await db.query<{ id: string; slug: string; is_staff: number }>(
    `SELECT r.id, r.slug, r.is_staff
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = ?`,
    [userId],
  );

  const permRows = await db.query<{ code: string }>(
    `SELECT DISTINCT p.code
     FROM user_roles ur
     JOIN role_permissions rp ON rp.role_id = ur.role_id
     JOIN permissions p ON p.id = rp.permission_id
     WHERE ur.user_id = ?`,
    [userId],
  );

  return {
    roles: rolesRows.map((r) => r.slug),
    permissions: permRows.map((p) => p.code),
    isStaff: rolesRows.some((r) => Number(r.is_staff) === 1),
  };
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const token = extractBearerOrCookieToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Autenticação necessária.' });
    }

    // Strict CSRF defense for cookie-authenticated mutations
    if (!req.headers.authorization && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const requestedWith = req.headers['x-requested-with'];
      const origin = req.headers.origin;
      const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
      const appUrl = process.env.APP_URL?.trim();
      let appOriginHost = '';
      try {
        if (appUrl && appUrl !== 'MY_APP_URL') appOriginHost = new URL(appUrl).host.toLowerCase();
      } catch {
        appOriginHost = '';
      }

      let originMatches = false;
      if (origin) {
        try {
          const parsedHost = new URL(origin).host.toLowerCase();
          originMatches = Boolean((reqHost && parsedHost === reqHost) || (appOriginHost && parsedHost === appOriginHost));
        } catch {
          originMatches = false;
        }
      }

      // If Origin header is present, it MUST strictly match host/APP_URL even if X-Requested-With is set.
      // If Origin is omitted by the browser on same-origin fetch, require explicit X-Requested-With header.
      if ((origin && !originMatches) || (!origin && requestedWith !== 'XMLHttpRequest')) {
        await recordSecurityEvent({
          severity: 'HIGH',
          eventType: 'CSRF_BLOCKED',
          description: `Blocked cross-origin mutation on ${req.path}`,
          req,
        });
        return res.status(403).json({ error: 'Solicitação bloqueada pela validação de origem.' });
      }
    }

    const tokenHash = hashToken(token);
    const db = getDb();
    const row = await db.queryOne<{
      session_id: string;
      user_id: string;
      mfa_verified: number;
      last_active_at: string;
      expires_at: string;
      revoked_at: string | null;
      email: string;
      is_active: number;
      mfa_enabled: number;
      full_name: string | null;
    }>(
      `SELECT s.id as session_id, s.user_id, s.mfa_verified, s.last_active_at, s.expires_at, s.revoked_at,
              u.email, u.is_active, u.mfa_enabled, p.full_name
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE s.token_hash = ?`,
      [tokenHash],
    );

    if (!row || row.revoked_at) {
      return res.status(401).json({ error: 'Sessão inválida ou encerrada.' });
    }

    if (Number(row.is_active) !== 1) {
      return res.status(403).json({ error: 'Conta desativada. Entre em contato com a administração.' });
    }

    const now = Date.now();
    const nowSql = nowUtcSql();
    const expiresAtMs = parseUtcDateMs(row.expires_at);
    if (!Number.isNaN(expiresAtMs) && expiresAtMs <= now) {
      await db.execute('UPDATE sessions SET revoked_at = ? WHERE id = ?', [nowSql, row.session_id]);
      return res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
    }

    const lastActiveMs = parseUtcDateMs(row.last_active_at);
    if (!Number.isNaN(lastActiveMs) && now - lastActiveMs > SESSION_INACTIVITY_MINUTES * 60 * 1000) {
      await db.execute('UPDATE sessions SET revoked_at = ? WHERE id = ?', [nowSql, row.session_id]);
      return res.status(401).json({ error: 'Sessão encerrada por inatividade.' });
    }

    await db.execute('UPDATE sessions SET last_active_at = ? WHERE id = ?', [nowSql, row.session_id]);

    const rp = await getUserRolesAndPermissions(row.user_id);
    req.auth = {
      userId: row.user_id,
      email: row.email,
      fullName: row.full_name || row.email,
      sessionId: row.session_id,
      mfaVerified: Number(row.mfa_verified) === 1,
      mfaEnabled: Number(row.mfa_enabled) === 1,
      roles: rp.roles,
      permissions: rp.permissions,
      isStaff: rp.isStaff,
    };
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireStaffMfa(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.auth) return res.status(401).json({ error: 'Não autenticado.' });
  if (!req.auth.isStaff) {
    void recordAuditLog({
      userId: req.auth.userId,
      userEmail: req.auth.email,
      operationType: 'ACCESS_DENIED',
      resource: req.path,
      outcome: 'DENIED',
      req,
    });
    return res.status(403).json({ error: 'Acesso restrito à equipe autorizada.' });
  }
  if (!req.auth.mfaVerified) {
    return res.status(403).json({
      error: 'Autenticação multifator (MFA) obrigatória para acesso administrativo.',
      mfaRequired: true,
    });
  }
  return next();
}

export function requirePermission(permCode: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth) return res.status(401).json({ error: 'Não autenticado.' });
    if (!req.auth.permissions.includes(permCode)) {
      void recordAuditLog({
        userId: req.auth.userId,
        userEmail: req.auth.email,
        operationType: 'PERMISSION_DENIED',
        resource: `${req.method} ${req.path} [${permCode}]`,
        outcome: 'DENIED',
        req,
      });
      return res.status(403).json({ error: 'Você não possui permissão para executar esta operação.' });
    }
    return next();
  };
}

export function requireAnyPermission(permCodes: string[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth) return res.status(401).json({ error: 'Não autenticado.' });
    if (!permCodes.some((c) => req.auth!.permissions.includes(c))) {
      void recordAuditLog({
        userId: req.auth.userId,
        userEmail: req.auth.email,
        operationType: 'PERMISSION_DENIED',
        resource: `${req.method} ${req.path}`,
        outcome: 'DENIED',
        req,
      });
      return res.status(403).json({ error: 'Permissão insuficiente para esta operação.' });
    }
    return next();
  };
}

function buildCookiePolicy(req?: Request): string {
  const forwardedProto = String(req?.headers['x-forwarded-proto'] || '').toLowerCase();
  const isHttps =
    Boolean(req?.secure) ||
    forwardedProto === 'https' ||
    Boolean(process.env.APP_URL?.startsWith('https://'));

  if (!isHttps) {
    return 'SameSite=Lax';
  }

  // Inside cross-site preview iframes (Sec-Fetch-Site: cross-site), SameSite=None; Secure; Partitioned is needed.
  // In standard same-origin Hostinger production HTTPS requests, use strict SameSite=Lax; Secure.
  const secFetchSite = String(req?.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite === 'cross-site') {
    return 'SameSite=None; Secure; Partitioned';
  }
  return 'SameSite=Lax; Secure';
}

export function setSessionCookie(res: Response, token: string, maxAgeSeconds: number, req?: Request) {
  const parts = [
    `pront_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
    buildCookiePolicy(req),
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response, req?: Request) {
  const parts = [
    'pront_session=',
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    buildCookiePolicy(req),
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}
