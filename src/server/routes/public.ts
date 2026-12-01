import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, nowUtcSql } from '../db.ts';
import { createRateLimiter, isClinicalModuleEnabled, sanitizeEditorialHtml } from '../security.ts';
import { recordAuditLog } from '../auth.ts';

export const publicRouter = Router();

const bookingLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 15, keyPrefix: 'booking' });
const contactLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 15, keyPrefix: 'contact' });

publicRouter.get('/site-data', async (_req, res, next) => {
  try {
    const db = getDb();
    const settingsRows = await db.query<{ key: string; value: string }>('SELECT `key`, `value` FROM site_settings');
    const settings: Record<string, string> = {};
    for (const row of settingsRows) {
      if (row.key === 'admin_bootstrap_completed' || row.key === 'admin_bootstrap_used_at') continue;
      settings[row.key] = row.value;
    }

    const clinicalModuleEnabled = isClinicalModuleEnabled();
    settings.results_mode = clinicalModuleEnabled && settings.results_mode === 'internal' ? 'internal' : 'external';

    if (!settings.gsc_verification && process.env.GOOGLE_SEARCH_CONSOLE_VERIFICATION?.trim()) {
      settings.gsc_verification = process.env.GOOGLE_SEARCH_CONSOLE_VERIFICATION.trim();
    }

    const [
      menus,
      banners,
      homePage,
      homeSections,
      services,
      insuranceProviders,
      recentPosts,
      examCategories,
      doctors,
      specialties,
    ] = await Promise.all([
      db.query('SELECT id, location, label, href, is_external, sort_order FROM menus WHERE is_visible = 1 ORDER BY sort_order ASC'),
      db.query('SELECT * FROM banners WHERE is_active = 1 ORDER BY sort_order ASC'),
      db.queryOne("SELECT * FROM pages WHERE slug = 'home'"),
      db.query("SELECT * FROM page_sections WHERE page_id = 'page-home' AND is_visible = 1 ORDER BY sort_order ASC"),
      db.query('SELECT * FROM services WHERE is_active = 1 ORDER BY sort_order ASC'),
      db.query('SELECT * FROM insurance_providers WHERE is_active = 1 AND is_confirmed = 1 ORDER BY sort_order ASC'),
      db.query(`
        SELECT p.id, p.slug, p.title, p.excerpt, p.cover_image_url, p.author_name, p.published_at,
               c.name as category_name, c.slug as category_slug
        FROM blog_posts p
        LEFT JOIN blog_categories c ON c.id = p.category_id
        WHERE p.status = 'published'
        ORDER BY p.published_at DESC
        LIMIT 4
      `),
      db.query('SELECT * FROM exam_categories WHERE is_active = 1 ORDER BY sort_order ASC'),
      db.query('SELECT id, slug, full_name, photo_url, specialty_label, council_register, rqe, available_hours, services_performed FROM doctors WHERE is_active = 1 ORDER BY full_name ASC'),
      db.query('SELECT * FROM specialties WHERE is_active = 1 ORDER BY sort_order ASC'),
    ]);

    return res.json({
      settings,
      clinicalModuleEnabled,
      menus,
      banners,
      homePage,
      homeSections,
      services,
      insuranceProviders,
      recentPosts,
      examCategories,
      doctors,
      specialties,
    });
  } catch (err) {
    return next(err);
  }
});

publicRouter.get('/exams', async (req, res, next) => {
  try {
    const db = getDb();
    const categorySlug = String(req.query.categoria || '').trim();
    const search = String(req.query.q || '').trim().toLowerCase();

    const categories = await db.query('SELECT * FROM exam_categories WHERE is_active = 1 ORDER BY sort_order ASC');
    let exams = await db.query<Record<string, unknown>>(
      `SELECT e.*, c.name as category_name, c.slug as category_slug
       FROM exam_catalog e
       JOIN exam_categories c ON c.id = e.category_id
       WHERE e.is_active = 1 AND c.is_active = 1
       ORDER BY c.sort_order ASC, e.name ASC`,
    );

    if (categorySlug && categorySlug !== 'todos') {
      exams = exams.filter((e) => e.category_slug === categorySlug);
    }
    if (search) {
      exams = exams.filter(
        (e) =>
          String(e.name).toLowerCase().includes(search) ||
          String(e.short_description).toLowerCase().includes(search) ||
          String(e.purpose).toLowerCase().includes(search),
      );
    }

    return res.json({ categories, exams });
  } catch (err) {
    return next(err);
  }
});

publicRouter.get('/exams/:slug', async (req, res, next) => {
  try {
    const db = getDb();
    const exam = await db.queryOne(
      `SELECT e.*, c.name as category_name, c.slug as category_slug
       FROM exam_catalog e
       JOIN exam_categories c ON c.id = e.category_id
       WHERE e.slug = ? AND e.is_active = 1`,
      [req.params.slug],
    );
    if (!exam) return res.status(404).json({ error: 'Exame não encontrado.' });
    return res.json({ exam });
  } catch (err) {
    return next(err);
  }
});

publicRouter.get('/doctors', async (_req, res, next) => {
  try {
    const db = getDb();
    const doctors = await db.query('SELECT * FROM doctors WHERE is_active = 1 ORDER BY full_name ASC');
    const specialties = await db.query('SELECT * FROM specialties WHERE is_active = 1 ORDER BY sort_order ASC');
    return res.json({ doctors, specialties });
  } catch (err) {
    return next(err);
  }
});

publicRouter.get('/blog', async (req, res, next) => {
  try {
    const db = getDb();
    const cat = String(req.query.categoria || '').trim();
    const tagFilter = String(req.query.tag || '').trim().toLowerCase();
    const q = String(req.query.q || '').trim().toLowerCase();

    const categories = await db.query('SELECT * FROM blog_categories ORDER BY name ASC');
    let posts = await db.query<Record<string, unknown>>(
      `SELECT p.id, p.slug, p.title, p.excerpt, p.cover_image_url, p.author_name, p.technical_reviewer, p.published_at, p.meta_title, p.meta_description,
              c.name as category_name, c.slug as category_slug
       FROM blog_posts p
       LEFT JOIN blog_categories c ON c.id = p.category_id
       WHERE p.status = 'published'
       ORDER BY p.published_at DESC`,
    );

    const tagRows = await db.query<{ post_id: string; name: string; slug: string }>(
      `SELECT bpt.post_id, bt.name, bt.slug
       FROM blog_post_tags bpt
       JOIN blog_tags bt ON bt.id = bpt.tag_id
       ORDER BY bt.name ASC`,
    );
    const tagMap = new Map<string, Array<{ name: string; slug: string }>>();
    for (const row of tagRows) {
      const list = tagMap.get(row.post_id) || [];
      list.push({ name: row.name, slug: row.slug });
      tagMap.set(row.post_id, list);
    }

    posts = posts.map((p) => {
      const postTags = tagMap.get(String(p.id)) || [];
      return {
        ...p,
        tags: postTags.map((t) => t.name).join(', '),
        tag_slugs: postTags.map((t) => t.slug),
      };
    });

    if (cat && cat !== 'todas') {
      posts = posts.filter((p) => p.category_slug === cat);
    }
    if (tagFilter) {
      posts = posts.filter((p) => {
        const slugs = Array.isArray(p.tag_slugs) ? (p.tag_slugs as string[]) : [];
        const names = String(p.tags || '').toLowerCase();
        return slugs.includes(tagFilter) || names.includes(tagFilter);
      });
    }
    if (q) {
      posts = posts.filter(
        (p) =>
          String(p.title).toLowerCase().includes(q) ||
          String(p.excerpt).toLowerCase().includes(q) ||
          String(p.tags || '').toLowerCase().includes(q),
      );
    }
    return res.json({ categories, posts });
  } catch (err) {
    return next(err);
  }
});

publicRouter.get('/blog/:slug', async (req, res, next) => {
  try {
    const db = getDb();
    const post = await db.queryOne<Record<string, unknown>>(
      `SELECT p.*, c.name as category_name, c.slug as category_slug
       FROM blog_posts p
       LEFT JOIN blog_categories c ON c.id = p.category_id
       WHERE p.slug = ? AND p.status = 'published'`,
      [req.params.slug],
    );

    if (!post) return res.status(404).json({ error: 'Artigo não encontrado.' });

    const tagRows = await db.query<{ name: string }>(
      `SELECT bt.name
       FROM blog_post_tags bpt
       JOIN blog_tags bt ON bt.id = bpt.tag_id
       WHERE bpt.post_id = ?
       ORDER BY bt.name ASC`,
      [String(post.id)],
    );

    const sanitizedPost = {
      ...post,
      content_html: sanitizeEditorialHtml(String(post.content_html || '')),
      tags: tagRows.map((t) => t.name).join(', '),
    };

    const related = await db.query(
      `SELECT p.id, p.slug, p.title, p.excerpt, p.cover_image_url, p.published_at, c.name as category_name
       FROM blog_posts p
       LEFT JOIN blog_categories c ON c.id = p.category_id
       WHERE p.status = 'published' AND p.id != ?
       ORDER BY p.published_at DESC
       LIMIT 3`,
      [String(post.id)],
    );

    return res.json({ post: sanitizedPost, related });
  } catch (err) {
    return next(err);
  }
});

function generateTimeSlots(start: string, end: string, stepMinutes: number): string[] {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const slots: string[] = [];
  let cur = sh * 60 + sm;
  const endMin = eh * 60 + em;
  while (cur <= endMin) {
    const h = String(Math.floor(cur / 60)).padStart(2, '0');
    const m = String(cur % 60).padStart(2, '0');
    slots.push(`${h}:${m}`);
    cur += stepMinutes;
  }
  return slots;
}

publicRouter.get('/appointments/slots', async (req, res, next) => {
  try {
    const dateStr = String(req.query.date || '').trim();
    const attendanceType = String(req.query.type || 'Exame Laboratorial').trim();
    const doctorId = req.query.doctorId ? String(req.query.doctorId).trim() : null;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return res.status(400).json({ error: 'Data inválida.' });
    }

    const db = getDb();
    const holiday = await db.queryOne<{ name: string; is_closed: number }>(
      'SELECT name, is_closed FROM holidays WHERE holiday_date = ?',
      [dateStr],
    );
    if (holiday && Number(holiday.is_closed) === 1) {
      return res.json({ slots: [], closedReason: `Feriado: ${holiday.name}` });
    }

    const dow = new Date(`${dateStr}T12:00:00`).getDay();
    if (dow === 0) {
      return res.json({
        slots: [],
        closedReason: 'Não há atendimento regular aos domingos (exceto plantão de urgência).',
      });
    }

    const avail = doctorId
      ? await db.queryOne<{ start_time: string; end_time: string; slot_minutes: number; max_per_slot: number }>(
          'SELECT start_time, end_time, slot_minutes, max_per_slot FROM availability WHERE doctor_id = ? AND day_of_week = ? AND is_active = 1',
          [doctorId, dow],
        )
      : await db.queryOne<{ start_time: string; end_time: string; slot_minutes: number; max_per_slot: number }>(
          'SELECT start_time, end_time, slot_minutes, max_per_slot FROM availability WHERE service_type = ? AND day_of_week = ? AND is_active = 1',
          [attendanceType, dow],
        );

    if (!avail) {
      return res.json({ slots: [], closedReason: 'Sem horários configurados para este dia/serviço.' });
    }

    const blocks = await db.query<{ start_time: string | null; end_time: string | null }>(
      'SELECT start_time, end_time FROM blocked_slots WHERE block_date = ? AND (doctor_id IS NULL OR doctor_id = ?)',
      [dateStr, doctorId || ''],
    );

    const bookedQuery = doctorId
      ? `SELECT preferred_time, COUNT(*) as cnt
         FROM appointments
         WHERE preferred_date = ? AND doctor_id = ? AND status NOT IN ('Cancelado', 'Não compareceu')
         GROUP BY preferred_time`
      : `SELECT preferred_time, COUNT(*) as cnt
         FROM appointments
         WHERE preferred_date = ? AND status NOT IN ('Cancelado', 'Não compareceu')
         GROUP BY preferred_time`;
    const bookedParams = doctorId ? [dateStr, doctorId] : [dateStr];

    const bookedCounts = await db.query<{ preferred_time: string; cnt: number }>(bookedQuery, bookedParams);
    const countMap = new Map<string, number>();
    for (const b of bookedCounts) countMap.set(b.preferred_time, Number(b.cnt));

    const rawSlots = generateTimeSlots(avail.start_time, avail.end_time, Number(avail.slot_minutes));
    const availableSlots = rawSlots.map((time) => {
      const isBlocked = blocks.some((bl) => {
        if (!bl.start_time || !bl.end_time) return true;
        return time >= bl.start_time && time <= bl.end_time;
      });
      const currentCount = countMap.get(time) || 0;
      return {
        time,
        available: !isBlocked && currentCount < Number(avail.max_per_slot),
      };
    });

    return res.json({ slots: availableSlots });
  } catch (err) {
    return next(err);
  }
});

const appointmentSchema = z.object({
  patientName: z.string().trim().min(3, 'Informe seu nome completo.').max(120),
  patientPhone: z.string().trim().min(8, 'Informe um telefone válido.').max(30),
  patientEmail: z.string().trim().email('Informe um e-mail válido.').max(160),
  attendanceType: z.enum(['Exame Laboratorial', 'Consulta Médica', 'Ultrassonografia']),
  examOrSpecialty: z.string().trim().min(2).max(160),
  doctorId: z.string().trim().nullable().optional(),
  preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.'),
  preferredTime: z.string().regex(/^\d{2}:\d{2}$/, 'Horário inválido.'),
  lgpdAccepted: z.boolean().refine((v) => v === true, 'Confirme a ciência sobre o aviso de privacidade.'),
});

publicRouter.post('/appointments', bookingLimiter, async (req, res) => {
  try {
    const parsed = appointmentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados inválidos para agendamento.' });
    }
    const data = parsed.data;
    const db = getDb();

    const todayStr = new Date().toISOString().slice(0, 10);
    if (data.preferredDate < todayStr) {
      return res.status(400).json({ error: 'Selecione uma data igual ou posterior a hoje.' });
    }

    const dow = new Date(`${data.preferredDate}T12:00:00`).getDay();
    if (dow === 0) {
      return res.status(400).json({ error: 'Atendimentos regulares funcionam de segunda a sábado.' });
    }

    const holiday = await db.queryOne<{ name: string; is_closed: number }>(
      'SELECT name, is_closed FROM holidays WHERE holiday_date = ?',
      [data.preferredDate],
    );
    if (holiday && Number(holiday.is_closed) === 1) {
      return res.status(409).json({ error: `A clínica estará fechada no feriado (${holiday.name}).` });
    }

    const id = crypto.randomUUID();
    const protocolCode = `PRONT-${data.preferredDate.replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const nowSql = nowUtcSql();

    const conflictMessage = await db.transaction(async (tx) => {
      const duplicate = await tx.queryOne<{ id: string }>(
        `SELECT id FROM appointments
         WHERE preferred_date = ? AND preferred_time = ?
           AND (lower(patient_email) = lower(?) OR patient_phone = ?)
           AND status NOT IN ('Cancelado', 'Não compareceu')`,
        [data.preferredDate, data.preferredTime, data.patientEmail, data.patientPhone],
      );

      if (duplicate) {
        return 'Já existe uma solicitação ativa para este paciente no mesmo dia e horário.';
      }

      const doctorId = data.doctorId || null;
      const avail = doctorId
        ? await tx.queryOne<{ max_per_slot: number }>(
            'SELECT max_per_slot FROM availability WHERE doctor_id = ? AND day_of_week = ? AND is_active = 1',
            [doctorId, dow],
          )
        : await tx.queryOne<{ max_per_slot: number }>(
            'SELECT max_per_slot FROM availability WHERE service_type = ? AND day_of_week = ? AND is_active = 1',
            [data.attendanceType, dow],
          );

      const maxPerSlot = Number(avail?.max_per_slot ?? 2);
      const countSql = doctorId
        ? `SELECT COUNT(*) as cnt FROM appointments WHERE preferred_date = ? AND preferred_time = ? AND doctor_id = ? AND status NOT IN ('Cancelado', 'Não compareceu')`
        : `SELECT COUNT(*) as cnt FROM appointments WHERE preferred_date = ? AND preferred_time = ? AND status NOT IN ('Cancelado', 'Não compareceu')`;
      const countParams = doctorId
        ? [data.preferredDate, data.preferredTime, doctorId]
        : [data.preferredDate, data.preferredTime];

      const countRow = await tx.queryOne<{ cnt: number }>(countSql, countParams);
      if (Number(countRow?.cnt || 0) >= maxPerSlot) {
        return 'Este horário acabou de atingir a lotação máxima. Escolha outro horário disponível.';
      }

      const patientRow = await tx.queryOne<{ id: string }>('SELECT id FROM patients WHERE lower(email) = lower(?)', [
        data.patientEmail,
      ]);

      await tx.execute(
        `INSERT INTO appointments (
          id, protocol_code, patient_id, patient_name, patient_phone, patient_email,
          attendance_type, exam_or_specialty, doctor_id, preferred_date, preferred_time, status, lgpd_notice_acknowledged, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Aguardando confirmação', 1, ?, ?)`,
        [
          id,
          protocolCode,
          patientRow?.id ?? null,
          data.patientName,
          data.patientPhone,
          data.patientEmail.toLowerCase(),
          data.attendanceType,
          data.examOrSpecialty,
          doctorId,
          data.preferredDate,
          data.preferredTime,
          nowSql,
          nowSql,
        ],
      );

      await tx.execute(
        `INSERT INTO appointment_status_history (id, appointment_id, old_status, new_status, reason, created_at)
         VALUES (?, ?, NULL, 'Aguardando confirmação', 'Solicitação via site institucional', ?)`,
        [crypto.randomUUID(), id, nowSql],
      );

      return null;
    });

    if (conflictMessage) {
      return res.status(409).json({ error: conflictMessage });
    }

    await recordAuditLog({
      operationType: 'APPOINTMENT_REQUESTED',
      resource: `appointments/${protocolCode}`,
      outcome: 'SUCCESS',
      req,
    });

    return res.status(201).json({
      protocolCode,
      status: 'Aguardando confirmação',
      message: 'Solicitação de agendamento registrada com sucesso. Nossa recepção confirmará o horário.',
    });
  } catch (err) {
    console.error('Appointment error:', err);
    return res.status(500).json({ error: 'Erro ao registrar solicitação de agendamento.' });
  }
});

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(30).optional(),
  subject: z.string().trim().min(2).max(140),
  message: z.string().trim().min(5).max(2000),
  consentAccepted: z.boolean().refine((v) => v === true, 'Confirme o aviso de privacidade.'),
});

publicRouter.post('/contact', contactLimiter, async (req, res, next) => {
  try {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Preencha todos os campos corretamente.' });
    }
    const db = getDb();
    const id = crypto.randomUUID();
    await db.execute(
      `INSERT INTO contact_messages (id, name, email, phone, subject, message, consent_accepted, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        id,
        parsed.data.name,
        parsed.data.email.toLowerCase(),
        parsed.data.phone || null,
        parsed.data.subject,
        parsed.data.message,
        nowUtcSql(),
      ],
    );

    return res.status(201).json({ message: 'Mensagem enviada com sucesso. Responderemos em breve.' });
  } catch (err) {
    return next(err);
  }
});

const lgpdRequestSchema = z.object({
  requesterName: z.string().trim().min(3).max(120),
  requesterEmail: z.string().trim().email().max(160),
  requesterPhone: z.string().trim().max(30).optional(),
  requestType: z.enum([
    'Acesso aos dados',
    'Correção de dados',
    'Exclusão ou anonimização',
    'Informações sobre tratamento',
    'Revogação de consentimento',
  ]),
  details: z.string().trim().min(10).max(2000),
});

publicRouter.post('/lgpd/request', contactLimiter, async (req, res, next) => {
  try {
    const parsed = lgpdRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Verifique os campos da solicitação LGPD.' });
    }
    const db = getDb();
    const id = crypto.randomUUID();
    const protocolCode = `LGPD-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const nowSql = nowUtcSql();
    await db.execute(
      `INSERT INTO privacy_requests (id, protocol_code, requester_name, requester_email, requester_phone, request_type, details, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Recebida', ?, ?)`,
      [
        id,
        protocolCode,
        parsed.data.requesterName,
        parsed.data.requesterEmail.toLowerCase(),
        parsed.data.requesterPhone || null,
        parsed.data.requestType,
        parsed.data.details,
        nowSql,
        nowSql,
      ],
    );

    await recordAuditLog({
      operationType: 'LGPD_REQUEST_CREATED',
      resource: `privacy_requests/${protocolCode}`,
      outcome: 'SUCCESS',
      req,
    });

    return res.status(201).json({
      protocolCode,
      message: 'Solicitação registrada no canal LGPD da Prontanálises.',
    });
  } catch (err) {
    return next(err);
  }
});

publicRouter.post('/consent', async (req, res, next) => {
  try {
    const preferences = req.body?.preferences || { essential: true, analytics: false };
    const db = getDb();
    const ipHash = req.ip ? crypto.createHash('sha256').update(req.ip).digest('hex').slice(0, 16) : null;
    await db.execute(
      `INSERT INTO consent_records (id, subject_identifier, purpose, legal_basis, preferences_json, granted, ip_hash, created_at)
       VALUES (?, ?, 'Preferências de Cookies do Site', 'Art. 7º, I da LGPD (Consentimento para cookies opcionais)', ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        ipHash || 'visitante',
        JSON.stringify({ essential: true, analytics: Boolean(preferences.analytics) }),
        preferences.analytics ? 1 : 0,
        ipHash,
        nowUtcSql(),
      ],
    );
    return res.json({ saved: true });
  } catch (err) {
    return next(err);
  }
});
