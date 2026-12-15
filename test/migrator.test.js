const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const db = require('../lib/db');
const migrator = require('../lib/migrator');

test('runMigrations aplica migraciones en orden con advisory lock, checksum e idempotencia', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'guajira-mig-'));
  fs.writeFileSync(path.join(tmpDir, '001_first.sql'), 'CREATE TABLE demo_a (id TEXT);\n', 'utf8');
  fs.writeFileSync(path.join(tmpDir, '002_second.sql'), 'CREATE TABLE demo_b (id TEXT);\n', 'utf8');

  const applied = new Map();
  let lockCalls = 0;

  const execSql = async (sql, params = []) => {
    const s = String(sql).trim();
    if (s.includes('pg_advisory_xact_lock')) {
      lockCalls += 1;
      return { rowCount: 1, rows: [{}] };
    }
    if (s.startsWith('CREATE TABLE IF NOT EXISTS schema_migrations') || s.startsWith('ALTER TABLE schema_migrations')) {
      return { rowCount: 0, rows: [] };
    }
    if (s === 'SELECT version FROM schema_migrations') {
      return {
        rowCount: applied.size,
        rows: Array.from(applied.keys()).map((version) => ({ version }))
      };
    }
    if (s.includes('SELECT version, applied_at') && s.includes('FROM schema_migrations')) {
      return {
        rowCount: applied.size,
        rows: Array.from(applied.entries()).map(([version, entry]) => ({
          version,
          applied_at: entry.applied_at,
          checksum: entry.checksum
        }))
      };
    }
    if (s === 'SELECT 1 FROM schema_migrations WHERE version = $1') {
      return applied.has(params[0]) ? { rowCount: 1, rows: [{ '?column?': 1 }] } : { rowCount: 0, rows: [] };
    }
    if (s.startsWith('INSERT INTO schema_migrations')) {
      applied.set(params[0], { applied_at: new Date().toISOString(), checksum: params[1] });
      return { rowCount: 1, rows: [] };
    }
    if (s.startsWith('CREATE TABLE demo_')) {
      return { rowCount: 0, rows: [] };
    }
    throw new Error(`SQL inesperado en migrator test: ${s}`);
  };

  t.mock.method(db, 'query', execSql);
  t.mock.method(db, 'withTransaction', async (fn) => fn({ query: execSql }));

  try {
    const statusBefore = await migrator.getMigrationStatus(tmpDir);
    assert.equal(statusBefore.total, 2);
    assert.equal(statusBefore.applied.length, 0);
    assert.deepEqual(statusBefore.pending, ['001_first.sql', '002_second.sql']);

    const firstRun = await migrator.runMigrations(tmpDir);
    assert.deepEqual(firstRun.applied, ['001_first.sql', '002_second.sql']);
    assert.equal(firstRun.total, 2);
    assert.ok(lockCalls >= 3, 'Debe adquirir pg_advisory_xact_lock en creación y por cada migración');
    assert.equal(applied.get('001_first.sql').checksum.length, 64);

    // Segunda ejecución: totalmente idempotente
    const secondRun = await migrator.runMigrations(tmpDir);
    assert.deepEqual(secondRun.applied, []);
    assert.equal(secondRun.alreadyAppliedCount, 2);

    const statusAfter = await migrator.getMigrationStatus(tmpDir);
    assert.equal(statusAfter.applied.length, 2);
    assert.deepEqual(statusAfter.pending, []);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
