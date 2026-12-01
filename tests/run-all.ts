import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { generateTotpCode } from '../src/server/security.ts';

const ROOT_DIR = process.cwd();
const PORT = 3491;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'prontanalises-e2e-'));
const DATA_DIR = path.join(TMP_ROOT, 'data');
const STORAGE_DIR = path.join(TMP_ROOT, 'storage');

const SESSION_SECRET = crypto.randomBytes(32).toString('hex');
const CLINICAL_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
const BOOTSTRAP_PASSCODE = 'PRONT-TEST-PASS-2026-SECURE';

function makeTestEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    ...process.env,
    NODE_ENV: 'test',
    SERVE_STATIC_BUILD: '1',
    CLINICAL_MODULE_ENABLED: 'false',
    PORT: String(PORT),
    APP_URL: BASE_URL,
    DATA_DIR,
    STORAGE_DIR,
    DB_HOST: '',
    DB_NAME: '',
    DB_USER: '',
    DB_PASSWORD: '',
    SESSION_SECRET,
    CLINICAL_ENCRYPTION_KEY,
    ADMIN_BOOTSTRAP_PASSCODE: BOOTSTRAP_PASSCODE,
    SMTP_HOST: '',
    SMTP_USER: '',
    SMTP_PASS: '',
    WHATSAPP_API_TOKEN: '',
    LAB_API_BASE_URL: '',
    LAB_API_KEY: '',
    GEMINI_API_KEY: '',
    ...extra,
  };
}

function spawnBuiltServer(env: NodeJS.ProcessEnv): ChildProcess {
  const serverEntry = path.resolve(ROOT_DIR, 'dist-server', 'server.mjs');
  assert.ok(fs.existsSync(serverEntry), 'dist-server/server.mjs deve existir. Execute npm run build antes.');
  return spawn(process.execPath, [serverEntry], {
    cwd: ROOT_DIR,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function expectStartupFailure(label: string, env: NodeJS.ProcessEnv, expectedSubstring: string): Promise<void> {
  const proc = spawnBuiltServer(env);
  let output = '';
  proc.stdout?.on('data', (d) => (output += d.toString()));
  proc.stderr?.on('data', (d) => (output += d.toString()));

  const exitCode = await new Promise<number | null>((resolve, reject) => {
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`${label}: servidor não falhou dentro de 8s (iniciou indevidamente). Logs:\n${output}`));
    }, 8000);
    proc.once('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });

  assert.notEqual(exitCode, 0, `${label}: código de saída deve ser diferente de zero`);
  assert.ok(
    output.includes(expectedSubstring),
    `${label}: mensagem esperada "${expectedSubstring}" ausente nos logs:\n${output}`,
  );
}

async function waitForHealth(port = PORT, timeoutMs = 15000): Promise<void> {
  const url = `http://127.0.0.1:${port}/api/health`;
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Servidor de produção não respondeu em /api/health no tempo esperado.');
}

async function stopServer(proc: ChildProcess): Promise<void> {
  if (proc.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    proc.once('exit', () => resolve());
    proc.kill('SIGTERM');
    setTimeout(() => {
      if (proc.exitCode === null) proc.kill('SIGKILL');
      resolve();
    }, 5000);
  });
}

async function apiJson<T = Record<string, unknown>>(
  urlPath: string,
  options: RequestInit & { token?: string; cookie?: string; baseUrl?: string } = {},
): Promise<{ status: number; data: T; headers: Headers }> {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }
  if (options.cookie) {
    headers.set('Cookie', options.cookie);
  }
  const targetBase = options.baseUrl || BASE_URL;
  const res = await fetch(`${targetBase}${urlPath}`, { ...options, headers });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as T) : ({} as T);
  return { status: res.status, data, headers: res.headers };
}

function nextWeekdayIso(): string {
  const d = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  while (d.getDay() === 0) d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

// 1x1 PNG pixel
const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);
const SAMPLE_PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'ascii');

async function run() {
  console.log('1. Verificando artefatos de build e Node >= 22...');
  const majorNode = Number(process.versions.node.split('.')[0]);
  assert.ok(majorNode >= 22, `Node.js >= 22 exigido, atual: ${process.versions.node}`);
  assert.ok(fs.existsSync(path.join(ROOT_DIR, 'dist', 'index.html')), 'dist/index.html ausente');
  assert.ok(fs.existsSync(path.join(ROOT_DIR, 'dist-server', 'server.mjs')), 'dist-server/server.mjs ausente');
  assert.ok(fs.existsSync(path.join(ROOT_DIR, 'database', 'database.sql')), 'database/database.sql ausente');

  console.log('2. Validando travas estritas de inicialização em NODE_ENV=production...');
  await expectStartupFailure(
    'Produção sem SESSION_SECRET forte',
    makeTestEnv({
      NODE_ENV: 'production',
      SESSION_SECRET: 'changeme-dev-only',
      DB_HOST: '127.0.0.1',
      DB_NAME: 'prontanalises',
      DB_USER: 'pront',
      DB_PASSWORD: 'secret',
    }),
    'SESSION_SECRET',
  );
  await expectStartupFailure(
    'Produção sem CLINICAL_ENCRYPTION_KEY válida',
    makeTestEnv({
      NODE_ENV: 'production',
      CLINICAL_ENCRYPTION_KEY: 'invalid-short-key',
      DB_HOST: '127.0.0.1',
      DB_NAME: 'prontanalises',
      DB_USER: 'pront',
      DB_PASSWORD: 'secret',
    }),
    'CLINICAL_ENCRYPTION_KEY',
  );
  await expectStartupFailure(
    'Produção sem MySQL/MariaDB (proibido fallback SQLite silencioso)',
    makeTestEnv({
      NODE_ENV: 'production',
      DB_HOST: '',
      DB_NAME: '',
      DB_USER: '',
      DB_PASSWORD: '',
    }),
    'MySQL/MariaDB',
  );

  console.log('2b. Validando Assistente de Instalação (/install) em 8 etapas e bloqueio permanente...');
  const INSTALL_PORT = 3492;
  const INSTALL_BASE = `http://127.0.0.1:${INSTALL_PORT}`;
  const TMP_INSTALL_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'prontanalises-install-'));
  const INSTALL_DATA_DIR = path.join(TMP_INSTALL_ROOT, 'data');
  const INSTALL_STORAGE_DIR = path.join(TMP_INSTALL_ROOT, 'storage');

  let installProc = spawnBuiltServer(
    makeTestEnv({
      PORT: String(INSTALL_PORT),
      APP_URL: INSTALL_BASE,
      DATA_DIR: INSTALL_DATA_DIR,
      STORAGE_DIR: INSTALL_STORAGE_DIR,
      PRONTANALISES_INSTALL_MODE: '1',
      SESSION_SECRET: '',
      CLINICAL_ENCRYPTION_KEY: '',
    }),
  );
  let installLogs = '';
  installProc.stdout?.on('data', (d) => (installLogs += d.toString()));
  installProc.stderr?.on('data', (d) => (installLogs += d.toString()));

  try {
    await waitForHealth(INSTALL_PORT);
    const installHtml = await fetch(`${INSTALL_BASE}/install`);
    assert.equal(installHtml.status, 200);
    assert.ok((await installHtml.text()).includes('<div id="root"></div>'));

    const statusInit = await apiJson<{ locked: boolean; unlocked: boolean; passcodeConfigured: boolean }>(
      '/api/install/status',
      { baseUrl: INSTALL_BASE },
    );
    assert.equal(statusInit.status, 200);
    assert.equal(statusInit.data.locked, false);
    assert.equal(statusInit.data.unlocked, false);
    assert.equal(statusInit.data.passcodeConfigured, true);

    const envBeforeUnlock = await apiJson('/api/install/environment', { baseUrl: INSTALL_BASE });
    assert.equal(envBeforeUnlock.status, 401);

    const wrongUnlock = await apiJson('/api/install/unlock', {
      baseUrl: INSTALL_BASE,
      method: 'POST',
      body: JSON.stringify({ installCode: 'CODIGO-INVALIDO-999999' }),
    });
    assert.equal(wrongUnlock.status, 403);

    const unlockRes = await apiJson<{ unlocked: boolean; installToken: string }>('/api/install/unlock', {
      baseUrl: INSTALL_BASE,
      method: 'POST',
      body: JSON.stringify({ installCode: BOOTSTRAP_PASSCODE }),
    });
    assert.equal(unlockRes.status, 200);
    const installToken = unlockRes.data.installToken;
    assert.ok(installToken.length >= 20);

    const envRes = await apiJson<{ checks: Array<{ id: string; status: string }> }>('/api/install/environment', {
      baseUrl: INSTALL_BASE,
      headers: { 'X-Install-Token': installToken },
    });
    assert.equal(envRes.status, 200);
    assert.ok(envRes.data.checks.length >= 9);

    const testDbRes = await apiJson<{ ok: boolean }>('/api/install/test-db', {
      baseUrl: INSTALL_BASE,
      method: 'POST',
      headers: { 'X-Install-Token': installToken },
      body: JSON.stringify({ mode: 'sqlite-local' }),
    });
    assert.equal(testDbRes.status, 200);
    assert.equal(testDbRes.data.ok, true);

    const mig1 = await apiJson<{ migrated: boolean; counts: { doctors: number; insuranceProviders: number; publishedPosts: number } }>(
      '/api/install/migrate',
      {
        baseUrl: INSTALL_BASE,
        method: 'POST',
        headers: { 'X-Install-Token': installToken },
        body: JSON.stringify({ mode: 'sqlite-local' }),
      },
    );
    assert.equal(mig1.status, 200);
    assert.equal(mig1.data.migrated, true);
    assert.equal(mig1.data.counts.doctors, 2);
    assert.equal(mig1.data.counts.insuranceProviders, 4);
    assert.equal(mig1.data.counts.publishedPosts, 4);

    // Idempotent second migration call
    const mig2 = await apiJson<{ migrated: boolean }>('/api/install/migrate', {
      baseUrl: INSTALL_BASE,
      method: 'POST',
      headers: { 'X-Install-Token': installToken },
      body: JSON.stringify({ mode: 'sqlite-local' }),
    });
    assert.equal(mig2.status, 200);
    assert.equal(mig2.data.migrated, true);

    const secStep = await apiJson<{
      sessionSecretReady: boolean;
      clinicalKeyReady: boolean;
      clinicalModuleEnabled: boolean;
      persisted: boolean;
    }>('/api/install/security', {
      baseUrl: INSTALL_BASE,
      method: 'POST',
      headers: { 'X-Install-Token': installToken },
    });
    assert.equal(secStep.status, 200);
    assert.equal(secStep.data.sessionSecretReady, true);
    assert.equal(secStep.data.clinicalKeyReady, true);
    assert.equal(secStep.data.clinicalModuleEnabled, false);
    assert.equal(secStep.data.persisted, true);

    const secretsFile = path.join(INSTALL_STORAGE_DIR, 'config', 'prontanalises.secrets.json');
    assert.ok(fs.existsSync(secretsFile), 'Chaves geradas no instalador devem ser persistidas com segurança em runtimeConfig');
    const savedSecrets = JSON.parse(fs.readFileSync(secretsFile, 'utf8')) as Record<string, string>;
    assert.ok(savedSecrets.SESSION_SECRET && savedSecrets.SESSION_SECRET.length >= 64);
    assert.ok(savedSecrets.CLINICAL_ENCRYPTION_KEY && savedSecrets.CLINICAL_ENCRYPTION_KEY.length >= 64);
    assert.ok(!JSON.stringify(secStep.data).includes(savedSecrets.SESSION_SECRET), 'Nunca expor SESSION_SECRET no HTTP response');
    assert.ok(!JSON.stringify(secStep.data).includes(savedSecrets.CLINICAL_ENCRYPTION_KEY), 'Nunca expor CLINICAL_ENCRYPTION_KEY no HTTP response');

    const instAdmin = await apiJson<{ token: string; mfaSecret: string }>('/api/install/create-admin', {
      baseUrl: INSTALL_BASE,
      method: 'POST',
      headers: { 'X-Install-Token': installToken },
      body: JSON.stringify({
        fullName: 'Admin Instalador',
        email: 'instalador@prontanalises.local',
        password: 'InstallStrong!2026',
        confirmPassword: 'InstallStrong!2026',
      }),
    });
    assert.equal(instAdmin.status, 201);

    const mfaConfirm = await apiJson('/api/auth/mfa/verify', {
      baseUrl: INSTALL_BASE,
      method: 'POST',
      token: instAdmin.data.token,
      body: JSON.stringify({ code: generateTotpCode(instAdmin.data.mfaSecret) }),
    });
    assert.equal(mfaConfirm.status, 200);

    // Without installToken, /install/status must already show locked after admin creation
    const statusAnonAfterAdmin = await apiJson<{ locked: boolean }>('/api/install/status', { baseUrl: INSTALL_BASE });
    assert.equal(statusAnonAfterAdmin.data.locked, true);

    // Active wizard session continues Steps 6-8
    const instGet = await apiJson<{ settings: Record<string, string> }>('/api/install/institutional', {
      baseUrl: INSTALL_BASE,
      headers: { 'X-Install-Token': installToken },
    });
    assert.equal(instGet.status, 200);
    assert.ok(instGet.data.settings.company_name.includes('Prontanálises'));

    const instSave = await apiJson('/api/install/institutional', {
      baseUrl: INSTALL_BASE,
      method: 'POST',
      headers: { 'X-Install-Token': installToken },
      body: JSON.stringify({ settings: { seo_title: 'Prontanálises — Configurado via Instalador' } }),
    });
    assert.equal(instSave.status, 200);

    const intSave = await apiJson('/api/install/integrations', {
      baseUrl: INSTALL_BASE,
      method: 'POST',
      headers: { 'X-Install-Token': installToken },
      body: JSON.stringify({ skipped: true }),
    });
    assert.equal(intSave.status, 200);

    const completeRes = await apiJson<{ completed: boolean; locked: boolean }>('/api/install/complete', {
      baseUrl: INSTALL_BASE,
      method: 'POST',
      headers: { 'X-Install-Token': installToken },
    });
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.data.completed, true);
    assert.equal(completeRes.data.locked, true);

    // Permanently locked (HTTP 410) even with old installToken
    const statusLockedAfterComplete = await apiJson<{ locked: boolean; completed: boolean }>('/api/install/status', {
      baseUrl: INSTALL_BASE,
      headers: { 'X-Install-Token': installToken },
    });
    assert.equal(statusLockedAfterComplete.data.locked, true);
    const unlockAfterComplete = await apiJson('/api/install/unlock', {
      baseUrl: INSTALL_BASE,
      method: 'POST',
      body: JSON.stringify({ installCode: BOOTSTRAP_PASSCODE }),
    });
    assert.equal(unlockAfterComplete.status, 410);
    const bootAfterInstall = await apiJson('/api/auth/bootstrap-admin', {
      baseUrl: INSTALL_BASE,
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Dup',
        email: 'dup@prontanalises.local',
        password: 'InstallStrong!2026',
        bootstrapPasscode: BOOTSTRAP_PASSCODE,
      }),
    });
    assert.equal(bootAfterInstall.status, 410);

    // Restart installed server WITHOUT SESSION_SECRET/CLINICAL_ENCRYPTION_KEY in env -> runtimeConfig loads persisted keys
    await stopServer(installProc);
    installProc = spawnBuiltServer(
      makeTestEnv({
        PORT: String(INSTALL_PORT),
        APP_URL: INSTALL_BASE,
        DATA_DIR: INSTALL_DATA_DIR,
        STORAGE_DIR: INSTALL_STORAGE_DIR,
        SESSION_SECRET: '',
        CLINICAL_ENCRYPTION_KEY: '',
      }),
    );
    await waitForHealth(INSTALL_PORT);
    const persistedSite = await apiJson<{ settings: Record<string, string> }>('/api/public/site-data', {
      baseUrl: INSTALL_BASE,
    });
    assert.equal(persistedSite.status, 200);
    assert.equal(persistedSite.data.settings.seo_title, 'Prontanálises — Configurado via Instalador');
  } catch (err) {
    console.error('\nLogs do servidor durante teste de instalação:\n', installLogs);
    throw err;
  } finally {
    await stopServer(installProc);
    fs.rmSync(TMP_INSTALL_ROOT, { recursive: true, force: true });
  }

  let proc = spawnBuiltServer(makeTestEnv());
  let logs = '';
  proc.stdout?.on('data', (d) => (logs += d.toString()));
  proc.stderr?.on('data', (d) => (logs += d.toString()));

  try {
    await waitForHealth();
    console.log('3. Servidor compilado iniciado em modo estático (/api/health).');

    const health = await apiJson<{ status: string; database: string; driver: string }>('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');
    assert.equal(health.data.database, 'connected');

    // SPA routes must return 200 HTML (no 404 on direct navigation / refresh)
    for (const spaPath of ['/', '/sobre-nos', '/exames-laboratoriais', '/blog', '/portal-do-paciente', '/admin', '/install']) {
      const r = await fetch(`${BASE_URL}${spaPath}`);
      assert.equal(r.status, 200, `Rota SPA ${spaPath} deve retornar 200`);
      const body = await r.text();
      assert.ok(body.includes('<div id="root"></div>'), `Rota SPA ${spaPath} deve entregar index.html`);
    }

    // Unknown /api route must return JSON 404
    const api404 = await apiJson('/api/nao-existe');
    assert.equal(api404.status, 404);

    // Robots & Sitemap
    const robots = await fetch(`${BASE_URL}/robots.txt`);
    assert.equal(robots.status, 200);
    const robotsText = await robots.text();
    assert.ok(robotsText.includes('Disallow: /admin'));
    assert.ok(robotsText.includes('Disallow: /install'));
    const sitemap = await fetch(`${BASE_URL}/sitemap.xml`);
    assert.equal(sitemap.status, 200);
    assert.ok((await sitemap.text()).includes('/exames-laboratoriais/hemograma-completo'));

    console.log('4. Validando conteúdo institucional preservado...');
    const siteData = await apiJson<{
      clinicalModuleEnabled: boolean;
      settings: Record<string, string>;
      doctors: Array<{ full_name: string }>;
      insuranceProviders: Array<{ name: string }>;
      recentPosts: Array<{ slug: string }>;
    }>('/api/public/site-data');
    assert.equal(siteData.status, 200);
    assert.equal(siteData.data.clinicalModuleEnabled, false);
    assert.equal(siteData.data.settings.results_mode, 'external');
    assert.equal(siteData.data.settings.results_portal_url, 'https://www.laboratorioprontanalises.com.br/');
    assert.equal(siteData.data.doctors.length, 2);
    assert.equal(siteData.data.insuranceProviders.length, 4);
    assert.equal(siteData.data.recentPosts.length, 4);

    const publicBlog = await apiJson<{ posts: Array<{ slug: string }> }>('/api/public/blog');
    assert.equal(publicBlog.data.posts.length, 4, 'Apenas os 4 artigos publicados devem aparecer publicamente');

    console.log('5. Validando criação do Superadministrador, MFA, CSRF e trava permanente (HTTP 410)...');
    const bootStatus = await apiJson<{ needsBootstrap: boolean; bootstrapEnabled: boolean }>('/api/auth/bootstrap-status');
    assert.equal(bootStatus.status, 200);
    assert.equal(bootStatus.data.needsBootstrap, true);
    assert.equal(bootStatus.data.bootstrapEnabled, true);

    const badBoot = await apiJson('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Admin Teste',
        email: 'admin@prontanalises.local',
        password: 'AdminStrong!2026',
        bootstrapPasscode: 'ERRADO-LONGO-123456',
      }),
    });
    assert.equal(badBoot.status, 403);

    const goodBoot = await apiJson<{
      token: string;
      mfaSecret: string;
    }>('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Superadmin Prontanálises',
        email: 'superadmin@prontanalises.local',
        password: 'AdminStrong!2026',
        bootstrapPasscode: BOOTSTRAP_PASSCODE,
      }),
    });
    assert.equal(goodBoot.status, 201);
    const adminToken = goodBoot.data.token;
    const setCookieHeader = goodBoot.headers.get('set-cookie') || '';
    const sessionCookiePair = setCookieHeader.split(';')[0];
    assert.ok(sessionCookiePair.startsWith('pront_session='), 'Cookie de sessão deve ser emitido');

    const totpCode = generateTotpCode(goodBoot.data.mfaSecret);

    // Verify locked out after completion (HTTP 410)
    const secondBoot = await apiJson('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Outro Admin',
        email: 'hacker@prontanalises.local',
        password: 'AdminStrong!2026',
        bootstrapPasscode: BOOTSTRAP_PASSCODE,
      }),
    });
    assert.equal(secondBoot.status, 410);

    // Before MFA verification, admin endpoints must deny
    const preMfaDash = await apiJson('/api/admin/dashboard', { token: adminToken });
    assert.equal(preMfaDash.status, 403);

    const mfaRes = await apiJson('/api/auth/mfa/verify', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({ code: totpCode }),
    });
    assert.equal(mfaRes.status, 200);

    // CSRF rejection on cookie-authenticated mutation with mismatched Origin
    const csrfBlocked = await apiJson('/api/admin/site-settings', {
      method: 'PUT',
      cookie: sessionCookiePair,
      headers: { Origin: 'https://evil.attacker.example' },
      body: JSON.stringify({ settings: { site_title: 'Hack' } }),
    });
    assert.equal(csrfBlocked.status, 403, 'Mutação autenticada por cookie com Origin diferente deve ser bloqueada');

    const dash = await apiJson('/api/admin/dashboard', { token: adminToken });
    assert.equal(dash.status, 200);

    console.log('6. Validando integrações offline, anti-SSRF, kill-switch clínico e CMS...');
    const integrations = await apiJson<{
      integrations: Array<{ slug: string; config_status: string; runtime_status: string }>;
    }>('/api/admin/integrations', { token: adminToken });
    assert.equal(integrations.status, 200);
    const smtp = integrations.data.integrations.find((i) => i.slug === 'int-smtp');
    assert.equal(smtp?.config_status, 'Não configurado');
    assert.equal(smtp?.runtime_status, 'Inativo');
    const gemini = integrations.data.integrations.find((i) => i.slug === 'int-gemini');
    assert.equal(gemini?.runtime_status, 'Inativo');

    // Anti-SSRF rejection on private/loopback URL
    const ssrfReject = await apiJson('/api/admin/integrations/int-lis', {
      method: 'PUT',
      token: adminToken,
      body: JSON.stringify({
        is_enabled: false,
        endpoint_url: 'http://127.0.0.1:8080/internal-admin',
      }),
    });
    assert.equal(ssrfReject.status, 400, 'URL interna/loopback em integração deve ser rejeitada (anti-SSRF)');

    // Kill-switch CLINICAL_MODULE_ENABLED=false must block switching to internal mode
    const blockedInternalMode = await apiJson('/api/admin/site-settings', {
      method: 'PUT',
      token: adminToken,
      body: JSON.stringify({ settings: { results_mode: 'internal' } }),
    });
    assert.equal(blockedInternalMode.status, 403, 'Modo interno deve ser bloqueado quando CLINICAL_MODULE_ENABLED=false');

    const blockedOrdersList = await apiJson('/api/admin/results', { token: adminToken });
    assert.equal(blockedOrdersList.status, 403);

    // Edit banner & verify persistence
    const updatedBanner = await apiJson('/api/admin/banners/banner-home-1', {
      method: 'PUT',
      token: adminToken,
      body: JSON.stringify({
        title: 'Diagnósticos rápidos em São Miguel do Guaporé',
        subtitle: 'Atendimento humanizado',
        description: 'Texto atualizado via teste automatizado.',
        image_url: '/images/original/Image-1-1.png',
        cta_primary_label: 'Agendar exame',
        cta_primary_href: '/agendar',
        cta_secondary_label: 'Ver resultados',
        cta_secondary_href: '/resultados-de-exames',
        is_active: true,
      }),
    });
    assert.equal(updatedBanner.status, 200);

    // Blog CMS XSS sanitization + Tags + Filtro
    const createdPost = await apiJson<{ id: string }>('/api/admin/blog', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({
        title: 'Artigo Teste Hostinger',
        slug: 'artigo-teste-hostinger',
        excerpt: 'Resumo teste',
        content_html:
          '<p>Conteúdo seguro</p><script>alert(1)</script><svg onload="alert(2)"></svg><img src="/images/original/Image-1-1.png" onerror="alert(3)" /><a href="javascript:alert(4)">link</a>',
        category_id: 'bcat-exames',
        tags: 'Check-up, Prevenção',
        status: 'published',
      }),
    });
    assert.equal(createdPost.status, 201);
    const readBackPost = await apiJson<{ post: { content_html: string; tags: string } }>(
      '/api/public/blog/artigo-teste-hostinger',
    );
    assert.equal(readBackPost.status, 200);
    assert.ok(!readBackPost.data.post.content_html.includes('<script'));
    assert.ok(!readBackPost.data.post.content_html.includes('<svg'));
    assert.ok(!readBackPost.data.post.content_html.includes('onerror'));
    assert.ok(!readBackPost.data.post.content_html.includes('javascript:'));
    assert.ok(readBackPost.data.post.tags.toLowerCase().includes('check-up'));

    const taggedFilter = await apiJson<{ posts: Array<{ slug: string }> }>('/api/public/blog?tag=Check-up');
    assert.equal(taggedFilter.status, 200);
    assert.ok(taggedFilter.data.posts.some((p) => p.slug === 'artigo-teste-hostinger'));

    // Media upload (PNG valid + bogus rejected)
    const bogusForm = new FormData();
    bogusForm.append('file', new Blob([Buffer.from('<html>not png</html>')], { type: 'image/png' }), 'fake.png');
    const badUpload = await apiJson('/api/admin/media/upload', { method: 'POST', token: adminToken, body: bogusForm });
    assert.equal(badUpload.status, 400);

    const pngForm = new FormData();
    pngForm.append('file', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'pixel.png');
    const goodUpload = await apiJson<{ url: string }>('/api/admin/media/upload', { method: 'POST', token: adminToken, body: pngForm });
    assert.equal(goodUpload.status, 201);
    const uploadedFetch = await fetch(`${BASE_URL}${goodUpload.data.url}`);
    assert.equal(uploadedFetch.status, 200);

    console.log('7. Validando RBAC estrito e anti-escalonamento de privilégios...');
    const editorCreate = await apiJson('/api/admin/users', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({
        fullName: 'Editor Blog',
        email: 'editor@prontanalises.local',
        password: 'EditorStrong!2026',
        roleSlug: 'editor_blog',
      }),
    });
    assert.equal(editorCreate.status, 201);
    const editorLogin = await apiJson<{ token: string; mfaSecret: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'editor@prontanalises.local', password: 'EditorStrong!2026' }),
    });
    assert.equal(editorLogin.status, 200);
    await apiJson('/api/auth/mfa/verify', {
      method: 'POST',
      token: editorLogin.data.token,
      body: JSON.stringify({ code: generateTotpCode(editorLogin.data.mfaSecret) }),
    });
    const forbiddenPatients = await apiJson('/api/admin/patients', { token: editorLogin.data.token });
    assert.equal(forbiddenPatients.status, 403);
    const forbiddenUserCreate = await apiJson('/api/admin/users', {
      method: 'POST',
      token: editorLogin.data.token,
      body: JSON.stringify({
        fullName: 'Escalada',
        email: 'escalada@prontanalises.local',
        password: 'AdminStrong!2026',
        roleSlug: 'superadmin',
      }),
    });
    assert.equal(forbiddenUserCreate.status, 403);

    console.log('8. Validando agendamento e prevenção de conflito...');
    const apptDate = nextWeekdayIso();
    const book1 = await apiJson<{ protocolCode: string }>('/api/public/appointments', {
      method: 'POST',
      body: JSON.stringify({
        patientName: 'Paciente Teste',
        patientPhone: '69999990000',
        patientEmail: 'paciente.teste@prontanalises.local',
        attendanceType: 'Exame Laboratorial',
        examOrSpecialty: 'Hemograma Completo',
        preferredDate: apptDate,
        preferredTime: '08:00',
        lgpdAccepted: true,
      }),
    });
    assert.equal(book1.status, 201);
    const bookDup = await apiJson('/api/public/appointments', {
      method: 'POST',
      body: JSON.stringify({
        patientName: 'Paciente Teste',
        patientPhone: '69999990000',
        patientEmail: 'paciente.teste@prontanalises.local',
        attendanceType: 'Exame Laboratorial',
        examOrSpecialty: 'Hemograma Completo',
        preferredDate: apptDate,
        preferredTime: '08:00',
        lgpdAccepted: true,
      }),
    });
    assert.equal(bookDup.status, 409);

    console.log('9. Validando Configurações do sistema, diagnóstico ao vivo, backup completo (DB+mídia) e retenção...');
    const sysSettings = await apiJson<{
      indicators: Record<string, { label: string; status: string; detail: string }>;
      areas: Record<string, unknown>;
    }>('/api/admin/system-settings', { token: adminToken });
    assert.equal(sysSettings.status, 200);
    const expectedIndicators = [
      'database',
      'server',
      'https',
      'storage',
      'email',
      'whatsapp',
      'labApi',
      'lastBackup',
      'version',
      'lastUpdate',
    ];
    const allowedStates = new Set(['Funcionando', 'Não configurado', 'Desativado', 'Erro de configuração']);
    for (const key of expectedIndicators) {
      assert.ok(sysSettings.data.indicators[key], `Indicador ${key} deve existir em /api/admin/system-settings`);
      assert.ok(
        allowedStates.has(sysSettings.data.indicators[key].status),
        `Estado inválido para indicador ${key}: ${sysSettings.data.indicators[key].status}`,
      );
    }
    const sysDump = JSON.stringify(sysSettings.data);
    assert.ok(!sysDump.includes(SESSION_SECRET), 'system-settings não pode expor SESSION_SECRET');
    assert.ok(!sysDump.includes(CLINICAL_ENCRYPTION_KEY), 'system-settings não pode expor CLINICAL_ENCRYPTION_KEY');
    assert.ok(!sysDump.includes(BOOTSTRAP_PASSCODE), 'system-settings não pode expor ADMIN_BOOTSTRAP_PASSCODE');

    const diagRun = await apiJson<{ dbLatencyMs: number; storageWriteOk: boolean; clinicalModuleEnabled: boolean }>(
      '/api/admin/system-diagnostics/run',
      { method: 'POST', token: adminToken },
    );
    assert.equal(diagRun.status, 200);
    assert.equal(diagRun.data.storageWriteOk, true);
    assert.equal(diagRun.data.clinicalModuleEnabled, false);

    const p1 = await apiJson<{ token: string }>('/api/auth/patient/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Maria Paciente',
        email: 'maria@prontanalises.local',
        phone: '69991112222',
        password: 'PacienteStrong!2026',
        privacyAccepted: true,
      }),
    });
    assert.equal(p1.status, 201);

    const p2 = await apiJson<{ token: string }>('/api/auth/patient/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Outro Paciente',
        email: 'outro@prontanalises.local',
        phone: '69993334444',
        password: 'PacienteStrong!2026',
        privacyAccepted: true,
      }),
    });
    assert.equal(p2.status, 201);

    const rtCreate = await apiJson('/api/admin/users', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({
        fullName: 'Responsável Técnico',
        email: 'rt@prontanalises.local',
        password: 'TechRespStrong!2026',
        roleSlug: 'responsavel_tecnico',
      }),
    });
    assert.equal(rtCreate.status, 201);

    // Policy retention = 3 backups max; create 4 backups and ensure oldest is pruned + uploaded PNG included
    const policyRes = await apiJson<{ updated: boolean; retentionCount: number }>('/api/admin/backups/policy', {
      method: 'PUT',
      token: adminToken,
      body: JSON.stringify({ retentionCount: 3, autoBackupEnabled: true }),
    });
    assert.equal(policyRes.status, 200);
    assert.equal(policyRes.data.retentionCount, 3);

    let lastBackupId = '';
    for (let i = 1; i <= 4; i++) {
      const bkp = await apiJson<{ id: string; mediaCount: number }>('/api/admin/backups/create', {
        method: 'POST',
        token: adminToken,
        body: JSON.stringify({ notes: `Teste E2E #${i}` }),
      });
      assert.equal(bkp.status, 201);
      assert.ok(bkp.data.mediaCount >= 1, 'Backup completo deve empacotar mídias enviadas');
      lastBackupId = bkp.data.id;
    }

    const listAfterPrune = await apiJson<{ backups: Array<{ id: string }> }>('/api/admin/backups', { token: adminToken });
    assert.equal(listAfterPrune.status, 200);
    assert.equal(listAfterPrune.data.backups.length, 3, 'Política de retenção deve limitar a 3 cópias');

    const verify = await apiJson<{ valid: boolean }>(`/api/admin/backups/${lastBackupId}/verify`, {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(verify.status, 200);
    assert.equal(verify.data.valid, true);

    console.log('10. Validando persistência após reinicialização e fluxo clínico criptografado (com CLINICAL_MODULE_ENABLED=true)...');
    await stopServer(proc);
    logs = '';
    proc = spawnBuiltServer(makeTestEnv({ CLINICAL_MODULE_ENABLED: 'true' }));
    proc.stdout?.on('data', (d) => (logs += d.toString()));
    proc.stderr?.on('data', (d) => (logs += d.toString()));
    await waitForHealth();

    const afterRestartSite = await apiJson<{ banners: Array<{ title: string }> }>('/api/public/site-data');
    assert.equal(afterRestartSite.data.banners[0].title, 'Diagnósticos rápidos em São Miguel do Guaporé');
    const afterRestartBoot = await apiJson<{ needsBootstrap: boolean }>('/api/auth/bootstrap-status');
    assert.equal(afterRestartBoot.data.needsBootstrap, false);

    // Re-login after restart (sessions persisted in DB, also validate fresh login + MFA)
    const adminLogin2 = await apiJson<{ token: string; mfaSecret: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'superadmin@prontanalises.local', password: 'AdminStrong!2026' }),
    });
    assert.equal(adminLogin2.status, 200);
    await apiJson('/api/auth/mfa/verify', {
      method: 'POST',
      token: adminLogin2.data.token,
      body: JSON.stringify({ code: generateTotpCode(goodBoot.data.mfaSecret) }),
    });

    const rtLogin = await apiJson<{ token: string; mfaSecret: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'rt@prontanalises.local', password: 'TechRespStrong!2026' }),
    });
    assert.equal(rtLogin.status, 200);
    await apiJson('/api/auth/mfa/verify', {
      method: 'POST',
      token: rtLogin.data.token,
      body: JSON.stringify({ code: generateTotpCode(rtLogin.data.mfaSecret) }),
    });

    const p1DashBefore = await apiJson<{ patient: { id: string } }>('/api/patient/dashboard', { token: p1.data.token });
    const orderRes = await apiJson<{ id: string }>('/api/admin/exam-orders', {
      method: 'POST',
      token: rtLogin.data.token,
      body: JSON.stringify({ patient_id: p1DashBefore.data.patient.id, exam_name: 'Hemograma Completo' }),
    });
    assert.equal(orderRes.status, 201);

    const pdfForm = new FormData();
    pdfForm.append('file', new Blob([SAMPLE_PDF_BYTES], { type: 'application/pdf' }), 'laudo.pdf');
    const pdfUpload = await apiJson('/api/admin/results/' + orderRes.data.id + '/upload-pdf', {
      method: 'POST',
      token: rtLogin.data.token,
      body: pdfForm,
    });
    assert.equal(pdfUpload.status, 201);

    const ordersList = await apiJson<{ orders: Array<{ id: string; result_id: string; document_id: string }> }>(
      '/api/admin/results',
      { token: rtLogin.data.token },
    );
    const targetOrder = ordersList.data.orders.find((o) => o.id === orderRes.data.id)!;

    await apiJson(`/api/admin/results/${targetOrder.result_id}/validate`, {
      method: 'POST',
      token: rtLogin.data.token,
      body: JSON.stringify({ action: 'release' }),
    });

    const enableInternal = await apiJson('/api/admin/site-settings', {
      method: 'PUT',
      token: adminLogin2.data.token,
      body: JSON.stringify({ settings: { results_mode: 'internal' } }),
    });
    assert.equal(enableInternal.status, 200);

    const idorAttempt = await apiJson(`/api/patient/results/${targetOrder.document_id}/download-token`, {
      method: 'POST',
      token: p2.data.token,
    });
    assert.equal(idorAttempt.status, 403, 'Outro paciente deve ser bloqueado (anti-IDOR)');

    const dlTokenRes = await apiJson<{ downloadUrl: string }>(`/api/patient/results/${targetOrder.document_id}/download-token`, {
      method: 'POST',
      token: p1.data.token,
    });
    assert.equal(dlTokenRes.status, 200);

    const pdfResp = await fetch(`${BASE_URL}${dlTokenRes.data.downloadUrl}`, {
      headers: { Authorization: `Bearer ${p1.data.token}` },
    });
    assert.equal(pdfResp.status, 200);
    const downloadedBuf = Buffer.from(await pdfResp.arrayBuffer());
    assert.deepEqual(downloadedBuf, SAMPLE_PDF_BYTES);

    const secondUse = await fetch(`${BASE_URL}${dlTokenRes.data.downloadUrl}`, {
      headers: { Authorization: `Bearer ${p1.data.token}` },
    });
    assert.equal(secondUse.status, 403, 'Token de laudo deve ser de uso único');

    await apiJson('/api/admin/site-settings', {
      method: 'PUT',
      token: adminLogin2.data.token,
      body: JSON.stringify({ settings: { results_mode: 'external' } }),
    });

    console.log('\nTodos os testes end-to-end da Prontanálises passaram com sucesso!');
  } catch (err) {
    console.error('\nLogs do servidor durante falha:\n', logs);
    throw err;
  } finally {
    await stopServer(proc);
    fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('Falha na suíte de testes:', err);
  process.exit(1);
});
