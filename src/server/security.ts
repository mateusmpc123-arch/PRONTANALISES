import crypto from 'node:crypto';
import path from 'node:path';
import sanitizeHtml from 'sanitize-html';
import type { Request, Response, NextFunction } from 'express';

// Ephemeral fallback keys are strictly restricted to non-production dev/test mode.
// Production (NODE_ENV=production) NEVER permits ephemeral or predictable keys.
let devSessionSecret: string | null = null;
let devEncryptionKey: Buffer | null = null;

export function isProductionStrict(): boolean {
  return process.env.NODE_ENV === 'production' && process.env.PRONTANALISES_DEV !== '1';
}

export function parseEnvBool(raw: string | undefined, defaultValue = false): boolean {
  if (raw === undefined || raw === null) return defaultValue;
  const norm = String(raw).trim().toLowerCase();
  if (!norm) return defaultValue;
  if (norm === 'true' || norm === '1' || norm === 'yes' || norm === 'on') return true;
  if (norm === 'false' || norm === '0' || norm === 'no' || norm === 'off') return false;
  return defaultValue;
}

export function isClinicalModuleEnabled(): boolean {
  return parseEnvBool(process.env.CLINICAL_MODULE_ENABLED, false);
}

export function getValidInstallPasscode(): string | null {
  const code = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
  if (!code || code.length < 16) return null;
  if (/^(change_me|my_|test|example|123456|000000)/i.test(code)) return null;
  return code;
}

export function isValidSessionSecret(raw: string | undefined): raw is string {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (trimmed.length < 32) return false;
  if (/^(change_me|my_|test|example|123456|000000)/i.test(trimmed)) return false;
  // Reject trivial single-character repetition
  if (new Set(trimmed).size < 8) return false;
  return true;
}

export function isValidClinicalKey(raw: string | undefined): raw is string {
  if (!raw) return false;
  return /^[0-9a-fA-F]{64}$/.test(raw.trim());
}

export function getSessionSecret(): string {
  const raw = process.env.SESSION_SECRET;
  if (isValidSessionSecret(raw)) {
    return raw.trim();
  }
  if (isProductionStrict()) {
    throw new Error(
      'Erro crítico de segurança: SESSION_SECRET ausente ou fraco em produção. Gere com "npm run secrets:generate" (mín. 32 caracteres aleatórios).',
    );
  }
  if (!devSessionSecret) {
    devSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return devSessionSecret;
}

export function getEncryptionKey(): Buffer {
  const raw = process.env.CLINICAL_ENCRYPTION_KEY?.trim();
  if (raw) {
    if (isValidClinicalKey(raw)) {
      return Buffer.from(raw, 'hex');
    }
    throw new Error(
      'Formato inválido de CLINICAL_ENCRYPTION_KEY: informe exatamente 64 caracteres hexadecimais (32 bytes para AES-256-GCM).',
    );
  }
  if (isProductionStrict()) {
    throw new Error(
      'Erro crítico de segurança: CLINICAL_ENCRYPTION_KEY ausente em produção. Gere com "npm run secrets:generate" e configure no ambiente do servidor.',
    );
  }
  if (!devEncryptionKey) {
    devEncryptionKey = crypto.randomBytes(32);
  }
  return devEncryptionKey;
}

export function validateProductionSecurityConfig(): void {
  if (!isProductionStrict()) return;
  getSessionSecret();
  getEncryptionKey();
}

const installSigningNonce = crypto.randomBytes(32).toString('hex');
let installSessionEpoch = 1;

export function revokeAllInstallSessions(): void {
  installSessionEpoch += 1;
}

export function createInstallSessionToken(): string {
  const passcode = getValidInstallPasscode() || 'no-passcode';
  const exp = Date.now() + 45 * 60 * 1000;
  const payload = `${exp}.${installSessionEpoch}.${crypto.randomBytes(8).toString('hex')}`;
  const key = crypto.createHash('sha256').update(`${installSigningNonce}:${passcode}`).digest();
  const sig = crypto.createHmac('sha256', key).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifyInstallSessionToken(token: string | undefined | null): boolean {
  if (!token) return false;
  const parts = String(token).trim().split('.');
  if (parts.length !== 4) return false;
  const [expStr, epochStr, nonce, sig] = parts;
  const exp = Number(expStr);
  const epoch = Number(epochStr);
  if (!Number.isFinite(exp) || exp <= Date.now()) return false;
  if (epoch !== installSessionEpoch) return false;
  const passcode = getValidInstallPasscode() || 'no-passcode';
  const payload = `${expStr}.${epochStr}.${nonce}`;
  const key = crypto.createHash('sha256').update(`${installSigningNonce}:${passcode}`).digest();
  const expectedSig = crypto.createHmac('sha256', key).update(payload).digest('hex');
  return timingSafeEqualString(sig, expectedSig);
}

// Password policy: min 10 chars, upper, lower, digit, symbol
export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string' || password.length < 10 || password.length > 128) {
    return 'A senha deve ter entre 10 e 128 caracteres.';
  }
  if (!/[a-z]/.test(password)) return 'A senha deve conter ao menos uma letra minúscula.';
  if (!/[A-Z]/.test(password)) return 'A senha deve conter ao menos uma letra maiúscula.';
  if (!/[0-9]/.test(password)) return 'A senha deve conter ao menos um número.';
  if (!/[^a-zA-Z0-9]/.test(password)) return 'A senha deve conter ao menos um caractere especial.';
  return null;
}

// Memory-hard scrypt password hashing (OWASP compliant, native Node crypto with zero C++ build failure risk on Hostinger)
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt$16384$8$1$${salt}$${derivedKey.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  try {
    const parts = storedHash.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    const salt = parts[4];
    const hashHex = parts[5];
    const derivedKey = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(password, salt, 64, { N, r, p }, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    const expected = Buffer.from(hashHex, 'hex');
    if (derivedKey.length !== expected.length) return false;
    return crypto.timingSafeEqual(derivedKey, expected);
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return crypto.createHmac('sha256', getSessionSecret()).update(token).digest('hex');
}

export function generateRandomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// AES-256-GCM authenticated encryption for clinical PDFs and backups
export function encryptBuffer(plain: Buffer): Buffer {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // Format: [12 bytes IV][16 bytes Tag][Ciphertext]
  return Buffer.concat([iv, authTag, encrypted]);
}

export function decryptBuffer(payload: Buffer): Buffer {
  if (payload.length < 28) throw new Error('Payload criptografado inválido.');
  const key = getEncryptionKey();
  const iv = payload.subarray(0, 12);
  const authTag = payload.subarray(12, 28);
  const ciphertext = payload.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

// RFC 6238 TOTP (Base32 secret + 6-digit 30s window)
const BASE32_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTotpSecret(length = 20): string {
  const bytes = crypto.randomBytes(length);
  let result = '';
  for (let i = 0; i < bytes.length; i++) {
    result += BASE32_CHARS[bytes[i] % 32];
  }
  return result;
}

function base32Decode(encoded: string): Buffer {
  const cleaned = encoded.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_CHARS.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

export function generateTotpCode(secret: string, stepOffset = 0): string {
  const key = base32Decode(secret);
  const counter = Math.floor(Date.now() / 1000 / 30) + stepOffset;
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secret: string, code: string): boolean {
  if (!/^\d{6}$/.test(code.trim())) return false;
  for (const offset of [-1, 0, 1]) {
    const expected = generateTotpCode(secret, offset);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(code.trim()))) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(accountName: string, secret: string, issuer = 'Prontanálises Medicina Diagnóstica'): string {
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

// Magic byte inspection for safe uploads
export function verifyFileMagicBytes(buffer: Buffer, expectedKind: 'image' | 'pdf'): { valid: boolean; mime?: string; ext?: string } {
  if (buffer.length < 8) return { valid: false };
  if (expectedKind === 'pdf') {
    if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
      return { valid: true, mime: 'application/pdf', ext: 'pdf' };
    }
    return { valid: false };
  }
  // PNG: 89 50 4E 47
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { valid: true, mime: 'image/png', ext: 'png' };
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, mime: 'image/jpeg', ext: 'jpg' };
  }
  // WebP: RIFF .... WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { valid: true, mime: 'image/webp', ext: 'webp' };
  }
  return { valid: false };
}

// Path confinement guard
export function resolveSafePath(baseDir: string, unsafeSegment: string): string {
  const resolvedBase = path.resolve(baseDir);
  const safeName = path.basename(unsafeSegment).replace(/[^a-zA-Z0-9._-]/g, '_');
  const target = path.resolve(resolvedBase, safeName);
  if (!target.startsWith(resolvedBase + path.sep)) {
    throw new Error('Caminho de arquivo inválido.');
  }
  return target;
}

// Safe URL check for navigation/media links (prevents javascript:, data:text/html, vbscript:)
export function isSafeHttpUrl(url: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

// SSRF protection for backend/external integration URLs (blocks loopback, metadata, private IP ranges)
export function isSafeExternalEndpointUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

// Consolidated HTML sanitizer using sanitize-html with strict explicit allowlist
const ALLOWED_EDITORIAL_TAGS = [
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'br',
  'hr',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'blockquote',
  'ul',
  'ol',
  'li',
  'a',
  'img',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'code',
  'pre',
  'span',
  'div',
];

export function sanitizeEditorialHtml(html: string): string {
  return sanitizeHtml(String(html || ''), {
    allowedTags: ALLOWED_EDITORIAL_TAGS,
    allowedAttributes: {
      a: ['href', 'name', 'target', 'rel', 'title'],
      img: ['src', 'alt', 'title', 'width', 'height'],
      th: ['colspan', 'rowspan'],
      td: ['colspan', 'rowspan'],
      '*': ['class'],
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesByTag: {
      img: ['http', 'https'],
      a: ['http', 'https', 'mailto', 'tel'],
    },
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'iframe', 'object', 'embed', 'svg', 'math'],
    transformTags: {
      a: (_tagName, attribs) => {
        const href = attribs.href && (attribs.href.startsWith('/') || /^https?:|^mailto:|^tel:/i.test(attribs.href))
          ? attribs.href
          : '#';
        return {
          tagName: 'a',
          attribs: {
            ...attribs,
            href,
            rel: 'noopener noreferrer',
          },
        };
      },
      img: (_tagName, attribs) => {
        const src = attribs.src && (attribs.src.startsWith('/') || /^https?:\/\//i.test(attribs.src)) ? attribs.src : '';
        return {
          tagName: 'img',
          attribs: {
            ...attribs,
            src,
          },
        };
      },
    },
  });
}

// Simple sliding-window in-memory rate limiter with periodic pruning
interface Bucket {
  count: number;
  resetAt: number;
}
const rateBuckets = new Map<string, Bucket>();

function pruneRateBuckets(now: number) {
  if (rateBuckets.size < 2000) return;
  for (const [k, b] of rateBuckets.entries()) {
    if (b.resetAt <= now) rateBuckets.delete(k);
  }
}

export function createRateLimiter(options: { windowMs: number; max: number; keyPrefix: string }) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    pruneRateBuckets(now);
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }
    if (bucket.count >= options.max) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: 'Muitas solicitações em sequência. Aguarde alguns instantes e tente novamente.',
      });
    }
    bucket.count += 1;
    return next();
  };
}

// Restrictive CORS middleware: allows same-host or configured APP_URL only
export function corsMiddleware(req: Request, res: Response, next: NextFunction) {
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');

  if (!origin) {
    return next();
  }

  let allowed = false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
    if (reqHost && originHost === reqHost) {
      allowed = true;
    }
    const appUrl = process.env.APP_URL?.trim();
    if (!allowed && appUrl && appUrl !== 'MY_APP_URL') {
      const appOrigin = new URL(appUrl).origin;
      if (origin === appOrigin) allowed = true;
    }
  } catch {
    allowed = false;
  }

  if (allowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  }

  if (req.method === 'OPTIONS' || ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return res.status(403).json({ error: 'Origem não autorizada para esta operação.' });
  }
  return next();
}

// Integration readiness helpers (without exposing secrets)
export type SystemHealthStatus = 'Funcionando' | 'Não configurado' | 'Desativado' | 'Erro de configuração';

export interface IntegrationStatusInfo {
  configStatus: 'Configurado' | 'Não configurado' | 'Erro de configuração';
  runtimeStatus: 'Ativo' | 'Inativo';
  systemStatus: SystemHealthStatus;
  details: string;
}

export function evaluateIntegrationStatus(
  slug: string,
  isEnabled: boolean,
  endpointUrl: string | null | undefined,
  gscSettingValue?: string,
): IntegrationStatusInfo {
  if (slug === 'int-portal-externo') {
    const valid = Boolean(endpointUrl && isSafeHttpUrl(endpointUrl));
    return {
      configStatus: valid ? 'Configurado' : 'Erro de configuração',
      runtimeStatus: isEnabled && valid ? 'Ativo' : 'Inativo',
      systemStatus: !valid ? 'Erro de configuração' : isEnabled ? 'Funcionando' : 'Desativado',
      details: valid ? 'Portal oficial externo configurado.' : 'URL do portal externo ausente ou inválida.',
    };
  }
  if (slug === 'int-smtp') {
    const hasHost = Boolean(process.env.SMTP_HOST?.trim());
    const hasUser = Boolean(process.env.SMTP_USER?.trim());
    const hasPass = Boolean(process.env.SMTP_PASS?.trim());
    const partial = (hasHost || hasUser || hasPass) && !(hasHost && hasUser && hasPass);
    const configured = hasHost && hasUser && hasPass;
    return {
      configStatus: partial ? 'Erro de configuração' : configured ? 'Configurado' : 'Não configurado',
      runtimeStatus: isEnabled && configured ? 'Ativo' : 'Inativo',
      systemStatus: partial ? 'Erro de configuração' : !configured ? 'Não configurado' : isEnabled ? 'Funcionando' : 'Desativado',
      details: configured
        ? 'Variáveis SMTP carregadas no servidor.'
        : partial
          ? 'Configuração SMTP incompleta (verifique SMTP_HOST, SMTP_USER e SMTP_PASS).'
          : 'Aguardando variáveis SMTP_* no ambiente.',
    };
  }
  if (slug === 'int-whatsapp') {
    const hasToken = Boolean(process.env.WHATSAPP_API_TOKEN?.trim());
    const hasPhone = Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || process.env.WHATSAPP_PHONE_NUMBER?.trim());
    const partial = (hasToken || hasPhone) && !(hasToken && hasPhone);
    const configured = hasToken && hasPhone;
    return {
      configStatus: partial ? 'Erro de configuração' : configured ? 'Configurado' : 'Não configurado',
      runtimeStatus: isEnabled && configured ? 'Ativo' : 'Inativo',
      systemStatus: partial ? 'Erro de configuração' : !configured ? 'Não configurado' : isEnabled ? 'Funcionando' : 'Desativado',
      details: configured
        ? 'WhatsApp Business API configurada no servidor (botões wa.me também ativos).'
        : partial
          ? 'Configuração incompleta da API WhatsApp.'
          : 'Links diretos wa.me funcionando normalmente; API automática não configurada.',
    };
  }
  if (slug === 'int-lab-api') {
    const urlCandidate = process.env.LAB_API_BASE_URL?.trim() || endpointUrl?.trim() || '';
    const hasUrl = Boolean(urlCandidate);
    const validUrl = hasUrl ? isSafeExternalEndpointUrl(urlCandidate) : false;
    const hasKey = Boolean(process.env.LAB_API_KEY?.trim());
    const partial = (hasUrl && !validUrl) || ((hasUrl || hasKey) && !(validUrl && hasKey));
    const configured = validUrl && hasKey && isClinicalModuleEnabled();
    return {
      configStatus: partial ? 'Erro de configuração' : validUrl && hasKey ? 'Configurado' : 'Não configurado',
      runtimeStatus: isEnabled && configured ? 'Ativo' : 'Inativo',
      systemStatus: partial
        ? 'Erro de configuração'
        : !(validUrl && hasKey)
          ? 'Não configurado'
          : !isClinicalModuleEnabled() || !isEnabled
            ? 'Desativado'
            : 'Funcionando',
      details:
        validUrl && hasKey && !isClinicalModuleEnabled()
          ? 'Credenciais presentes, mas módulo clínico bloqueado (CLINICAL_MODULE_ENABLED=false).'
          : configured
            ? 'Credenciais da API laboratorial detectadas.'
            : partial
              ? 'Verifique LAB_API_BASE_URL (HTTPS externo) e LAB_API_KEY.'
              : 'Desativada até recebimento das credenciais oficiais do LIS.',
    };
  }
  if (slug === 'int-gsc') {
    const code = process.env.GOOGLE_SEARCH_CONSOLE_VERIFICATION?.trim() || gscSettingValue?.trim();
    return {
      configStatus: code ? 'Configurado' : 'Não configurado',
      runtimeStatus: isEnabled && Boolean(code) ? 'Ativo' : 'Inativo',
      systemStatus: !code ? 'Não configurado' : isEnabled ? 'Funcionando' : 'Desativado',
      details: code ? 'Meta tag de verificação configurada.' : 'Informe o código de verificação no painel ou .env.',
    };
  }
  if (slug === 'int-gemini') {
    const hasKey = Boolean(process.env.GEMINI_API_KEY?.trim() && !process.env.GEMINI_API_KEY.includes('MY_GEMINI_API_KEY'));
    return {
      configStatus: hasKey ? 'Configurado' : 'Não configurado',
      runtimeStatus: isEnabled && hasKey ? 'Ativo' : 'Inativo',
      systemStatus: !hasKey ? 'Não configurado' : isEnabled ? 'Funcionando' : 'Desativado',
      details: hasKey
        ? 'Chave Gemini configurada no servidor (uso opcional desacoplado do site público).'
        : 'Desativada; o site institucional e administrativo não dependem de IA.',
    };
  }
  if (slug === 'int-maps') {
    return {
      configStatus: 'Configurado',
      runtimeStatus: isEnabled ? 'Ativo' : 'Inativo',
      systemStatus: isEnabled ? 'Funcionando' : 'Desativado',
      details: 'Mapa local via OpenStreetMap e link direto de rotas ativos.',
    };
  }
  return {
    configStatus: endpointUrl ? 'Configurado' : 'Não configurado',
    runtimeStatus: isEnabled ? 'Ativo' : 'Inativo',
    systemStatus: !endpointUrl ? 'Não configurado' : isEnabled ? 'Funcionando' : 'Desativado',
    details: 'Integração gerenciada pelo painel.',
  };
}

// Security headers compatible with Vite dev mode and hardened in production
export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction) {
  const isProd = process.env.NODE_ENV === 'production' && !process.env.PRONTANALISES_DEV;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      isProd ? "script-src 'self' 'unsafe-inline'" : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https://*.tile.openstreetmap.org",
      "connect-src 'self'",
      "frame-src 'self' https://www.openstreetmap.org",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  );
  next();
}
