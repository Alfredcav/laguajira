const db = require('../lib/db');
const { getMigrationStatus, runMigrations } = require('../lib/migrator');

const statusOnly = process.argv.includes('--status');

async function main() {
  const conn = await db.checkConnection();
  console.log(
    `[db:migrate] Conectado a PostgreSQL: ${conn.database} (${conn.host || 'url'}:${conn.port || 5432})`
  );

  if (statusOnly) {
    const status = await getMigrationStatus();
    console.log(
      `[db:migrate] Total: ${status.total} | Aplicadas: ${status.applied.length} | Pendientes: ${status.pending.length}`
    );
    if (status.pending.length > 0) {
      console.log('[db:migrate] Pendientes:');
      for (const file of status.pending) {
        console.log(`  - ${file}`);
      }
    } else {
      console.log('[db:migrate] Base de datos al día (sin migraciones pendientes).');
    }
    return;
  }

  const result = await runMigrations();
  if (result.applied.length > 0) {
    console.log(
      `[db:migrate] Aplicadas ${result.applied.length} migración(es) nueva(s) de ${result.total}:`
    );
    for (const file of result.applied) {
      console.log(`  + ${file}`);
    }
  } else {
    console.log(
      `[db:migrate] Sin cambios: las ${result.total} migraciones ya estaban aplicadas.`
    );
  }
}

main()
  .then(async () => {
    await db.closePool();
  })
  .catch(async (err) => {
    console.error('[db:migrate] ERROR al ejecutar migraciones:', err.message);
    await db.closePool().catch(() => {});
    process.exit(1);
  });
