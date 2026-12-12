const db = require('../lib/db');
const storage = require('../lib/storage');
const { runMigrations } = require('../lib/migrator');
const { migrateJsonToPostgres } = require('../lib/jsonMigrator');

async function main() {
  storage.ensureDirs();
  const conn = await db.checkConnection();
  console.log(`Conectado a PostgreSQL: ${conn.database} (${conn.host || 'url'})`);

  const migRes = await runMigrations();
  console.log('Migraciones SQL:', migRes);

  const jsonRes = await migrateJsonToPostgres(storage.DATA_DIR, { force: true });
  console.log('Migración de JSON -> PostgreSQL (idempotente):', jsonRes);
}

main()
  .then(async () => {
    await db.closePool();
  })
  .catch(async (err) => {
    console.error('Error en migración a PostgreSQL:', err.message);
    await db.closePool().catch(() => {});
    process.exit(1);
  });
