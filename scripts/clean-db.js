/**
 * ============================================================================
 * ADVERTENCIA — HERRAMIENTA DESTRUCTIVA EXCLUSIVA DE DESARROLLO
 * ============================================================================
 * Este script ejecuta `TRUNCATE ... CASCADE` y ELIMINA PERMANENTEMENTE todos
 * los registros transaccionales (ventas, artículos vendidos, turnos,
 * solicitudes de inicio/cierre de turno y movimientos de inventario),
 * conservando únicamente `users`, `products`, `categories`, `config` y
 * `schema_migrations`.
 *
 * NUNCA EJECUTAR EN PRODUCCIÓN (ni en Render ni en Hostinger).
 *
 * Uso controlado en desarrollo:
 *   1. Configurar conexión a una base de datos de desarrollo (.env o entorno).
 *   2. Confirmar explícitamente pasando `--confirm-dev-clean` (o la variable
 *      `CONFIRM_DEV_DB_CLEAN=YES`):
 *        npm run db:clean -- --confirm-dev-clean
 * ============================================================================
 */
const db = require('../lib/db');

const TABLES_TO_CLEAN = [
  'sale_items',
  'sales',
  'shifts',
  'shift_requests',
  'shift_close_requests',
  'inventory_movements'
];

const TABLES_PRESERVED = ['users', 'products', 'categories'];

async function countRows(client, tableName) {
  const res = await client.query(`SELECT COUNT(*)::int AS total FROM ${tableName}`);
  return res.rows[0]?.total ?? 0;
}

async function main() {
  const nodeEnv = String(process.env.NODE_ENV || '').trim().toLowerCase();
  if (nodeEnv === 'production') {
    console.error(
      'BLOQUEADO: scripts/clean-db.js es una herramienta destructiva de desarrollo y nunca debe ejecutarse con NODE_ENV=production.'
    );
    process.exit(1);
  }

  const confirmedByArg = process.argv.includes('--confirm-dev-clean');
  const confirmedByEnv = String(process.env.CONFIRM_DEV_DB_CLEAN || '').trim() === 'YES';
  if (!confirmedByArg && !confirmedByEnv) {
    console.error(
      'ADVERTENCIA: Este script eliminará permanentemente ventas, turnos, solicitudes y movimientos de inventario.\n' +
        'Es una herramienta exclusiva de desarrollo y nunca debe usarse en producción.\n' +
        'Para ejecutarla de forma intencional en desarrollo, añade la confirmación explícita:\n' +
        '  npm run db:clean -- --confirm-dev-clean'
    );
    process.exit(1);
  }

  const cfg = db.getDbConfig();
  if (!cfg.hasPassword) {
    console.error(
      'No se encontró PGPASSWORD ni DATABASE_URL en el entorno ni en .env.\n' +
        'Configura tu archivo .env local o las variables de conexión antes de ejecutar este script.'
    );
    process.exit(1);
  }

  await db.withTransaction(async (client) => {
    const existingRes = await client.query(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = current_schema()`
    );
    const existingSet = new Set(existingRes.rows.map((r) => r.table_name));
    const toClean = TABLES_TO_CLEAN.filter((t) => existingSet.has(t));

    console.log(`Base de datos: ${cfg.database} (${cfg.host}:${cfg.port || 5432}, esquema: ${cfg.schema})`);
    console.log('');
    console.log('Tablas que se limpiarán:');
    for (const table of toClean) {
      const before = await countRows(client, table);
      console.log(`  - ${table}: ${before} registros`);
    }

    if (toClean.length > 0) {
      await client.query(`TRUNCATE TABLE ${toClean.join(', ')} RESTART IDENTITY CASCADE`);
    }

    if (existingSet.has('config')) {
      await client.query('UPDATE config SET next_ticket_number = 1, updated_at = NOW() WHERE id = 1');
    }

    console.log('');
    console.log('Limpieza completada. Registros conservados:');
    for (const table of TABLES_PRESERVED) {
      if (!existingSet.has(table)) continue;
      const kept = await countRows(client, table);
      console.log(`  ✓ ${table}: ${kept} registros`);
    }
    console.log('  ✓ config: conservada (numeración de tickets reiniciada a 1)');
  });
}

main()
  .catch((err) => {
    console.error('Error limpiando la base de datos:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.closePool();
  });
