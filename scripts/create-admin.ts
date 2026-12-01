import '../src/server/preload.ts';
import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { closeDb, initDb, nowUtcSql } from '../src/server/db.ts';
import {
  buildOtpAuthUri,
  generateTotpSecret,
  hashPassword,
  validatePasswordStrength,
} from '../src/server/security.ts';

function getArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

async function main() {
  const db = await initDb();

  const existingSuper = await db.queryOne<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.slug = 'superadmin'",
  );
  if (Number(existingSuper?.cnt || 0) > 0) {
    console.error('Já existe um Superadministrador configurado no banco de dados. Operação cancelada.');
    await closeDb();
    process.exit(1);
  }

  let fullName = getArg('name') || process.env.ADMIN_NAME || '';
  let email = getArg('email') || process.env.ADMIN_EMAIL || '';
  let password = getArg('password') || process.env.ADMIN_PASSWORD || '';

  if (!fullName || !email || !password) {
    const rl = readline.createInterface({ input, output });
    try {
      if (!fullName) fullName = (await rl.question('Nome completo do Superadministrador: ')).trim();
      if (!email) email = (await rl.question('E-mail do Superadministrador: ')).trim();
      if (!password) password = (await rl.question('Senha forte (min 10 chars, maiúscula, minúscula, número, símbolo): ')).trim();
    } finally {
      rl.close();
    }
  }

  const strengthErr = validatePasswordStrength(password);
  if (strengthErr) {
    console.error(`Senha rejeitada: ${strengthErr}`);
    await closeDb();
    process.exit(1);
  }

  const normalizedEmail = email.toLowerCase();
  const userId = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  const mfaSecret = generateTotpSecret();
  const nowSql = nowUtcSql();

  await db.transaction(async (tx) => {
    await tx.execute(
      `INSERT INTO users (id, email, password_hash, is_active, email_verified, mfa_enabled, mfa_secret, created_at, updated_at)
       VALUES (?, ?, ?, 1, 1, 1, ?, ?, ?)`,
      [userId, normalizedEmail, passwordHash, mfaSecret, nowSql, nowSql],
    );
    await tx.execute('INSERT INTO profiles (user_id, full_name, updated_at) VALUES (?, ?, ?)', [
      userId,
      fullName,
      nowSql,
    ]);
    await tx.execute("INSERT INTO user_roles (user_id, role_id, assigned_by, assigned_at) VALUES (?, 'role-superadmin', ?, ?)", [
      userId,
      userId,
      nowSql,
    ]);
  });

  await db.upsertSetting('admin_bootstrap_completed', '1');
  await db.upsertSetting('admin_bootstrap_used_at', nowSql);
  await db.execute(
    'INSERT INTO audit_logs (id, user_id, user_email, operation_type, resource, outcome, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [crypto.randomUUID(), userId, normalizedEmail, 'ADMIN_CREATED_CLI', 'users', 'SUCCESS', nowSql],
  );

  console.log('\nSuperadministrador criado com sucesso e rota pública /bootstrap-admin desativada (HTTP 410).');
  console.log(`E-mail: ${normalizedEmail}`);
  console.log(`Segredo TOTP (MFA): ${mfaSecret}`);
  console.log(`URI para aplicativo autenticador: ${buildOtpAuthUri(normalizedEmail, mfaSecret)}`);

  await closeDb();
}

main().catch(async (err) => {
  console.error('Erro ao criar administrador:', err);
  await closeDb().catch(() => {});
  process.exit(1);
});
