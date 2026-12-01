import './src/server/preload.ts';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import compression from 'compression';
import multer from 'multer';
import {
  LEGACY_PUBLIC_UPLOAD_DIR,
  PUBLIC_UPLOAD_DIR,
  closeDb,
  getDb,
  getDbDriver,
  initDb,
  isDbInitialized,
  isMysqlConfigured,
  nowUtcSql,
  parseUtcDateMs,
} from './src/server/db.ts';
import {
  corsMiddleware,
  createRateLimiter,
  isProductionStrict,
  isValidClinicalKey,
  isValidSessionSecret,
  parseEnvBool,
  securityHeadersMiddleware,
  validateProductionSecurityConfig,
} from './src/server/security.ts';
import { authRouter } from './src/server/routes/auth.ts';
import { publicRouter } from './src/server/routes/public.ts';
import { patientRouter } from './src/server/routes/patient.ts';
import { adminRouter, createEncryptedFullBackup } from './src/server/routes/admin.ts';
import { installRouter } from './src/server/routes/install.ts';

const PORT = Number(process.env.PORT || 3000);
const isDev = process.env.PRONTANALISES_DEV === '1' || process.env.NODE_ENV === 'development';
const serveStaticBuild = process.env.SERVE_STATIC_BUILD === '1' || !isDev;
const explicitInstallMode = parseEnvBool(process.env.PRONTANALISES_INSTALL_MODE, false);

function getSafeBaseUrl(req: express.Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL') {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return configured.replace(/\/$/, '');
      }
    } catch {
      // ignore invalid APP_URL and fall back cleanly
    }
  }
  const rawHost = String(req.get('host') || '').trim();
  const safeHost = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost) ? rawHost : `localhost:${PORT}`;
  return `${req.protocol === 'https' ? 'https' : 'http'}://${safeHost}`;
}

async function startServer() {
  const missingProdDbOrKeys =
    isProductionStrict() &&
    (!isMysqlConfigured() ||
      !isValidSessionSecret(process.env.SESSION_SECRET) ||
      !isValidClinicalKey(process.env.CLINICAL_ENCRYPTION_KEY));

  // Strictly block boot in production unless PRONTANALISES_INSTALL_MODE=1 is explicitly enabled for guided /install setup.
  // Never silently fall back to SQLite or temporary keys in production.
  if (!(explicitInstallMode && missingProdDbOrKeys)) {
    validateProductionSecurityConfig();
    const db = await initDb();
    await db.upsertSetting('system_last_deploy_at', nowUtcSql());
  } else {
    console.warn(
      'PRONTANALISES_INSTALL_MODE=1 ativo: servidor iniciado apenas para configuração guiada em /install até que MySQL e chaves criptográficas sejam configurados.',
    );
  }

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  app.use(corsMiddleware);
  app.use(compression());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false, limit: '2mb' }));

  const generalApiLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 180, keyPrefix: 'api' });
  app.use('/api', generalApiLimiter);

  // Prevent browser/proxy caching of authenticated, installer or sensitive clinical API endpoints
  app.use(['/api/auth', '/api/patient', '/api/admin', '/api/install'], (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // Public marketing uploads ONLY (clinical PDFs live in private encrypted STORAGE_DIR/clinical_pdfs)
  app.use('/uploads', express.static(PUBLIC_UPLOAD_DIR, { maxAge: '7d' }));
  app.use('/uploads', express.static(LEGACY_PUBLIC_UPLOAD_DIR, { maxAge: '7d' }));

  // SEO: Dynamic robots.txt (disallows /admin, /install, /portal-do-paciente, /api/)
  app.get('/robots.txt', (req, res) => {
    const baseUrl = getSafeBaseUrl(req);
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /install',
        'Disallow: /portal-do-paciente',
        'Disallow: /api/',
        `Sitemap: ${baseUrl}/sitemap.xml`,
      ].join('\n'),
    );
  });

  // SEO: Dynamic sitemap.xml from persistent DB
  app.get('/sitemap.xml', async (req, res, next) => {
    try {
      if (!isDbInitialized()) {
        return res.status(503).type('text/plain').send('Instalação pendente.');
      }
      const db = getDb();
      const baseUrl = getSafeBaseUrl(req);
      const staticRoutes = [
        '/',
        '/sobre-nos',
        '/exames-laboratoriais',
        '/consultas-medicas',
        '/corpo-clinico',
        '/convenios',
        '/blog',
        '/contato',
        '/agendar',
        '/resultados-de-exames',
        '/privacidade',
        '/cookies',
        '/termos-de-uso',
        '/lgpd',
      ];
      const exams = await db.query<{ slug: string }>('SELECT slug FROM exam_catalog WHERE is_active = 1');
      const posts = await db.query<{ slug: string }>("SELECT slug FROM blog_posts WHERE status = 'published'");

      const urls = [
        ...staticRoutes.map((r) => `<url><loc>${baseUrl}${r}</loc><changefreq>weekly</changefreq></url>`),
        ...exams.map((e) => `<url><loc>${baseUrl}/exames-laboratoriais/${e.slug}</loc><changefreq>monthly</changefreq></url>`),
        ...posts.map((p) => `<url><loc>${baseUrl}/blog/${p.slug}</loc><changefreq>monthly</changefreq></url>`),
      ];

      return res
        .type('application/xml')
        .send(
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`,
        );
    } catch (err) {
      return next(err);
    }
  });

  // Legacy WordPress migration 301 redirects
  const legacyRedirects: Record<string, string> = {
    '/about-us': '/sobre-nos',
    '/about-us/': '/sobre-nos',
    '/our-services': '/exames-laboratoriais',
    '/our-services/': '/exames-laboratoriais',
    '/meet-our-doctors': '/corpo-clinico',
    '/meet-our-doctors/': '/corpo-clinico',
    '/contacts-us': '/contato',
    '/contacts-us/': '/contato',
    '/services/ultrassonografia': '/exames-laboratoriais/ultrassonografia-diagnostica',
    '/services/ultrassonografia/': '/exames-laboratoriais/ultrassonografia-diagnostica',
    '/services/elementor-4499': '/consultas-medicas',
    '/services/elementor-4499/': '/consultas-medicas',
    '/navigating-the-healthcare-system-a-patients-guide-1': '/blog/por-que-fazer-exames-de-rotina-pode-salvar-sua-vida',
    '/mental-physical-health-connection-ignore-copy': '/blog/exames-laboratoriais-entenda-como-funciona-o-processo',
    '/how-to-choose-the-right-doctor-for-your-needs-1': '/blog/preciso-estar-em-jejum-para-fazer-exame-de-sangue',
    '/diagnosis-to-recovery-uderts-medical-treatments-1': '/blog/check-up-completo-quais-exames-voce-realmente-precisa-fazer',
  };
  app.use((req, res, next) => {
    const target = legacyRedirects[req.path];
    if (target) return res.redirect(301, target);
    return next();
  });

  // Protected Installer API (always mounted; returns HTTP 410 once setup completed)
  app.use('/api/install', installRouter);

  // Guard DB-backed API routes when booting in explicit pre-DB install mode
  const requireDbReady: express.RequestHandler = (_req, res, next) => {
    if (!isDbInitialized()) {
      return res.status(503).json({
        error: 'Instalação pendente. Conclua a configuração inicial em /install.',
        installRequired: true,
      });
    }
    return next();
  };

  app.use('/api/auth', requireDbReady, authRouter);
  app.use('/api/public', requireDbReady, publicRouter);
  app.use('/api/patient', requireDbReady, patientRouter);
  app.use('/api/admin', requireDbReady, adminRouter);

  // Healthcheck endpoint (checks DB connectivity without exposing secrets or sensitive info)
  app.get('/api/health', async (_req, res) => {
    if (!isDbInitialized()) {
      return res.status(503).json({
        status: 'install_pending',
        database: 'unconfigured',
      });
    }
    try {
      await getDb().queryOne('SELECT 1 as ok');
      return res.json({
        status: 'ok',
        database: 'connected',
        driver: getDbDriver(),
        timezone: 'America/Porto_Velho',
      });
    } catch {
      return res.status(503).json({
        status: 'degraded',
        database: 'unavailable',
      });
    }
  });

  // Never serve HTML for unknown /api/* paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint não encontrado.' });
  });

  // Vite dev middleware ONLY when explicitly running in dev mode; production always serves compiled dist/
  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.join(distDir, 'index.html');

  if (!serveStaticBuild && isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (!fs.existsSync(distIndex)) {
      throw new Error('Build do frontend não encontrado em dist/index.html. Execute npm run build antes de npm start.');
    }
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '7d',
        setHeaders(res, filePath) {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(distIndex);
    });
  }

  // Global safe error handler (handles Multer errors explicitly and never leaks stack traces)
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (res.headersSent) return;
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Arquivo excede o limite de tamanho permitido pelo servidor.' });
        return;
      }
      res.status(400).json({ error: 'Falha ao processar o envio do arquivo.' });
      return;
    }
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'Erro interno no servidor. Tente novamente em instantes.' });
  });

  // Optional automatic scheduled daily backup (active only if backup_auto_enabled = '1' and DB is initialized)
  const backupInterval = setInterval(async () => {
    try {
      if (!isDbInitialized()) return;
      const db = getDb();
      const autoRow = await db.queryOne<{ value: string }>(
        "SELECT `value` FROM site_settings WHERE `key` = 'backup_auto_enabled'",
      );
      if (autoRow?.value !== '1') return;
      const latest = await db.queryOne<{ created_at: string }>(
        'SELECT created_at FROM backups ORDER BY created_at DESC LIMIT 1',
      );
      const lastMs = parseUtcDateMs(latest?.created_at);
      if (!Number.isNaN(lastMs) && Date.now() - lastMs < 20 * 60 * 60 * 1000) return;
      await createEncryptedFullBackup(null, 'Backup automático diário agendado (AES-256-GCM)');
    } catch (err) {
      console.error('Scheduled backup check error:', err);
    }
  }, 60 * 60 * 1000);
  backupInterval.unref();

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Prontanálises server listening on http://0.0.0.0:${PORT} (driver=${isDbInitialized() ? getDbDriver() : 'install-pending'}, mode=${serveStaticBuild ? 'production-static' : 'dev'})`,
    );
  });

  // Graceful shutdown for Hostinger Node.js process manager
  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}. Closing Prontanálises server gracefully...`);
    clearInterval(backupInterval);
    server.close(async () => {
      try {
        await closeDb();
      } catch (err) {
        console.error('Error closing database:', err);
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
