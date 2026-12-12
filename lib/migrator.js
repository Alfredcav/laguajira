const fs = require('node:fs');
const path = require('node:path');
const db = require('./db');

const MIGRATIONS_DIR = path.resolve(__dirname, '..', 'migrations');

/**
 * Ejecuta en orden las migraciones SQL versionadas (*.sql) de forma idempotente.
 */
async function runMigrations(migrationsDir = MIGRATIONS_DIR) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  if (!fs.existsSync(migrationsDir)) {
    return { applied: [], total: 0 };
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  const appliedRes = await db.query('SELECT version FROM schema_migrations');
  const alreadyApplied = new Set(appliedRes.rows.map((r) => r.version));
  const newlyApplied = [];

  for (const file of files) {
    if (alreadyApplied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await db.withTransaction(async (client) => {
      const checkRes = await client.query(
        'SELECT 1 FROM schema_migrations WHERE version = $1',
        [file]
      );
      if (checkRes.rowCount > 0) return;

      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING',
        [file]
      );
    });
    newlyApplied.push(file);
  }

  return {
    applied: newlyApplied,
    total: files.length
  };
}

module.exports = {
  MIGRATIONS_DIR,
  runMigrations
};
