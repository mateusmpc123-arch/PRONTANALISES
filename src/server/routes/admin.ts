import crypto from 'node:crypto';
import fs from 'node:fs';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  BACKUP_STORAGE_DIR,
  CLINICAL_STORAGE_DIR,
  PUBLIC_UPLOAD_DIR,
  daysAgoDateStr,
  getDb,
  nowUtcSql,
  toUtcSql,
} from '../db.ts';
import {
  AuthedRequest,
  recordAuditLog,
  requireAnyPermission,
  requireAuth,
  requirePermission,
  requireStaffMfa,
} from '../auth.ts';
import {
  decryptBuffer,
  encryptBuffer,
  evaluateIntegrationStatus,
  generateRandomToken,
  hashPassword,
  hashToken,
  isClinicalModuleEnabled,
  isSafeExternalEndpointUrl,
  isSafeHttpUrl,
  resolveSafePath,
  sanitizeEditorialHtml,
  validatePasswordStrength,
  verifyFileMagicBytes,
} from '../security.ts';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireStaffMfa);

const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const uploadPdf = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

adminRouter.get('/dashboard', async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const perms = req.auth!.permissions;
    const days = Math.min(Math.max(Number(req.query.days || 14), 7), 90);
    const todayStr = new Date().toISOString().slice(0, 10);

    const kpis: Record<string, number | null> = {
      todayAppointments: null,
      pendingAppointments: null,
      scheduledConsultations: null,
      registeredExams: null,
      pendingValidationResults: null,
      releasedResults: null,
      publishedPosts: null,
      receivedMessages: null,
      activeUsers: null,
    };

    if (perms.includes('appointments:manage')) {
      kpis.todayAppointments = Number(
        (
          await db.queryOne<{ c: number }>(
            "SELECT COUNT(*) as c FROM appointments WHERE preferred_date = ? AND status != 'Cancelado'",
            [todayStr],
          )
        )?.c || 0,
      );
      kpis.pendingAppointments = Number(
        (await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM appointments WHERE status = 'Aguardando confirmação'"))
          ?.c || 0,
      );
      kpis.scheduledConsultations = Number(
        (
          await db.queryOne<{ c: number }>(
            "SELECT COUNT(*) as c FROM appointments WHERE attendance_type IN ('Consulta Médica', 'Ultrassonografia') AND status IN ('Aguardando confirmação', 'Confirmado', 'Reagendado')",
          )
        )?.c || 0,
      );
    }

    if (perms.includes('exams:catalog')) {
      kpis.registeredExams = Number(
        (await db.queryOne<{ c: number }>('SELECT COUNT(*) as c FROM exam_catalog WHERE is_active = 1'))?.c || 0,
      );
    }

    if (perms.includes('results:upload') || perms.includes('results:validate')) {
      kpis.pendingValidationResults = Number(
        (await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM exam_results WHERE status = 'Aguardando validação'"))
          ?.c || 0,
      );
      kpis.releasedResults = Number(
        (await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM exam_results WHERE status IN ('Disponível', 'Retificado')"))
          ?.c || 0,
      );
    }

    if (perms.includes('blog:manage')) {
      kpis.publishedPosts = Number(
        (await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM blog_posts WHERE status = 'published'"))?.c || 0,
      );
    }

    if (perms.includes('messages:manage')) {
      kpis.receivedMessages = Number((await db.queryOne<{ c: number }>('SELECT COUNT(*) as c FROM contact_messages'))?.c || 0);
    }

    if (perms.includes('users:manage')) {
      kpis.activeUsers = Number((await db.queryOne<{ c: number }>('SELECT COUNT(*) as c FROM users WHERE is_active = 1'))?.c || 0);
    }

    let appointmentSeries: Array<{ date: string; total: number }> = [];
    if (perms.includes('appointments:manage')) {
      const cutoffDate = daysAgoDateStr(days);
      const rows = await db.query<{ date: string; total: number }>(
        `SELECT preferred_date as date, COUNT(*) as total
         FROM appointments
         WHERE preferred_date >= ?
         GROUP BY preferred_date
         ORDER BY preferred_date ASC`,
        [cutoffDate],
      );
      appointmentSeries = rows.map((r) => ({ date: String(r.date), total: Number(r.total) }));
    }

    return res.json({ kpis, appointmentSeries });
  } catch (err) {
    return next(err);
  }
});

// Site Settings & CMS
adminRouter.get('/site-settings', requireAnyPermission(['cms:manage', 'integrations:manage']), async (_req, res, next) => {
  try {
    const db = getDb();
    const rows = await db.query<{ key: string; value: string }>('SELECT `key`, `value` FROM site_settings');
    const settings: Record<string, string> = {};
    for (const r of rows) {
      if (r.key === 'admin_bootstrap_completed' || r.key === 'admin_bootstrap_used_at') continue;
      settings[r.key] = r.value;
    }
    return res.json({ settings, clinicalModuleEnabled: isClinicalModuleEnabled() });
  } catch (err) {
    return next(err);
  }
});

const SITE_URL_KEYS = new Set([
  'logo_url',
  'favicon_url',
  'whatsapp_url',
  'results_portal_url',
  'instagram_url',
  'facebook_url',
]);

adminRouter.put('/site-settings', requirePermission('cms:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const entries = req.body?.settings;
    if (!entries || typeof entries !== 'object') {
      return res.status(400).json({ error: 'Formato inválido de configurações.' });
    }
    const db = getDb();

    for (const [k, v] of Object.entries(entries)) {
      if (typeof k !== 'string' || k.length > 80 || typeof v !== 'string' || v.length > 5000) continue;
      if (k === 'admin_bootstrap_completed' || k === 'admin_bootstrap_used_at') continue;
      if (SITE_URL_KEYS.has(k) && v.trim() !== '' && !isSafeHttpUrl(v.trim())) {
        return res.status(400).json({ error: `URL inválida no campo ${k}. Use apenas caminhos relativos ou links HTTP/HTTPS.` });
      }
      if (k === 'results_mode') {
        if (!req.auth!.permissions.includes('integrations:manage') && !req.auth!.roles.includes('superadmin')) {
          return res.status(403).json({ error: 'Permissão insuficiente para alterar o modo do portal de resultados.' });
        }
        if (v === 'internal' && !isClinicalModuleEnabled()) {
          return res.status(403).json({
            error: 'Ativação do modo interno bloqueada: defina CLINICAL_MODULE_ENABLED=true no servidor somente após validação técnica, clínica e jurídica.',
          });
        }
        if (v !== 'external' && v !== 'internal') {
          return res.status(400).json({ error: 'Modo de resultados inválido.' });
        }
      }
    }

    for (const [k, v] of Object.entries(entries)) {
      if (typeof k === 'string' && k.length <= 80 && typeof v === 'string' && v.length <= 5000) {
        if (k === 'admin_bootstrap_completed' || k === 'admin_bootstrap_used_at') continue;
        await db.upsertSetting(k, v);
      }
    }
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'SITE_SETTINGS_UPDATED',
      resource: 'site_settings',
      outcome: 'SUCCESS',
      req,
    });
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

// Menus
adminRouter.get('/menus', requirePermission('cms:manage'), async (_req, res, next) => {
  try {
    return res.json({ menus: await getDb().query('SELECT * FROM menus ORDER BY sort_order ASC') });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/menus', requirePermission('cms:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const { label, href, location = 'header', isExternal = false, isVisible = true, sortOrder = 10 } = req.body || {};
    if (!label || !href || !isSafeHttpUrl(String(href))) {
      return res.status(400).json({ error: 'Rótulo e link válidos são obrigatórios.' });
    }
    const id = crypto.randomUUID();
    await getDb().execute(
      'INSERT INTO menus (id, location, label, href, is_external, is_visible, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, String(location), String(label).slice(0, 60), String(href).slice(0, 200), isExternal ? 1 : 0, isVisible ? 1 : 0, Number(sortOrder)],
    );
    return res.status(201).json({ id });
  } catch (err) {
    return next(err);
  }
});

adminRouter.put('/menus/:id', requirePermission('cms:manage'), async (req, res, next) => {
  try {
    const { label, href, isExternal, isVisible, sortOrder } = req.body || {};
    if (href && !isSafeHttpUrl(String(href))) return res.status(400).json({ error: 'URL inválida.' });
    await getDb().execute(
      'UPDATE menus SET label = ?, href = ?, is_external = ?, is_visible = ?, sort_order = ? WHERE id = ?',
      [String(label).slice(0, 60), String(href).slice(0, 200), isExternal ? 1 : 0, isVisible ? 1 : 0, Number(sortOrder || 0), req.params.id],
    );
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete('/menus/:id', requirePermission('cms:manage'), async (req, res, next) => {
  try {
    await getDb().execute('DELETE FROM menus WHERE id = ?', [req.params.id]);
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

// Banners
adminRouter.get('/banners', requirePermission('cms:manage'), async (_req, res, next) => {
  try {
    return res.json({ banners: await getDb().query('SELECT * FROM banners ORDER BY sort_order ASC') });
  } catch (err) {
    return next(err);
  }
});

adminRouter.put('/banners/:id', requirePermission('cms:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const b = req.body || {};
    const primaryHref = String(b.cta_primary_href || '/agendar');
    const secondaryHref = String(b.cta_secondary_href || '/resultados-de-exames');
    if (
      (b.image_url && !isSafeHttpUrl(String(b.image_url))) ||
      !isSafeHttpUrl(primaryHref) ||
      !isSafeHttpUrl(secondaryHref)
    ) {
      return res.status(400).json({ error: 'URL de imagem ou CTA inválida no banner.' });
    }
    await getDb().execute(
      `UPDATE banners
       SET title = ?, subtitle = ?, description = ?, image_url = ?,
           cta_primary_label = ?, cta_primary_href = ?,
           cta_secondary_label = ?, cta_secondary_href = ?,
           is_active = ?, updated_at = ?
       WHERE id = ?`,
      [
        String(b.title || ''),
        String(b.subtitle || ''),
        String(b.description || ''),
        b.image_url || null,
        String(b.cta_primary_label || 'Agendar exame'),
        primaryHref,
        String(b.cta_secondary_label || 'Ver resultados'),
        secondaryHref,
        b.is_active ? 1 : 0,
        nowUtcSql(),
        req.params.id,
      ],
    );
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'BANNER_UPDATED',
      resource: `banners/${req.params.id}`,
      outcome: 'SUCCESS',
      req,
    });
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

// Pages & Sections + Versioning
adminRouter.get('/pages', requirePermission('cms:manage'), async (_req, res, next) => {
  try {
    const db = getDb();
    const pages = await db.query('SELECT * FROM pages ORDER BY title ASC');
    const sections = await db.query('SELECT * FROM page_sections ORDER BY sort_order ASC');
    const versions = await db.query('SELECT id, page_id, created_at FROM page_versions ORDER BY created_at DESC LIMIT 30');
    return res.json({ pages, sections, versions });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/pages', requirePermission('cms:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const { title, slug, metaTitle, metaDescription } = req.body || {};
    if (!title || !slug) return res.status(400).json({ error: 'Título e slug são obrigatórios.' });
    const id = crypto.randomUUID();
    await getDb().execute(
      'INSERT INTO pages (id, slug, title, status, meta_title, meta_description, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, String(slug).toLowerCase().replace(/[^a-z0-9-]/g, '-'), String(title), 'published', metaTitle || title, metaDescription || '', nowUtcSql()],
    );
    return res.status(201).json({ id });
  } catch (err) {
    return next(err);
  }
});

adminRouter.put('/page-sections/:id', requirePermission('cms:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const s = req.body || {};
    const db = getDb();
    const cur = await db.queryOne<{ page_id: string }>('SELECT page_id FROM page_sections WHERE id = ?', [req.params.id]);
    if (!cur) return res.status(404).json({ error: 'Seção não encontrada.' });

    const allCurrent = await db.query('SELECT * FROM page_sections WHERE page_id = ? ORDER BY sort_order ASC', [cur.page_id]);
    const nowSql = nowUtcSql();

    await db.execute('INSERT INTO page_versions (id, page_id, snapshot_json, saved_by, created_at) VALUES (?, ?, ?, ?, ?)', [
      crypto.randomUUID(),
      cur.page_id,
      JSON.stringify(allCurrent),
      req.auth!.userId,
      nowSql,
    ]);

    await db.execute(
      `UPDATE page_sections
       SET title = ?, subtitle = ?, body = ?, cta_primary_label = ?, cta_primary_href = ?,
           cta_secondary_label = ?, cta_secondary_href = ?, image_url = ?, extra_json = ?,
           is_visible = ?, sort_order = ?, updated_at = ?
       WHERE id = ?`,
      [
        String(s.title || ''),
        s.subtitle || null,
        s.body || null,
        s.cta_primary_label || null,
        s.cta_primary_href || null,
        s.cta_secondary_label || null,
        s.cta_secondary_href || null,
        s.image_url || null,
        s.extra_json || null,
        s.is_visible ? 1 : 0,
        Number(s.sort_order ?? 0),
        nowSql,
        req.params.id,
      ],
    );
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'PAGE_SECTION_UPDATED',
      resource: `page_sections/${req.params.id}`,
      outcome: 'SUCCESS',
      req,
    });
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/page-sections/reorder', requirePermission('cms:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const order = req.body?.orderedIds;
    if (!Array.isArray(order)) return res.status(400).json({ error: 'Lista de ordem inválida.' });
    const db = getDb();
    await db.transaction(async (tx) => {
      for (let idx = 0; idx < order.length; idx++) {
        await tx.execute('UPDATE page_sections SET sort_order = ? WHERE id = ?', [idx + 1, String(order[idx])]);
      }
    });
    return res.json({ reordered: true });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/pages/:pageId/restore/:versionId', requirePermission('cms:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const ver = await db.queryOne<{ snapshot_json: string }>(
      'SELECT snapshot_json FROM page_versions WHERE id = ? AND page_id = ?',
      [req.params.versionId, req.params.pageId],
    );
    if (!ver) return res.status(404).json({ error: 'Versão não encontrada.' });
    const sections = JSON.parse(ver.snapshot_json) as Array<{
      id: string;
      title: string;
      subtitle: string | null;
      body: string | null;
      is_visible: number;
      sort_order: number;
    }>;
    const nowSql = nowUtcSql();
    await db.transaction(async (tx) => {
      for (const sec of sections) {
        await tx.execute(
          'UPDATE page_sections SET title = ?, subtitle = ?, body = ?, is_visible = ?, sort_order = ?, updated_at = ? WHERE id = ?',
          [sec.title, sec.subtitle, sec.body, sec.is_visible, sec.sort_order, nowSql, sec.id],
        );
      }
    });
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'PAGE_VERSION_RESTORED',
      resource: `pages/${req.params.pageId}`,
      outcome: 'SUCCESS',
      req,
    });
    return res.json({ restored: true });
  } catch (err) {
    return next(err);
  }
});

// Services CRUD
adminRouter.get('/services', requirePermission('cms:manage'), async (_req, res, next) => {
  try {
    return res.json({ services: await getDb().query('SELECT * FROM services ORDER BY sort_order ASC') });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/services', requirePermission('cms:manage'), async (req, res, next) => {
  try {
    const s = req.body || {};
    const ctaHref = String(s.cta_href || '/agendar');
    if ((s.image_url && !isSafeHttpUrl(String(s.image_url))) || !isSafeHttpUrl(ctaHref)) {
      return res.status(400).json({ error: 'URL de imagem ou botão inválida.' });
    }
    const id = crypto.randomUUID();
    const slug = String(s.slug || s.title || id).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await getDb().execute(
      'INSERT INTO services (id, slug, title, short_description, full_description, category, image_url, icon_name, cta_label, cta_href, is_active, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        id,
        slug,
        String(s.title),
        String(s.short_description || ''),
        String(s.full_description || ''),
        String(s.category || 'Serviços'),
        s.image_url || null,
        String(s.icon_name || 'Stethoscope'),
        String(s.cta_label || 'Saiba mais'),
        ctaHref,
        s.is_active === false ? 0 : 1,
        Number(s.sort_order || 10),
      ],
    );
    return res.status(201).json({ id });
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete('/services/:id', requirePermission('cms:manage'), async (req, res, next) => {
  try {
    await getDb().execute('DELETE FROM services WHERE id = ?', [req.params.id]);
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

// Exams & Categories CRUD
adminRouter.get('/exams', requirePermission('exams:catalog'), async (_req, res, next) => {
  try {
    const db = getDb();
    const categories = await db.query('SELECT * FROM exam_categories ORDER BY sort_order ASC');
    const exams = await db.query(
      'SELECT e.*, c.name as category_name FROM exam_catalog e JOIN exam_categories c ON c.id = e.category_id ORDER BY e.name ASC',
    );
    return res.json({ categories, exams });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/exam-categories', requirePermission('exams:catalog'), async (req, res, next) => {
  try {
    const { name, description } = req.body || {};
    if (!name) return res.status(400).json({ error: 'Nome da categoria é obrigatório.' });
    const id = crypto.randomUUID();
    const slug = String(name)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-');
    await getDb().execute(
      'INSERT INTO exam_categories (id, slug, name, description, is_active, sort_order) VALUES (?, ?, ?, ?, 1, 99)',
      [id, slug, String(name), String(description || '')],
    );
    return res.status(201).json({ id });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/exams', requirePermission('exams:catalog'), async (req: AuthedRequest, res, next) => {
  try {
    const e = req.body || {};
    if (!e.name || !e.category_id) return res.status(400).json({ error: 'Nome e categoria são obrigatórios.' });
    const id = crypto.randomUUID();
    const slug = String(e.slug || e.name)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-');
    const nowSql = nowUtcSql();
    await getDb().execute(
      `INSERT INTO exam_catalog (id, slug, category_id, name, short_description, purpose, preparation_instructions, fasting_required, sample_type, estimated_turnaround, availability_info, additional_notes, clinically_reviewed, reviewed_by, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        slug,
        String(e.category_id),
        String(e.name),
        String(e.short_description || ''),
        String(e.purpose || ''),
        String(e.preparation_instructions || ''),
        String(e.fasting_required || 'Conforme orientação médica'),
        String(e.sample_type || ''),
        String(e.estimated_turnaround || 'Conforme protocolo'),
        String(e.availability_info || 'Segunda a Sábado, a partir das 06h30'),
        String(e.additional_notes || 'Não suspenda medicamentos sem orientação médica.'),
        e.clinically_reviewed ? 1 : 0,
        req.auth!.fullName,
        e.is_active === false ? 0 : 1,
        nowSql,
        nowSql,
      ],
    );
    return res.status(201).json({ id });
  } catch (err) {
    return next(err);
  }
});

adminRouter.put('/exams/:id', requirePermission('exams:catalog'), async (req, res, next) => {
  try {
    const e = req.body || {};
    await getDb().execute(
      `UPDATE exam_catalog
       SET category_id = ?, name = ?, short_description = ?, purpose = ?, preparation_instructions = ?,
           fasting_required = ?, sample_type = ?, estimated_turnaround = ?, availability_info = ?,
           additional_notes = ?, is_active = ?, updated_at = ?
       WHERE id = ?`,
      [
        String(e.category_id),
        String(e.name),
        String(e.short_description || ''),
        String(e.purpose || ''),
        String(e.preparation_instructions || ''),
        String(e.fasting_required || ''),
        String(e.sample_type || ''),
        String(e.estimated_turnaround || ''),
        String(e.availability_info || ''),
        String(e.additional_notes || ''),
        e.is_active ? 1 : 0,
        nowUtcSql(),
        req.params.id,
      ],
    );
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete('/exams/:id', requirePermission('exams:catalog'), async (req, res, next) => {
  try {
    await getDb().execute('DELETE FROM exam_catalog WHERE id = ?', [req.params.id]);
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

// Specialties & Doctors
adminRouter.get('/doctors', requirePermission('doctors:manage'), async (_req, res, next) => {
  try {
    const db = getDb();
    return res.json({
      doctors: await db.query('SELECT * FROM doctors ORDER BY full_name ASC'),
      specialties: await db.query('SELECT * FROM specialties ORDER BY sort_order ASC'),
    });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/specialties', requirePermission('doctors:manage'), async (req, res, next) => {
  try {
    const { name, description } = req.body || {};
    if (!name) return res.status(400).json({ error: 'Nome da especialidade é obrigatório.' });
    const id = crypto.randomUUID();
    const slug = String(name)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-');
    await getDb().execute(
      'INSERT INTO specialties (id, slug, name, description, is_active, sort_order) VALUES (?, ?, ?, ?, 1, 10)',
      [id, slug, String(name), String(description || '')],
    );
    return res.status(201).json({ id });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/doctors', requirePermission('doctors:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const d = req.body || {};
    if (!d.full_name || !d.council_register || !d.specialty_label) {
      return res.status(400).json({ error: 'Nome completo, registro profissional (CRM) e especialidade são obrigatórios.' });
    }
    if (d.photo_url && !isSafeHttpUrl(String(d.photo_url))) {
      return res.status(400).json({ error: 'URL da foto do profissional inválida.' });
    }
    const id = crypto.randomUUID();
    const slug = String(d.full_name)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-');
    const nowSql = nowUtcSql();
    await getDb().execute(
      `INSERT INTO doctors (id, slug, full_name, photo_url, specialty_id, specialty_label, council_register, rqe, education, experience, biography, available_hours, services_performed, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        slug,
        String(d.full_name),
        d.photo_url || null,
        d.specialty_id || null,
        String(d.specialty_label),
        String(d.council_register),
        String(d.rqe || ''),
        String(d.education || ''),
        String(d.experience || ''),
        String(d.biography || ''),
        String(d.available_hours || ''),
        String(d.services_performed || ''),
        d.is_active === false ? 0 : 1,
        nowSql,
        nowSql,
      ],
    );
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'DOCTOR_CREATED',
      resource: `doctors/${id}`,
      outcome: 'SUCCESS',
      req,
    });
    return res.status(201).json({ id });
  } catch (err) {
    return next(err);
  }
});

adminRouter.put('/doctors/:id', requirePermission('doctors:manage'), async (req, res, next) => {
  try {
    const d = req.body || {};
    if (d.photo_url && !isSafeHttpUrl(String(d.photo_url))) {
      return res.status(400).json({ error: 'URL da foto do profissional inválida.' });
    }
    await getDb().execute(
      `UPDATE doctors
       SET full_name = ?, photo_url = ?, specialty_label = ?, council_register = ?, rqe = ?,
           education = ?, experience = ?, biography = ?, available_hours = ?, services_performed = ?,
           is_active = ?, updated_at = ?
       WHERE id = ?`,
      [
        String(d.full_name),
        d.photo_url || null,
        String(d.specialty_label),
        String(d.council_register),
        String(d.rqe || ''),
        String(d.education || ''),
        String(d.experience || ''),
        String(d.biography || ''),
        String(d.available_hours || ''),
        String(d.services_performed || ''),
        d.is_active ? 1 : 0,
        nowUtcSql(),
        req.params.id,
      ],
    );
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete('/doctors/:id', requirePermission('doctors:manage'), async (req, res, next) => {
  try {
    await getDb().execute('DELETE FROM doctors WHERE id = ?', [req.params.id]);
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

// Insurance Providers (Convênios)
adminRouter.get('/insurance', requirePermission('doctors:manage'), async (_req, res, next) => {
  try {
    return res.json({ providers: await getDb().query('SELECT * FROM insurance_providers ORDER BY sort_order ASC') });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/insurance', requirePermission('doctors:manage'), async (req, res, next) => {
  try {
    const p = req.body || {};
    if (!p.name || !p.logo_url) return res.status(400).json({ error: 'Nome e logotipo são obrigatórios.' });
    if (!isSafeHttpUrl(String(p.logo_url))) {
      return res.status(400).json({ error: 'URL do logotipo do convênio inválida.' });
    }
    const id = crypto.randomUUID();
    const slug = String(p.name)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-');
    await getDb().execute(
      'INSERT INTO insurance_providers (id, name, slug, logo_url, description, is_confirmed, is_active, sort_order) VALUES (?, ?, ?, ?, ?, ?, 1, 10)',
      [id, String(p.name), slug, String(p.logo_url), String(p.description || ''), p.is_confirmed === false ? 0 : 1],
    );
    return res.status(201).json({ id });
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete('/insurance/:id', requirePermission('doctors:manage'), async (req, res, next) => {
  try {
    await getDb().execute('DELETE FROM insurance_providers WHERE id = ?', [req.params.id]);
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

// Appointments Calendar & Availability
adminRouter.get('/appointments', requirePermission('appointments:manage'), async (req, res, next) => {
  try {
    const db = getDb();
    const status = String(req.query.status || '').trim();
    const q = String(req.query.q || '').trim().toLowerCase();
    let rows = await db.query<Record<string, unknown>>(
      `SELECT a.*, d.full_name as doctor_name
       FROM appointments a
       LEFT JOIN doctors d ON d.id = a.doctor_id
       ORDER BY a.preferred_date DESC, a.preferred_time ASC`,
    );

    if (status && status !== 'todos') rows = rows.filter((r) => r.status === status);
    if (q) {
      rows = rows.filter(
        (r) =>
          String(r.patient_name).toLowerCase().includes(q) ||
          String(r.protocol_code).toLowerCase().includes(q) ||
          String(r.exam_or_specialty).toLowerCase().includes(q),
      );
    }
    const holidays = await db.query('SELECT * FROM holidays ORDER BY holiday_date ASC');
    const blockedSlots = await db.query('SELECT * FROM blocked_slots ORDER BY block_date DESC');
    const availability = await db.query('SELECT * FROM availability ORDER BY day_of_week ASC');
    return res.json({ appointments: rows, holidays, blockedSlots, availability });
  } catch (err) {
    return next(err);
  }
});

adminRouter.patch('/appointments/:id', requirePermission('appointments:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const { status, preferred_date, preferred_time, reason } = req.body || {};
    const validStatuses = ['Aguardando confirmação', 'Confirmado', 'Reagendado', 'Cancelado', 'Atendimento realizado', 'Não compareceu'];
    const db = getDb();
    const current = await db.queryOne<Record<string, unknown>>('SELECT * FROM appointments WHERE id = ?', [req.params.id]);
    if (!current) return res.status(404).json({ error: 'Agendamento não encontrado.' });

    const nextStatus = status && validStatuses.includes(status) ? status : String(current.status);
    const nextDate = preferred_date || String(current.preferred_date);
    const nextTime = preferred_time || String(current.preferred_time);
    const nowSql = nowUtcSql();

    await db.transaction(async (tx) => {
      await tx.execute('UPDATE appointments SET status = ?, preferred_date = ?, preferred_time = ?, updated_at = ? WHERE id = ?', [
        nextStatus,
        nextDate,
        nextTime,
        nowSql,
        req.params.id,
      ]);
      await tx.execute(
        `INSERT INTO appointment_status_history (id, appointment_id, old_status, new_status, changed_by, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), req.params.id, String(current.status), nextStatus, req.auth!.userId, String(reason || 'Atualização administrativa'), nowSql],
      );
    });

    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'APPOINTMENT_UPDATED',
      resource: `appointments/${current.protocol_code}`,
      outcome: 'SUCCESS',
      req,
      metadata: { nextStatus },
    });
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/holidays', requirePermission('appointments:manage'), async (req, res, next) => {
  try {
    const { holiday_date, name } = req.body || {};
    if (!holiday_date || !name) return res.status(400).json({ error: 'Data e nome do feriado são obrigatórios.' });
    const id = crypto.randomUUID();
    await getDb().execute('INSERT INTO holidays (id, holiday_date, name, is_closed) VALUES (?, ?, ?, 1)', [
      id,
      String(holiday_date),
      String(name),
    ]);
    return res.status(201).json({ id });
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete('/holidays/:id', requirePermission('appointments:manage'), async (req, res, next) => {
  try {
    await getDb().execute('DELETE FROM holidays WHERE id = ?', [req.params.id]);
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/blocked-slots', requirePermission('appointments:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const { block_date, start_time, end_time, reason } = req.body || {};
    if (!block_date || !reason) return res.status(400).json({ error: 'Data e motivo do bloqueio são obrigatórios.' });
    const id = crypto.randomUUID();
    await getDb().execute(
      'INSERT INTO blocked_slots (id, block_date, start_time, end_time, reason, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, String(block_date), start_time || null, end_time || null, String(reason), req.auth!.userId, nowUtcSql()],
    );
    return res.status(201).json({ id });
  } catch (err) {
    return next(err);
  }
});

// Blog CMS
function normalizeSlug(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160);
}

async function syncBlogPostTags(
  tx: Pick<ReturnType<typeof getDb>, 'queryOne' | 'execute'>,
  postId: string,
  tagsInput: unknown,
): Promise<void> {
  await tx.execute('DELETE FROM blog_post_tags WHERE post_id = ?', [postId]);
  const rawNames = Array.isArray(tagsInput)
    ? tagsInput.map((t) => String(t).trim())
    : String(tagsInput || '')
        .split(',')
        .map((t) => t.trim());
  const seenSlugs = new Set<string>();
  for (const name of rawNames) {
    if (!name || name.length > 80) continue;
    const slug = normalizeSlug(name);
    if (!slug || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);
    let tagRow = await tx.queryOne<{ id: string }>('SELECT id FROM blog_tags WHERE slug = ?', [slug]);
    if (!tagRow) {
      const tagId = `tag-${slug}`.slice(0, 64);
      await tx.execute('INSERT INTO blog_tags (id, slug, name) VALUES (?, ?, ?)', [tagId, slug, name]);
      tagRow = { id: tagId };
    }
    await tx.execute('INSERT INTO blog_post_tags (post_id, tag_id) VALUES (?, ?)', [postId, tagRow.id]);
  }
}

adminRouter.get('/blog', requirePermission('blog:manage'), async (_req, res, next) => {
  try {
    const db = getDb();
    const rawPosts = await db.query<Record<string, unknown>>(
      `SELECT p.*, c.name as category_name
       FROM blog_posts p
       LEFT JOIN blog_categories c ON c.id = p.category_id
       ORDER BY p.updated_at DESC`,
    );
    const tagRows = await db.query<{ post_id: string; name: string }>(
      `SELECT bpt.post_id, bt.name
       FROM blog_post_tags bpt
       JOIN blog_tags bt ON bt.id = bpt.tag_id
       ORDER BY bt.name ASC`,
    );
    const tagMap = new Map<string, string[]>();
    for (const r of tagRows) {
      const list = tagMap.get(r.post_id) || [];
      list.push(r.name);
      tagMap.set(r.post_id, list);
    }
    const posts = rawPosts.map((p) => ({
      ...p,
      tags: (tagMap.get(String(p.id)) || []).join(', '),
    }));
    const categories = await db.query('SELECT * FROM blog_categories ORDER BY name ASC');
    return res.json({ posts, categories });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/blog', requirePermission('blog:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const p = req.body || {};
    if (!p.title || !p.content_html) return res.status(400).json({ error: 'Título e conteúdo são obrigatórios.' });
    if (p.cover_image_url && !isSafeHttpUrl(String(p.cover_image_url))) {
      return res.status(400).json({ error: 'URL da imagem de capa inválida.' });
    }
    const id = crypto.randomUUID();
    const slug = normalizeSlug(String(p.slug || p.title)) || id;
    const status = ['draft', 'published', 'scheduled', 'archived'].includes(p.status) ? p.status : 'draft';
    const nowSql = nowUtcSql();
    const pubAt = status === 'published' ? p.published_at || nowSql : null;
    const cleanHtml = sanitizeEditorialHtml(String(p.content_html));

    await getDb().transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO blog_posts (id, slug, title, excerpt, content_html, cover_image_url, category_id, author_name, technical_reviewer, status, comments_enabled, meta_title, meta_description, published_at, scheduled_for, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          slug,
          String(p.title),
          String(p.excerpt || ''),
          cleanHtml,
          p.cover_image_url || null,
          p.category_id || null,
          String(p.author_name || req.auth!.fullName),
          String(p.technical_reviewer || 'Revisão Técnica Prontanálises'),
          status,
          String(p.meta_title || p.title),
          String(p.meta_description || p.excerpt || ''),
          pubAt,
          p.scheduled_for || null,
          nowSql,
          nowSql,
        ],
      );
      await syncBlogPostTags(tx, id, p.tags);
    });
    return res.status(201).json({ id, slug });
  } catch (err) {
    return next(err);
  }
});

adminRouter.put('/blog/:id', requirePermission('blog:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const p = req.body || {};
    if (p.cover_image_url && !isSafeHttpUrl(String(p.cover_image_url))) {
      return res.status(400).json({ error: 'URL da imagem de capa inválida.' });
    }
    const db = getDb();
    const existing = await db.queryOne<{ title: string; slug: string; content_html: string }>(
      'SELECT title, slug, content_html FROM blog_posts WHERE id = ?',
      [req.params.id],
    );
    if (!existing) return res.status(404).json({ error: 'Artigo não encontrado.' });

    const nowSql = nowUtcSql();
    const status = ['draft', 'published', 'scheduled', 'archived'].includes(p.status) ? p.status : 'draft';
    const pubAt = status === 'published' ? p.published_at || nowSql : p.published_at || null;
    const cleanHtml = sanitizeEditorialHtml(String(p.content_html || ''));
    const nextSlug = normalizeSlug(String(p.slug || p.title || existing.slug)) || existing.slug;

    await db.transaction(async (tx) => {
      await tx.execute(
        'INSERT INTO blog_post_versions (id, post_id, title, content_html, saved_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [crypto.randomUUID(), req.params.id, existing.title, existing.content_html, req.auth!.userId, nowSql],
      );

      await tx.execute(
        `UPDATE blog_posts
         SET title = ?, slug = ?, excerpt = ?, content_html = ?, cover_image_url = ?, category_id = ?,
             author_name = ?, technical_reviewer = ?, status = ?, comments_enabled = ?,
             meta_title = ?, meta_description = ?, published_at = ?, scheduled_for = ?, updated_at = ?
         WHERE id = ?`,
        [
          String(p.title),
          nextSlug,
          String(p.excerpt || ''),
          cleanHtml,
          p.cover_image_url || null,
          p.category_id || null,
          String(p.author_name || req.auth!.fullName),
          String(p.technical_reviewer || ''),
          status,
          p.comments_enabled ? 1 : 0,
          String(p.meta_title || p.title),
          String(p.meta_description || ''),
          pubAt,
          p.scheduled_for || null,
          nowSql,
          req.params.id,
        ],
      );

      if (p.tags !== undefined) {
        await syncBlogPostTags(tx, req.params.id, p.tags);
      }
    });

    return res.json({ updated: true, slug: nextSlug });
  } catch (err) {
    return next(err);
  }
});

adminRouter.get('/blog/:id/versions', requirePermission('blog:manage'), async (req, res, next) => {
  try {
    const versions = await getDb().query(
      'SELECT * FROM blog_post_versions WHERE post_id = ? ORDER BY created_at DESC LIMIT 20',
      [req.params.id],
    );
    return res.json({ versions });
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete('/blog/:id', requirePermission('blog:manage'), async (req, res, next) => {
  try {
    await getDb().execute('DELETE FROM blog_posts WHERE id = ?', [req.params.id]);
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

// Media Library (Safe upload with magic-byte verification into persistent STORAGE_DIR/public_uploads)
adminRouter.get('/media', requireAnyPermission(['cms:manage', 'blog:manage', 'doctors:manage']), async (_req, res, next) => {
  try {
    return res.json({ media: await getDb().query('SELECT * FROM media ORDER BY created_at DESC') });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post(
  '/media/upload',
  requireAnyPermission(['cms:manage', 'blog:manage', 'doctors:manage']),
  uploadImage.single('file'),
  async (req: AuthedRequest, res, next) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'Selecione uma imagem válida.' });
      const check = verifyFileMagicBytes(req.file.buffer, 'image');
      if (!check.valid || !check.ext || !check.mime) {
        return res.status(400).json({ error: 'Formato inválido. Apenas PNG, JPEG e WebP autênticos são aceitos.' });
      }
      const safeFileName = `media_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${check.ext}`;
      const dest = resolveSafePath(PUBLIC_UPLOAD_DIR, safeFileName);
      fs.writeFileSync(dest, req.file.buffer);
      const url = `/uploads/${safeFileName}`;
      const id = crypto.randomUUID();
      await getDb().execute(
        'INSERT INTO media (id, filename, url, mime_type, size_bytes, alt_text, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
          id,
          req.file.originalname.slice(0, 120),
          url,
          check.mime,
          req.file.size,
          String(req.body?.alt_text || req.file.originalname),
          req.auth!.userId,
          nowUtcSql(),
        ],
      );
      return res.status(201).json({ id, url });
    } catch (err) {
      return next(err);
    }
  },
);

// Contact Messages
adminRouter.get('/messages', requirePermission('messages:manage'), async (_req, res, next) => {
  try {
    return res.json({ messages: await getDb().query('SELECT * FROM contact_messages ORDER BY created_at DESC') });
  } catch (err) {
    return next(err);
  }
});

adminRouter.patch('/messages/:id', requirePermission('messages:manage'), async (req, res, next) => {
  try {
    const status = String(req.body?.status || 'Respondida');
    await getDb().execute('UPDATE contact_messages SET status = ? WHERE id = ?', [status, req.params.id]);
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

// Patients & Clinical Results
adminRouter.get('/patients', requireAnyPermission(['patients:basic', 'results:upload', 'results:validate']), async (_req, res, next) => {
  try {
    const rows = await getDb().query(
      'SELECT id, full_name, cpf, birth_date, phone, email, identity_validated, created_at FROM patients ORDER BY full_name ASC',
    );
    return res.json({ patients: rows });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/patients', requireAnyPermission(['patients:basic', 'results:upload']), async (req: AuthedRequest, res, next) => {
  try {
    const { full_name, cpf, birth_date, phone, email } = req.body || {};
    if (!full_name) return res.status(400).json({ error: 'Nome do paciente é obrigatório.' });
    const cleanedCpf = cpf ? String(cpf).replace(/\D/g, '') : null;
    const id = crypto.randomUUID();
    const nowSql = nowUtcSql();
    await getDb().execute(
      'INSERT INTO patients (id, full_name, cpf, birth_date, phone, email, identity_validated, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)',
      [id, String(full_name), cleanedCpf, birth_date || null, phone || null, email ? String(email).toLowerCase() : null, nowSql, nowSql],
    );

    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'PATIENT_CREATED',
      resource: `patients/${id}`,
      outcome: 'SUCCESS',
      req,
    });
    return res.status(201).json({ id });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/patients/:id/validate', requireAnyPermission(['patients:basic', 'results:upload', 'results:validate']), async (req: AuthedRequest, res, next) => {
  try {
    await getDb().execute('UPDATE patients SET identity_validated = 1, updated_at = ? WHERE id = ?', [
      nowUtcSql(),
      req.params.id,
    ]);
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'PATIENT_IDENTITY_VALIDATED',
      resource: `patients/${req.params.id}`,
      outcome: 'SUCCESS',
      req,
    });
    return res.json({ validated: true });
  } catch (err) {
    return next(err);
  }
});

adminRouter.get('/results', requireAnyPermission(['results:upload', 'results:validate']), async (_req, res, next) => {
  try {
    if (!isClinicalModuleEnabled()) {
      return res.status(403).json({
        error: 'Módulo clínico interno desativado (CLINICAL_MODULE_ENABLED=false). Ative apenas após validação técnica e jurídica.',
      });
    }
    const db = getDb();
    const orders = await db.query(
      `SELECT o.*, p.full_name as patient_name, p.identity_validated,
              r.id as result_id, r.status as result_status, r.validated_at, r.released_at, r.rectification_reason,
              rd.id as document_id, rd.original_filename, rd.file_size, rd.sha256_hash, rd.version_number
       FROM exam_orders o
       JOIN patients p ON p.id = o.patient_id
       LEFT JOIN exam_results r ON r.exam_order_id = o.id
       LEFT JOIN result_documents rd ON rd.exam_result_id = r.id
         AND rd.version_number = (SELECT MAX(rd2.version_number) FROM result_documents rd2 WHERE rd2.exam_result_id = r.id)
       ORDER BY o.requested_at DESC`,
    );
    return res.json({ orders });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/exam-orders', requirePermission('results:upload'), async (req: AuthedRequest, res, next) => {
  try {
    if (!isClinicalModuleEnabled()) {
      return res.status(403).json({
        error: 'Módulo clínico interno desativado (CLINICAL_MODULE_ENABLED=false).',
      });
    }
    const { patient_id, exam_name, estimated_delivery_at } = req.body || {};
    if (!patient_id || !exam_name) return res.status(400).json({ error: 'Paciente e nome do exame são obrigatórios.' });
    const id = crypto.randomUUID();
    const protocolNumber = `EXM-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const nowSql = nowUtcSql();
    await getDb().execute(
      `INSERT INTO exam_orders (id, protocol_number, patient_id, exam_name, estimated_delivery_at, status, created_by, requested_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'Em análise', ?, ?, ?)`,
      [id, protocolNumber, String(patient_id), String(exam_name), estimated_delivery_at || null, req.auth!.userId, nowSql, nowSql],
    );

    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'EXAM_ORDER_CREATED',
      resource: `exam_orders/${protocolNumber}`,
      outcome: 'SUCCESS',
      req,
    });
    return res.status(201).json({ id, protocolNumber });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/results/:orderId/upload-pdf', requirePermission('results:upload'), uploadPdf.single('file'), async (req: AuthedRequest, res, next) => {
  try {
    if (!isClinicalModuleEnabled()) {
      return res.status(403).json({
        error: 'Upload de laudos internos bloqueado (CLINICAL_MODULE_ENABLED=false).',
      });
    }
    if (!req.file) return res.status(400).json({ error: 'Envie um arquivo PDF válido.' });
    const check = verifyFileMagicBytes(req.file.buffer, 'pdf');
    if (!check.valid) {
      return res.status(400).json({ error: 'Arquivo rejeitado: apenas documentos PDF legítimos são aceitos.' });
    }

    const db = getDb();
    const order = await db.queryOne<{ id: string; patient_id: string; protocol_number: string }>(
      'SELECT id, patient_id, protocol_number FROM exam_orders WHERE id = ?',
      [req.params.orderId],
    );
    if (!order) return res.status(404).json({ error: 'Pedido de exame não encontrado.' });

    const sha256Hash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
    const encryptedBuffer = encryptBuffer(req.file.buffer);
    const storageKey = `${order.id}_v_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.pdf.enc`;
    const dest = resolveSafePath(CLINICAL_STORAGE_DIR, storageKey);
    fs.writeFileSync(dest, encryptedBuffer);

    const nowSql = nowUtcSql();
    await db.transaction(async (tx) => {
      let resultRow = await tx.queryOne<{ id: string }>('SELECT id FROM exam_results WHERE exam_order_id = ?', [order.id]);
      let versionNum = 1;
      if (!resultRow) {
        const resultId = crypto.randomUUID();
        await tx.execute(
          `INSERT INTO exam_results (id, exam_order_id, patient_id, status, created_at, updated_at)
           VALUES (?, ?, ?, 'Aguardando validação', ?, ?)`,
          [resultId, order.id, order.patient_id, nowSql, nowSql],
        );
        resultRow = { id: resultId };
      } else {
        const maxRow = await tx.queryOne<{ mv: number }>(
          'SELECT COALESCE(MAX(version_number), 0) as mv FROM result_documents WHERE exam_result_id = ?',
          [resultRow.id],
        );
        versionNum = Number(maxRow?.mv || 0) + 1;
        await tx.execute("UPDATE exam_results SET status = 'Aguardando validação', updated_at = ? WHERE id = ?", [
          nowSql,
          resultRow.id,
        ]);
      }

      await tx.execute(
        `INSERT INTO result_documents (id, exam_result_id, storage_key, original_filename, mime_type, file_size, sha256_hash, version_number, uploaded_by, created_at)
         VALUES (?, ?, ?, ?, 'application/pdf', ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          resultRow.id,
          storageKey,
          req.file!.originalname.slice(0, 120),
          req.file!.size,
          sha256Hash,
          versionNum,
          req.auth!.userId,
          nowSql,
        ],
      );

      await tx.execute(
        `INSERT INTO result_versions (id, exam_result_id, version_number, status, changed_by, change_reason, created_at)
         VALUES (?, ?, ?, 'Aguardando validação', ?, 'Upload de laudo PDF criptografado', ?)`,
        [crypto.randomUUID(), resultRow.id, versionNum, req.auth!.userId, nowSql],
      );

      await tx.execute("UPDATE exam_orders SET status = 'Aguardando validação', updated_at = ? WHERE id = ?", [
        nowSql,
        order.id,
      ]);
    });

    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'RESULT_PDF_UPLOADED',
      resource: `exam_orders/${order.protocol_number}`,
      outcome: 'SUCCESS',
      req,
      metadata: { sha256Hash },
    });

    return res.status(201).json({ uploaded: true, status: 'Aguardando validação' });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/results/:resultId/validate', requirePermission('results:validate'), async (req: AuthedRequest, res, next) => {
  try {
    if (!isClinicalModuleEnabled()) {
      return res.status(403).json({
        error: 'Validação de laudos internos bloqueada (CLINICAL_MODULE_ENABLED=false).',
      });
    }
    const { action, reason } = req.body || {};
    const nextStatus = action === 'rectify' ? 'Retificado' : 'Disponível';
    const db = getDb();
    const resRow = await db.queryOne<{
      id: string;
      order_id: string;
      protocol_number: string;
      patient_user_id: string | null;
    }>(
      `SELECT r.*, o.protocol_number, o.id as order_id, p.user_id as patient_user_id
       FROM exam_results r
       JOIN exam_orders o ON o.id = r.exam_order_id
       JOIN patients p ON p.id = r.patient_id
       WHERE r.id = ?`,
      [req.params.resultId],
    );

    if (!resRow) return res.status(404).json({ error: 'Registro de resultado não encontrado.' });

    const maxRow = await db.queryOne<{ mv: number }>(
      'SELECT COALESCE(MAX(version_number), 1) as mv FROM result_documents WHERE exam_result_id = ?',
      [resRow.id],
    );
    const mv = Number(maxRow?.mv || 1);
    const nowSql = nowUtcSql();

    await db.transaction(async (tx) => {
      await tx.execute(
        `UPDATE exam_results
         SET status = ?, validated_by = ?, validated_at = ?, released_at = ?,
             rectification_reason = ?, updated_at = ?
         WHERE id = ?`,
        [
          nextStatus,
          req.auth!.userId,
          nowSql,
          nowSql,
          action === 'rectify' ? String(reason || 'Retificação técnica') : null,
          nowSql,
          resRow.id,
        ],
      );

      await tx.execute('UPDATE exam_orders SET status = ?, updated_at = ? WHERE id = ?', [
        nextStatus,
        nowSql,
        resRow.order_id,
      ]);

      await tx.execute(
        `INSERT INTO result_versions (id, exam_result_id, version_number, status, changed_by, change_reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          resRow.id,
          mv,
          nextStatus,
          req.auth!.userId,
          String(reason || 'Validação técnica do responsável habilitado'),
          nowSql,
        ],
      );

      if (resRow.patient_user_id) {
        await tx.execute('INSERT INTO notifications (id, user_id, title, body, created_at) VALUES (?, ?, ?, ?, ?)', [
          crypto.randomUUID(),
          resRow.patient_user_id,
          'Atualização no Portal do Paciente',
          `Há uma nova atualização disponível para o protocolo ${resRow.protocol_number}. Acesse sua área autenticada para consultar.`,
          nowSql,
        ]);
      }
    });

    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: action === 'rectify' ? 'RESULT_RECTIFIED' : 'RESULT_RELEASED',
      resource: `exam_results/${resRow.protocol_number}`,
      outcome: 'SUCCESS',
      req,
    });

    return res.json({ status: nextStatus });
  } catch (err) {
    return next(err);
  }
});

// Users & RBAC
adminRouter.get('/users', requirePermission('users:manage'), async (_req, res, next) => {
  try {
    const db = getDb();
    const users = await db.query(
      `SELECT u.id, u.email, u.is_active, u.mfa_enabled, u.last_login_at, u.created_at,
              MAX(p.full_name) as full_name, MAX(p.phone) as phone,
              GROUP_CONCAT(r.slug) as role_slugs
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
       GROUP BY u.id, u.email, u.is_active, u.mfa_enabled, u.last_login_at, u.created_at
       ORDER BY u.created_at DESC`,
    );
    const roles = await db.query('SELECT * FROM roles ORDER BY is_staff DESC, name ASC');
    const permissions = await db.query('SELECT * FROM permissions ORDER BY code ASC');
    return res.json({ users, roles, permissions });
  } catch (err) {
    return next(err);
  }
});

const createStaffSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(10).max(128),
  roleSlug: z.string().trim().min(2),
});

adminRouter.post('/users', requirePermission('users:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const parsed = createStaffSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Dados inválidos para criação do usuário.' });
    const strengthErr = validatePasswordStrength(parsed.data.password);
    if (strengthErr) return res.status(400).json({ error: strengthErr });

    if (parsed.data.roleSlug === 'superadmin' && !req.auth!.roles.includes('superadmin')) {
      return res.status(403).json({ error: 'Apenas um Superadministrador pode atribuir o perfil Superadministrador.' });
    }

    const db = getDb();
    const role = await db.queryOne<{ id: string }>('SELECT id FROM roles WHERE slug = ?', [parsed.data.roleSlug]);
    if (!role) return res.status(400).json({ error: 'Perfil de acesso inválido.' });

    const normalizedEmail = parsed.data.email.toLowerCase();
    if (await db.queryOne('SELECT id FROM users WHERE lower(email) = ?', [normalizedEmail])) {
      return res.status(409).json({ error: 'E-mail já cadastrado.' });
    }

    const userId = crypto.randomUUID();
    const hash = await hashPassword(parsed.data.password);
    const nowSql = nowUtcSql();

    await db.transaction(async (tx) => {
      await tx.execute(
        'INSERT INTO users (id, email, password_hash, is_active, email_verified, mfa_enabled, created_at, updated_at) VALUES (?, ?, ?, 1, 1, 0, ?, ?)',
        [userId, normalizedEmail, hash, nowSql, nowSql],
      );
      await tx.execute('INSERT INTO profiles (user_id, full_name, updated_at) VALUES (?, ?, ?)', [
        userId,
        parsed.data.fullName,
        nowSql,
      ]);
      await tx.execute('INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?)', [
        userId,
        role.id,
        req.auth!.userId,
        nowSql,
      ]);
    });

    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'USER_CREATED',
      resource: `users/${normalizedEmail}`,
      outcome: 'SUCCESS',
      req,
      metadata: { role: parsed.data.roleSlug },
    });
    return res.status(201).json({ id: userId });
  } catch (err) {
    return next(err);
  }
});

adminRouter.patch('/users/:id', requirePermission('users:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const { is_active, roleSlug } = req.body || {};
    const db = getDb();
    const target = await db.queryOne<{ id: string; email: string }>('SELECT id, email FROM users WHERE id = ?', [
      req.params.id,
    ]);
    if (!target) return res.status(404).json({ error: 'Usuário não encontrado.' });

    const isCallerSuperadmin = req.auth!.roles.includes('superadmin');
    const targetRoles = await db.query<{ slug: string }>(
      'SELECT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?',
      [target.id],
    );
    const isTargetSuperadmin = targetRoles.some((r) => r.slug === 'superadmin');

    if ((isTargetSuperadmin || roleSlug === 'superadmin') && !isCallerSuperadmin) {
      return res.status(403).json({ error: 'Operação restrita a Superadministradores.' });
    }
    if (target.id === req.auth!.userId && is_active === false) {
      return res.status(400).json({ error: 'Você não pode desativar sua própria conta ativa.' });
    }

    const nowSql = nowUtcSql();
    if (typeof is_active === 'boolean') {
      await db.execute('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?', [
        is_active ? 1 : 0,
        nowSql,
        target.id,
      ]);
      if (!is_active) {
        await db.execute('UPDATE sessions SET revoked_at = ? WHERE user_id = ?', [nowSql, target.id]);
      }
    }

    if (roleSlug) {
      const role = await db.queryOne<{ id: string }>('SELECT id FROM roles WHERE slug = ?', [String(roleSlug)]);
      if (!role) return res.status(400).json({ error: 'Perfil de acesso inválido.' });
      await db.execute('DELETE FROM user_roles WHERE user_id = ?', [target.id]);
      await db.execute('INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?)', [
        target.id,
        role.id,
        req.auth!.userId,
        nowSql,
      ]);
    }

    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'USER_PERMISSIONS_UPDATED',
      resource: `users/${target.email}`,
      outcome: 'SUCCESS',
      req,
      metadata: { is_active, roleSlug },
    });
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

// Fallback password recovery token issued by Superadmin when SMTP isn't configured
adminRouter.post('/users/:id/recovery-token', requirePermission('users:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const target = await db.queryOne<{ id: string; email: string }>('SELECT id, email FROM users WHERE id = ?', [
      req.params.id,
    ]);
    if (!target) return res.status(404).json({ error: 'Usuário não encontrado.' });

    const isCallerSuperadmin = req.auth!.roles.includes('superadmin');
    const targetRoles = await db.query<{ slug: string }>(
      'SELECT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?',
      [target.id],
    );
    if (targetRoles.some((r) => r.slug === 'superadmin') && !isCallerSuperadmin) {
      return res.status(403).json({ error: 'Apenas um Superadministrador pode gerar recuperação para outro Superadministrador.' });
    }

    const rawToken = generateRandomToken(24);
    const expiresAt = toUtcSql(new Date(Date.now() + 30 * 60 * 1000));
    await db.execute(
      'INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
      [crypto.randomUUID(), target.id, hashToken(rawToken), expiresAt, nowUtcSql()],
    );

    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'ADMIN_RECOVERY_TOKEN_ISSUED',
      resource: `users/${target.email}`,
      outcome: 'SUCCESS',
      req,
    });

    return res.status(201).json({
      token: rawToken,
      expiresInMinutes: 30,
      email: target.email,
    });
  } catch (err) {
    return next(err);
  }
});

// LGPD & Privacy Management
adminRouter.get('/lgpd', requirePermission('lgpd:manage'), async (_req, res, next) => {
  try {
    const db = getDb();
    return res.json({
      requests: await db.query('SELECT * FROM privacy_requests ORDER BY created_at DESC'),
      consents: await db.query('SELECT * FROM consent_records ORDER BY created_at DESC LIMIT 100'),
      securityEvents: await db.query('SELECT * FROM security_events ORDER BY created_at DESC LIMIT 100'),
    });
  } catch (err) {
    return next(err);
  }
});

adminRouter.patch('/lgpd/requests/:id', requirePermission('lgpd:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const { status, response_notes } = req.body || {};
    await getDb().execute(
      'UPDATE privacy_requests SET status = ?, response_notes = ?, handled_by = ?, updated_at = ? WHERE id = ?',
      [String(status || 'Em análise'), String(response_notes || ''), req.auth!.userId, nowUtcSql(), req.params.id],
    );
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'LGPD_REQUEST_UPDATED',
      resource: `privacy_requests/${req.params.id}`,
      outcome: 'SUCCESS',
      req,
    });
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

// Audit Logs (Read-only)
adminRouter.get('/audit-logs', requirePermission('audit:read'), async (req, res, next) => {
  try {
    const op = String(req.query.op || '').trim();
    const db = getDb();
    const logs = op
      ? await db.query('SELECT * FROM audit_logs WHERE operation_type = ? ORDER BY created_at DESC LIMIT 200', [op])
      : await db.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200');
    return res.json({ logs });
  } catch (err) {
    return next(err);
  }
});

// Integrations with live environment/status diagnostics (no secrets exposed)
adminRouter.get('/integrations', requirePermission('integrations:manage'), async (_req, res, next) => {
  try {
    const db = getDb();
    const rows = await db.query<{
      id: string;
      slug: string;
      name: string;
      category: string;
      is_enabled: number;
      endpoint_url: string | null;
      config_json: string | null;
      documentation: string | null;
      updated_at: string;
    }>('SELECT * FROM integrations ORDER BY category ASC, name ASC');

    const gscRow = await db.queryOne<{ value: string }>("SELECT `value` FROM site_settings WHERE `key` = 'gsc_verification'");
    const integrations = rows.map((row) => {
      const status = evaluateIntegrationStatus(
        row.slug,
        Number(row.is_enabled) === 1,
        row.endpoint_url,
        gscRow?.value,
      );
      return {
        ...row,
        config_status: status.configStatus,
        runtime_status: status.runtimeStatus,
        status_details: status.details,
      };
    });

    return res.json({ integrations });
  } catch (err) {
    return next(err);
  }
});

adminRouter.put('/integrations/:id', requirePermission('integrations:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const { is_enabled, endpoint_url, config_json } = req.body || {};
    const trimmedUrl = String(endpoint_url || '').trim();
    if (trimmedUrl && !isSafeExternalEndpointUrl(trimmedUrl)) {
      return res.status(400).json({
        error: 'URL de endpoint inválida ou bloqueada por política anti-SSRF (use endereço externo HTTP/HTTPS válido).',
      });
    }
    await getDb().execute(
      'UPDATE integrations SET is_enabled = ?, endpoint_url = ?, config_json = ?, updated_at = ? WHERE id = ?',
      [is_enabled ? 1 : 0, trimmedUrl, String(config_json || '{}'), nowUtcSql(), req.params.id],
    );
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'INTEGRATION_UPDATED',
      resource: `integrations/${req.params.id}`,
      outcome: 'SUCCESS',
      req,
    });
    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

let backupSequenceCounter = 0;

// Encrypted Backups (DB + Uploaded Media Bundle) & Retention Policy
async function applyBackupRetentionPolicy(retentionCount: number) {
  const db = getDb();
  const rows = await db.query<{ id: string; filename: string }>(
    'SELECT id, filename FROM backups ORDER BY created_at DESC, filename DESC',
  );
  if (rows.length <= retentionCount) return 0;
  let removed = 0;
  for (const old of rows.slice(retentionCount)) {
    try {
      const filePath = resolveSafePath(BACKUP_STORAGE_DIR, old.filename);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // ignore missing file during cleanup
    }
    await db.execute('DELETE FROM backups WHERE id = ?', [old.id]);
    removed += 1;
  }
  return removed;
}

export async function createEncryptedFullBackup(createdBy: string | null, notes?: string) {
  const db = getDb();
  backupSequenceCounter = (backupSequenceCounter + 1) % 10000;
  const seq = String(backupSequenceCounter).padStart(4, '0');
  const stamp = `${new Date().toISOString().replace(/[:.]/g, '-')}_${seq}`;
  const snapshot = await db.createDatabaseSnapshotBytes();

  // Include uploaded media files (within 25MB aggregate limit to prevent OOM on shared hosting)
  const mediaFiles: Array<{ filename: string; sizeBytes: number; base64: string }> = [];
  let mediaTotalBytes = 0;
  if (fs.existsSync(PUBLIC_UPLOAD_DIR)) {
    for (const entry of fs.readdirSync(PUBLIC_UPLOAD_DIR)) {
      const fullPath = resolveSafePath(PUBLIC_UPLOAD_DIR, entry);
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;
      if (mediaTotalBytes + stat.size > 25 * 1024 * 1024) continue;
      mediaTotalBytes += stat.size;
      mediaFiles.push({
        filename: entry,
        sizeBytes: stat.size,
        base64: fs.readFileSync(fullPath).toString('base64'),
      });
    }
  }

  const bundlePayload = Buffer.from(
    JSON.stringify({
      format: 'PRONTANALISES_BUNDLE_V2',
      createdAt: new Date().toISOString(),
      driver: snapshot.driver,
      dbBase64: snapshot.bytes.toString('base64'),
      mediaFiles,
    }),
    'utf8',
  );

  const encFilename = `prontanalises_backup_${snapshot.driver}_${stamp}.bundle.enc`;
  const encPath = resolveSafePath(BACKUP_STORAGE_DIR, encFilename);
  const sha256Hash = crypto.createHash('sha256').update(bundlePayload).digest('hex');
  const encryptedBytes = encryptBuffer(bundlePayload);
  fs.writeFileSync(encPath, encryptedBytes);

  const id = crypto.randomUUID();
  await db.execute(
    `INSERT INTO backups (id, filename, size_bytes, sha256_hash, encrypted, created_by, notes, created_at)
     VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
    [
      id,
      encFilename,
      encryptedBytes.length,
      sha256Hash,
      createdBy,
      notes || `Backup completo AES-256-GCM (${snapshot.driver}, ${mediaFiles.length} mídia(s))`,
      nowUtcSql(),
    ],
  );

  const retentionRow = await db.queryOne<{ value: string }>(
    "SELECT `value` FROM site_settings WHERE `key` = 'backup_retention_count'",
  );
  const retention = Math.min(100, Math.max(3, Number(retentionRow?.value || 14) || 14));
  const prunedCount = await applyBackupRetentionPolicy(retention);

  return { id, filename: encFilename, sha256Hash, mediaCount: mediaFiles.length, prunedCount };
}

adminRouter.get('/backups', requirePermission('backups:manage'), async (_req, res, next) => {
  try {
    const db = getDb();
    const retentionRow = await db.queryOne<{ value: string }>(
      "SELECT `value` FROM site_settings WHERE `key` = 'backup_retention_count'",
    );
    const autoRow = await db.queryOne<{ value: string }>(
      "SELECT `value` FROM site_settings WHERE `key` = 'backup_auto_enabled'",
    );
    return res.json({
      backups: await db.query('SELECT * FROM backups ORDER BY created_at DESC, filename DESC'),
      policy: {
        retentionCount: Number(retentionRow?.value || 14) || 14,
        autoBackupEnabled: autoRow?.value === '1',
      },
    });
  } catch (err) {
    return next(err);
  }
});

adminRouter.put('/backups/policy', requirePermission('backups:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const retentionCount = Math.min(100, Math.max(3, Number(req.body?.retentionCount || 14)));
    const autoBackupEnabled = Boolean(req.body?.autoBackupEnabled);
    const db = getDb();
    await db.upsertSetting('backup_retention_count', String(retentionCount));
    await db.upsertSetting('backup_auto_enabled', autoBackupEnabled ? '1' : '0');
    const prunedCount = await applyBackupRetentionPolicy(retentionCount);
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'BACKUP_POLICY_UPDATED',
      resource: 'backups/policy',
      outcome: 'SUCCESS',
      req,
      metadata: { retentionCount, autoBackupEnabled, prunedCount },
    });
    return res.json({ updated: true, retentionCount, autoBackupEnabled, prunedCount });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/backups/create', requirePermission('backups:manage'), async (req: AuthedRequest, res) => {
  try {
    const result = await createEncryptedFullBackup(
      req.auth!.userId,
      typeof req.body?.notes === 'string' && req.body.notes.trim() ? req.body.notes.trim().slice(0, 200) : undefined,
    );

    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'BACKUP_CREATED',
      resource: `backups/${result.filename}`,
      outcome: 'SUCCESS',
      req,
      metadata: { mediaCount: result.mediaCount, prunedCount: result.prunedCount },
    });
    return res.status(201).json(result);
  } catch (err) {
    console.error('Backup error:', err);
    return res.status(500).json({ error: 'Falha ao gerar backup criptografado.' });
  }
});

adminRouter.post('/backups/:id/verify', requirePermission('backups:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const bkp = await db.queryOne<{ id: string; filename: string; sha256_hash: string }>(
      'SELECT * FROM backups WHERE id = ?',
      [req.params.id],
    );
    if (!bkp) return res.status(404).json({ error: 'Backup não encontrado.' });

    const filePath = resolveSafePath(BACKUP_STORAGE_DIR, bkp.filename);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Arquivo de backup ausente.' });

    try {
      const encrypted = fs.readFileSync(filePath);
      const plain = decryptBuffer(encrypted);
      const computedHash = crypto.createHash('sha256').update(plain).digest('hex');
      const valid = computedHash === bkp.sha256_hash && db.verifySnapshotBytes(plain);
      await recordAuditLog({
        userId: req.auth!.userId,
        userEmail: req.auth!.email,
        operationType: 'BACKUP_VERIFIED',
        resource: `backups/${bkp.filename}`,
        outcome: valid ? 'SUCCESS' : 'FAILURE',
        req,
      });
      return res.json({ valid, computedHash, expectedHash: bkp.sha256_hash });
    } catch {
      return res.status(400).json({ valid: false, error: 'Falha na verificação criptográfica do backup.' });
    }
  } catch (err) {
    return next(err);
  }
});

adminRouter.get('/backups/:id/download', requirePermission('backups:manage'), async (req: AuthedRequest, res, next) => {
  try {
    const bkp = await getDb().queryOne<{ filename: string }>('SELECT filename FROM backups WHERE id = ?', [
      req.params.id,
    ]);
    if (!bkp) return res.status(404).json({ error: 'Backup não encontrado.' });
    const filePath = resolveSafePath(BACKUP_STORAGE_DIR, bkp.filename);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Arquivo ausente.' });
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'BACKUP_DOWNLOADED',
      resource: `backups/${bkp.filename}`,
      outcome: 'SUCCESS',
      req,
    });
    return res.download(filePath, bkp.filename);
  } catch (err) {
    return next(err);
  }
});

// Central de Configurações do Sistema & Diagnóstico (sem exposição de segredos/senhas)
adminRouter.get(
  '/system-settings',
  requireAnyPermission(['integrations:manage', 'backups:manage', 'audit:read', 'cms:manage']),
  async (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      let dbStatus: 'Funcionando' | 'Erro de configuração' = 'Funcionando';
      try {
        await db.queryOne('SELECT 1 as ok');
      } catch {
        dbStatus = 'Erro de configuração';
      }

      const migrations = await db.query<{ version: string; applied_at: string }>(
        'SELECT version, applied_at FROM schema_migrations ORDER BY version ASC',
      );
      const settingsRows = await db.query<{ key: string; value: string }>('SELECT `key`, `value` FROM site_settings');
      const settingsMap: Record<string, string> = {};
      for (const r of settingsRows) {
        settingsMap[r.key] = r.value;
      }

      const intRows = await db.query<{
        id: string;
        slug: string;
        name: string;
        category: string;
        is_enabled: number;
        endpoint_url: string | null;
      }>('SELECT id, slug, name, category, is_enabled, endpoint_url FROM integrations ORDER BY category ASC, name ASC');

      const integrationStates = intRows.map((row) => ({
        id: row.id,
        slug: row.slug,
        name: row.name,
        category: row.category,
        is_enabled: Number(row.is_enabled) === 1,
        ...evaluateIntegrationStatus(row.slug, Number(row.is_enabled) === 1, row.endpoint_url, settingsMap.gsc_verification),
      }));

      const findInt = (slug: string) => integrationStates.find((i) => i.slug === slug);

      const lastBackup = await db.queryOne<{ id: string; filename: string; size_bytes: number; created_at: string; notes: string | null }>(
        'SELECT id, filename, size_bytes, created_at, notes FROM backups ORDER BY created_at DESC, filename DESC LIMIT 1',
      );
      const backupsCountRow = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM backups');
      const uploadsCount = fs.existsSync(PUBLIC_UPLOAD_DIR)
        ? fs.readdirSync(PUBLIC_UPLOAD_DIR).filter((f) => !f.startsWith('.')).length
        : 0;

      let storageWritable = false;
      try {
        const probe = `${PUBLIC_UPLOAD_DIR}/.diag_${process.pid}_${Date.now()}`;
        fs.writeFileSync(probe, 'ok', 'utf8');
        fs.unlinkSync(probe);
        storageWritable = true;
      } catch {
        storageWritable = false;
      }

      let appVersion = '1.0.0';
      try {
        const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { version?: string };
        if (pkg.version) appVersion = pkg.version;
      } catch {
        // fallback version
      }

      const appUrl = process.env.APP_URL?.trim() || '';
      const isHttps =
        Boolean(req.secure) ||
        String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https' ||
        appUrl.startsWith('https://');

      const hasSessionSecret = Boolean(process.env.SESSION_SECRET?.trim());
      const hasEncryptionKey = Boolean(process.env.CLINICAL_ENCRYPTION_KEY?.trim());
      const buildReady = fs.existsSync('dist/index.html') && fs.existsSync('dist-server/server.mjs');
      const canAudit = req.auth!.permissions.includes('audit:read') || req.auth!.roles.includes('superadmin');

      const recentAudit = canAudit
        ? await db.query('SELECT id, operation_type, user_email, resource, outcome, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 10')
        : [];
      const recentSecurityEvents = canAudit
        ? await db.query('SELECT id, severity, event_type, description, created_at FROM security_events ORDER BY created_at DESC LIMIT 10')
        : [];

      const latestMig = migrations[migrations.length - 1];
      const lastUpdateAt = settingsMap.system_last_deploy_at || latestMig?.applied_at || null;

      return res.json({
        indicators: {
          database: {
            label: 'Banco de dados conectado',
            status: dbStatus,
            detail: `${db.driver === 'mysql' ? 'MySQL / MariaDB' : 'SQLite local'} · ${migrations.length} migração(ões) aplicada(s)`,
          },
          server: {
            label: 'Servidor funcionando',
            status: 'Funcionando',
            detail: `Node.js ${process.versions.node} · Uptime ${Math.floor(process.uptime())}s`,
          },
          https: {
            label: 'HTTPS ativo',
            status: isHttps ? 'Funcionando' : 'Não configurado',
            detail: isHttps ? 'Conexão segura TLS/HTTPS ativa.' : 'Ative SSL e APP_URL=https:// na hospedagem.',
          },
          storage: {
            label: 'Armazenamento disponível',
            status: storageWritable ? 'Funcionando' : 'Erro de configuração',
            detail: `${uploadsCount} arquivo(s) em mídia · ${Number(backupsCountRow?.cnt || 0)} backup(s) criptografado(s)`,
          },
          email: {
            label: 'Serviço de e-mail configurado',
            status: findInt('int-smtp')?.systemStatus || 'Não configurado',
            detail: findInt('int-smtp')?.details || '',
          },
          whatsapp: {
            label: 'WhatsApp configurado',
            status: findInt('int-whatsapp')?.systemStatus || 'Não configurado',
            detail: findInt('int-whatsapp')?.details || '',
          },
          labApi: {
            label: 'API laboratorial configurada',
            status: findInt('int-lab-api')?.systemStatus || 'Desativado',
            detail: findInt('int-lab-api')?.details || '',
          },
          lastBackup: {
            label: 'Último backup',
            status: lastBackup ? 'Funcionando' : 'Não configurado',
            detail: lastBackup ? `${lastBackup.filename} (${lastBackup.created_at})` : 'Nenhum backup gerado ainda.',
          },
          version: {
            label: 'Versão do sistema',
            status: 'Funcionando',
            detail: `v${appVersion}`,
          },
          lastUpdate: {
            label: 'Última atualização',
            status: lastUpdateAt ? 'Funcionando' : 'Não configurado',
            detail: lastUpdateAt || 'Sem registro',
          },
        },
        areas: {
          institutional: {
            companyName: settingsMap.company_name || '',
            email: settingsMap.email || '',
            phone: settingsMap.phone_primary || '',
            whatsapp: settingsMap.phone_whatsapp || '',
            address: `${settingsMap.address || ''}, ${settingsMap.city || ''} – ${settingsMap.state_abbr || ''}`,
            resultsMode: settingsMap.results_mode || 'external',
            resultsPortalUrl: settingsMap.results_portal_url || '',
          },
          site: {
            seoTitle: settingsMap.seo_title || '',
            gscConfigured: Boolean(process.env.GOOGLE_SEARCH_CONSOLE_VERIFICATION?.trim() || settingsMap.gsc_verification?.trim()),
            robotsUrl: '/robots.txt',
            sitemapUrl: '/sitemap.xml',
          },
          database: {
            driver: db.driver,
            migrations,
            strictMysqlInProd: true,
          },
          security: {
            sessionSecretConfigured: hasSessionSecret,
            clinicalKeyConfigured: hasEncryptionKey,
            mfaRequiredForStaff: true,
            clinicalModuleEnabled: isClinicalModuleEnabled(),
            installCompleted: settingsMap.install_completed === '1',
            bootstrapLocked: settingsMap.admin_bootstrap_completed === '1',
            isProductionMode: process.env.NODE_ENV === 'production' && process.env.PRONTANALISES_DEV !== '1',
          },
          integrations: integrationStates,
          backups: {
            total: Number(backupsCountRow?.cnt || 0),
            lastBackup: lastBackup || null,
            retentionCount: Number(settingsMap.backup_retention_count || 14) || 14,
            autoBackupEnabled: settingsMap.backup_auto_enabled === '1',
          },
          updates: {
            appVersion,
            nodeVersion: process.versions.node,
            buildArtifactsReady: buildReady,
            latestMigration: latestMig?.version || null,
            lastUpdateAt,
          },
          recentAudit,
          recentSecurityEvents,
        },
      });
    } catch (err) {
      return next(err);
    }
  },
);

adminRouter.post(
  '/system-diagnostics/run',
  requireAnyPermission(['integrations:manage', 'backups:manage']),
  async (req: AuthedRequest, res, next) => {
    try {
      const db = getDb();
      const dbStart = Date.now();
      await db.queryOne('SELECT 1 as ok');
      const dbLatencyMs = Date.now() - dbStart;

      let storageWriteOk = false;
      try {
        const probe = `${PUBLIC_UPLOAD_DIR}/.health_probe_${process.pid}_${Date.now()}`;
        fs.writeFileSync(probe, 'ok', 'utf8');
        fs.unlinkSync(probe);
        storageWriteOk = true;
      } catch {
        storageWriteOk = false;
      }

      const bkpRow = await db.queryOne<{ id: string }>('SELECT id FROM backups ORDER BY created_at DESC LIMIT 1');
      await recordAuditLog({
        userId: req.auth!.userId,
        userEmail: req.auth!.email,
        operationType: 'SYSTEM_DIAGNOSTIC_RUN',
        resource: 'system/diagnostics',
        outcome: 'SUCCESS',
        req,
        metadata: { dbLatencyMs, storageWriteOk },
      });

      return res.json({
        checkedAt: nowUtcSql(),
        dbLatencyMs,
        storageWriteOk,
        hasBackup: Boolean(bkpRow),
        clinicalModuleEnabled: isClinicalModuleEnabled(),
        driver: db.driver,
      });
    } catch (err) {
      return next(err);
    }
  },
);
