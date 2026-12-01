import crypto from 'node:crypto';
import fs from 'node:fs';
import { Router } from 'express';
import { z } from 'zod';
import { CLINICAL_STORAGE_DIR, getDb, nowUtcSql, parseUtcDateMs, toUtcSql } from '../db.ts';
import { AuthedRequest, recordAuditLog, requireAuth } from '../auth.ts';
import { decryptBuffer, generateRandomToken, hashToken, isClinicalModuleEnabled, resolveSafePath } from '../security.ts';

export const patientRouter = Router();

async function getAccessiblePatientIds(userId: string): Promise<string[]> {
  const db = getDb();
  const self = await db.queryOne<{ id: string }>('SELECT id FROM patients WHERE user_id = ?', [userId]);
  if (!self) return [];
  const dependents = await db.query<{ dependent_patient_id: string }>(
    `SELECT dependent_patient_id
     FROM authorized_dependents
     WHERE guardian_patient_id = ? AND is_active = 1 AND validated_at IS NOT NULL`,
    [self.id],
  );
  return [self.id, ...dependents.map((d) => d.dependent_patient_id)];
}

patientRouter.get('/dashboard', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const userId = req.auth!.userId;
    const profile = await db.queryOne(
      `SELECT u.email, u.cpf, u.mfa_enabled, u.email_verified, u.phone_verified,
              p.full_name, p.phone, p.birth_date, p.address, p.city, p.state, p.postal_code
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ?`,
      [userId],
    );

    const patient = await db.queryOne<{ id: string; identity_validated: number }>(
      'SELECT * FROM patients WHERE user_id = ?',
      [userId],
    );
    const patientIds = await getAccessiblePatientIds(userId);
    const placeholders = patientIds.length > 0 ? patientIds.map(() => '?').join(',') : null;

    const appointments = await db.query(
      `SELECT a.*, d.full_name as doctor_name
       FROM appointments a
       LEFT JOIN doctors d ON d.id = a.doctor_id
       WHERE lower(a.patient_email) = lower(?) ${placeholders ? `OR a.patient_id IN (${placeholders})` : ''}
       ORDER BY a.preferred_date DESC, a.preferred_time DESC`,
      [req.auth!.email, ...patientIds],
    );

    const settingsModeRow = await db.queryOne<{ value: string }>(
      "SELECT `value` FROM site_settings WHERE `key` = 'results_mode'",
    );
    const clinicalModuleEnabled = isClinicalModuleEnabled();
    const resultsMode = clinicalModuleEnabled && settingsModeRow?.value === 'internal' ? 'internal' : 'external';

    let examOrders: Array<Record<string, unknown>> = [];
    if (placeholders) {
      examOrders = await db.query<Record<string, unknown>>(
        `SELECT o.id, o.protocol_number, o.exam_name, o.requested_at, o.collected_at, o.estimated_delivery_at, o.status as order_status,
                r.id as result_id, r.status as result_status, r.released_at, r.validated_at,
                rd.id as document_id, rd.original_filename, rd.file_size, rd.version_number,
                p.full_name as patient_name
         FROM exam_orders o
         JOIN patients p ON p.id = o.patient_id
         LEFT JOIN exam_results r ON r.exam_order_id = o.id
         LEFT JOIN result_documents rd ON rd.exam_result_id = r.id
           AND rd.version_number = (SELECT MAX(rd2.version_number) FROM result_documents rd2 WHERE rd2.exam_result_id = r.id)
         WHERE o.patient_id IN (${placeholders})
         ORDER BY o.requested_at DESC`,
        patientIds,
      );
    }

    const notifications = await db.query(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20',
      [userId],
    );

    const lgpdRequests = await db.query(
      'SELECT * FROM privacy_requests WHERE lower(requester_email) = lower(?) ORDER BY created_at DESC',
      [req.auth!.email],
    );

    const dependents = patient
      ? await db.query(
          `SELECT ad.id, ad.relationship, ad.validated_at, p.full_name
           FROM authorized_dependents ad
           JOIN patients p ON p.id = ad.dependent_patient_id
           WHERE ad.guardian_patient_id = ? AND ad.is_active = 1`,
          [patient.id],
        )
      : [];

    return res.json({
      profile,
      patient,
      dependents,
      appointments,
      examOrders,
      notifications,
      lgpdRequests,
      resultsMode,
      clinicalModuleEnabled,
    });
  } catch (err) {
    return next(err);
  }
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  phone: z.string().trim().max(30).optional(),
  birthDate: z.string().trim().max(20).optional(),
  address: z.string().trim().max(200).optional(),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(40).optional(),
  postalCode: z.string().trim().max(15).optional(),
});

patientRouter.put('/profile', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Dados cadastrais inválidos.' });
    const db = getDb();
    const d = parsed.data;
    const nowSql = nowUtcSql();

    await db.execute(
      `UPDATE profiles
       SET full_name = ?, phone = ?, birth_date = ?, address = ?, city = ?, state = ?, postal_code = ?, updated_at = ?
       WHERE user_id = ?`,
      [
        d.fullName,
        d.phone || null,
        d.birthDate || null,
        d.address || null,
        d.city || null,
        d.state || null,
        d.postalCode || null,
        nowSql,
        req.auth!.userId,
      ],
    );

    await db.execute('UPDATE patients SET full_name = ?, phone = ?, birth_date = ?, updated_at = ? WHERE user_id = ?', [
      d.fullName,
      d.phone || null,
      d.birthDate || null,
      nowSql,
      req.auth!.userId,
    ]);

    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'PATIENT_PROFILE_UPDATED',
      resource: 'profiles',
      outcome: 'SUCCESS',
      req,
    });

    return res.json({ updated: true });
  } catch (err) {
    return next(err);
  }
});

patientRouter.post('/appointments/:id/cancel', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const patientIds = await getAccessiblePatientIds(req.auth!.userId);
    const appt = await db.queryOne<{ id: string; patient_id: string | null; patient_email: string; status: string }>(
      'SELECT * FROM appointments WHERE id = ?',
      [req.params.id],
    );

    if (!appt) return res.status(404).json({ error: 'Agendamento não encontrado.' });

    const ownsByPatient = appt.patient_id && patientIds.includes(appt.patient_id);
    const ownsByEmail = appt.patient_email.toLowerCase() === req.auth!.email.toLowerCase();
    if (!ownsByPatient && !ownsByEmail) {
      await recordAuditLog({
        userId: req.auth!.userId,
        userEmail: req.auth!.email,
        operationType: 'IDOR_BLOCKED',
        resource: `appointments/${req.params.id}`,
        outcome: 'DENIED',
        req,
      });
      return res.status(403).json({ error: 'Acesso negado.' });
    }

    if (appt.status === 'Atendimento realizado' || appt.status === 'Cancelado') {
      return res.status(400).json({ error: 'Este agendamento não pode mais ser cancelado.' });
    }

    const nowSql = nowUtcSql();
    await db.execute("UPDATE appointments SET status = 'Cancelado', updated_at = ? WHERE id = ?", [nowSql, appt.id]);
    await db.execute(
      `INSERT INTO appointment_status_history (id, appointment_id, old_status, new_status, changed_by, reason, created_at)
       VALUES (?, ?, ?, 'Cancelado', ?, 'Cancelado pelo paciente no portal', ?)`,
      [crypto.randomUUID(), appt.id, appt.status, req.auth!.userId, nowSql],
    );

    return res.json({ cancelled: true });
  } catch (err) {
    return next(err);
  }
});

patientRouter.post('/results/:documentId/download-token', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    if (!isClinicalModuleEnabled()) {
      return res.status(403).json({
        error: 'Módulo interno de resultados desativado por política clínica (CLINICAL_MODULE_ENABLED=false). Utilize o portal oficial de resultados.',
      });
    }
    const db = getDb();
    const modeRow = await db.queryOne<{ value: string }>(
      "SELECT `value` FROM site_settings WHERE `key` = 'results_mode'",
    );
    if (modeRow?.value !== 'internal') {
      return res.status(403).json({
        error: 'O módulo próprio de resultados ainda está em validação técnica. Utilize o portal oficial de resultados.',
      });
    }

    const docRow = await db.queryOne<{ id: string; status: string; patient_id: string }>(
      `SELECT rd.id, r.status, r.patient_id
       FROM result_documents rd
       JOIN exam_results r ON r.id = rd.exam_result_id
       WHERE rd.id = ?`,
      [req.params.documentId],
    );

    if (!docRow) return res.status(404).json({ error: 'Documento não encontrado.' });

    const patientIds = await getAccessiblePatientIds(req.auth!.userId);
    if (!patientIds.includes(docRow.patient_id)) {
      await recordAuditLog({
        userId: req.auth!.userId,
        userEmail: req.auth!.email,
        operationType: 'IDOR_RESULT_BLOCKED',
        resource: `result_documents/${req.params.documentId}`,
        outcome: 'DENIED',
        req,
      });
      return res.status(403).json({ error: 'Você não tem permissão para acessar este laudo.' });
    }

    if (docRow.status !== 'Disponível' && docRow.status !== 'Retificado') {
      return res.status(403).json({ error: 'Este laudo ainda aguarda validação técnica para liberação.' });
    }

    const rawToken = generateRandomToken(32);
    const expiresAt = toUtcSql(new Date(Date.now() + 120 * 1000));
    await db.execute(
      `INSERT INTO signed_download_tokens (token_hash, result_document_id, user_id, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [hashToken(rawToken), docRow.id, req.auth!.userId, expiresAt, nowUtcSql()],
    );

    return res.json({
      downloadUrl: `/api/patient/results/download/${rawToken}`,
      expiresInSeconds: 120,
    });
  } catch (err) {
    return next(err);
  }
});

patientRouter.get('/results/download/:token', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    if (!isClinicalModuleEnabled()) {
      return res.status(403).json({
        error: 'Módulo interno de resultados desativado por política clínica (CLINICAL_MODULE_ENABLED=false).',
      });
    }
    const db = getDb();
    const modeRow = await db.queryOne<{ value: string }>(
      "SELECT `value` FROM site_settings WHERE `key` = 'results_mode'",
    );
    if (modeRow?.value !== 'internal') {
      return res.status(403).json({ error: 'Modo interno desativado.' });
    }
    const tokenHash = hashToken(String(req.params.token || ''));
    const tokenRow = await db.queryOne<{
      token_hash: string;
      result_document_id: string;
      user_id: string;
      expires_at: string;
      used_at: string | null;
      storage_key: string;
      original_filename: string;
      mime_type: string;
      patient_id: string;
    }>(
      `SELECT sdt.*, rd.storage_key, rd.original_filename, rd.mime_type, r.patient_id
       FROM signed_download_tokens sdt
       JOIN result_documents rd ON rd.id = sdt.result_document_id
       JOIN exam_results r ON r.id = rd.exam_result_id
       WHERE sdt.token_hash = ?`,
      [tokenHash],
    );

    const expMs = parseUtcDateMs(tokenRow?.expires_at);
    if (!tokenRow || tokenRow.used_at || Number.isNaN(expMs) || expMs <= Date.now()) {
      return res.status(403).json({ error: 'Link temporário inválido ou expirado.' });
    }

    if (tokenRow.user_id !== req.auth!.userId) {
      await recordAuditLog({
        userId: req.auth!.userId,
        userEmail: req.auth!.email,
        operationType: 'RESULT_TOKEN_HIJACK_BLOCKED',
        resource: `result_documents/${tokenRow.result_document_id}`,
        outcome: 'DENIED',
        req,
      });
      return res.status(403).json({ error: 'Acesso negado a este documento.' });
    }

    const filePath = resolveSafePath(CLINICAL_STORAGE_DIR, tokenRow.storage_key);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Arquivo do laudo não localizado no armazenamento protegido.' });
    }

    const encrypted = fs.readFileSync(filePath);
    const plainPdf = decryptBuffer(encrypted);

    await db.execute('UPDATE signed_download_tokens SET used_at = ? WHERE token_hash = ?', [nowUtcSql(), tokenHash]);
    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      operationType: 'RESULT_DOWNLOADED',
      resource: `result_documents/${tokenRow.result_document_id}`,
      outcome: 'SUCCESS',
      req,
    });

    res.setHeader('Content-Type', tokenRow.mime_type || 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${tokenRow.original_filename.replace(/"/g, '')}"`);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    return res.send(plainPdf);
  } catch (err) {
    return next(err);
  }
});

patientRouter.post('/notifications/:id/read', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    await db.execute('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [
      req.params.id,
      req.auth!.userId,
    ]);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});
