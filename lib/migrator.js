const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const db = require('./db');

const MIGRATIONS_DIR = path.resolve(__dirname, '..', 'migrations');
const MIGRATION_LOCK_KEY = 84192031;

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function listMigrationFiles(migrationsDir = MIGRATIONS_DIR) {
  if (!fs.existsSync(migrationsDir)) return [];
  return fs
    .readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));
}

async function ensureMigrationsTable(runner = db) {
  await runner.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      checksum TEXT NOT NULL DEFAULT ''
    )
  `);
  await runner.query(`
    ALTER TABLE schema_migrations
      ADD COLUMN IF NOT EXISTS checksum TEXT NOT NULL DEFAULT ''
  `);
}

/**
 * Consulta en modo de solo lectura el estado de migraciones (aplicadas vs pendientes).
 */
async function getMigrationStatus(migrationsDir = MIGRATIONS_DIR) {
  const files = listMigrationFiles(migrationsDir);
  let appliedRows = [];
  try {
    const res = await db.query(
      'SELECT version, applied_at, COALESCE(checksum, \'\') AS checksum FROM schema_migrations ORDER BY version ASC'
    );
    appliedRows = res.rows;
  } catch (err) {
    // Si la tabla aún no existe en una base nueva (42P01) o falta columna checksum (42703)
    if (err && err.code === '42703') {
      const res = await db.query(
        'SELECT version, applied_at FROM schema_migrations ORDER BY version ASC'
      );
      appliedRows = res.rows.map((r) => ({ ...r, checksum: '' }));
    } else if (!err || err.code !== '42P01') {
      throw err;
    }
  }

  const appliedMap = new Map(appliedRows.map((r) => [r.version, r]));
  const applied = [];
  const pending = [];

  for (const file of files) {
    const existing = appliedMap.get(file);
    if (existing) {
      applied.push({
        version: file,
        appliedAt: existing.applied_at,
        checksum: existing.checksum || ''
      });
    } else {
      pending.push(file);
    }
  }

  return {
    total: files.length,
    applied,
    pending
  };
}

/**
 * Ejecuta en orden las migraciones SQL versionadas (*.sql) de forma transaccional,
 * idempotente y segura bajo concurrencia mediante pg_advisory_xact_lock.
 */
async function runMigrations(migrationsDir = MIGRATIONS_DIR) {
  await db.withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_KEY]);
    await ensureMigrationsTable(client);
  });

  const files = listMigrationFiles(migrationsDir);
  if (files.length === 0) {
    return { applied: [], total: 0, alreadyAppliedCount: 0 };
  }

  const appliedRes = await db.query('SELECT version FROM schema_migrations');
  const alreadyApplied = new Set(appliedRes.rows.map((r) => r.version));
  const newlyApplied = [];

  for (const file of files) {
    if (alreadyApplied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const checksum = sha256(sql);
    let wasAppliedNow = false;

    await db.withTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_KEY]);
      const checkRes = await client.query(
        'SELECT 1 FROM schema_migrations WHERE version = $1',
        [file]
      );
      if (checkRes.rowCount > 0) return;

      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2) ON CONFLICT (version) DO NOTHING',
        [file, checksum]
      );
      wasAppliedNow = true;
    });

    if (wasAppliedNow) {
      newlyApplied.push(file);
    }
  }

  return {
    applied: newlyApplied,
    total: files.length,
    alreadyAppliedCount: alreadyApplied.size
  };
}

module.exports = {
  MIGRATIONS_DIR,
  MIGRATION_LOCK_KEY,
  listMigrationFiles,
  getMigrationStatus,
  runMigrations
};
