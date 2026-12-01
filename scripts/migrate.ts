import '../src/server/preload.ts';
import { closeDb, getDbDriver, initDb } from '../src/server/db.ts';

async function main() {
  console.log(`Iniciando migração do banco de dados (driver detectado: ${getDbDriver()})...`);
  const db = await initDb();
  const migrations = await db.query<{ version: string; applied_at: string }>(
    'SELECT version, applied_at FROM schema_migrations ORDER BY version ASC',
  );
  console.log('Migrações aplicadas:');
  for (const m of migrations) {
    console.log(`  - ${m.version} (${m.applied_at})`);
  }
  const settings = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM site_settings');
  console.log(`Configurações institucionais registradas: ${settings?.cnt ?? 0}`);
  await closeDb();
  console.log('Migração concluída com sucesso.');
}

main().catch(async (err) => {
  console.error('Erro ao executar migração:', err);
  await closeDb().catch(() => {});
  process.exit(1);
});
