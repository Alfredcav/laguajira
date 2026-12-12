/**
 * Protección estricta de aislamiento para pruebas de integración PostgreSQL.
 *
 * Garantiza que las pruebas de integración:
 *  - Nunca carguen `.env` del proyecto (desarrollo/producción).
 *  - Nunca se ejecuten con NODE_ENV=production.
 *  - Solo puedan conectarse a 127.0.0.1 o localhost.
 *  - Solo puedan utilizar la base de datos `guajira_tpv_test`.
 *  - Solo puedan autenticarse con los usuarios `postgres` o `guajira_test`.
 *  - No puedan eludir estas reglas mediante `DATABASE_URL`.
 */

const ALLOWED_TEST_HOSTS = new Set(['127.0.0.1', 'localhost']);
const REQUIRED_TEST_DATABASE = 'guajira_tpv_test';
const ALLOWED_TEST_USERS = new Set(['postgres', 'guajira_test']);
const FORBIDDEN_URL_QUERY_PARAMS = new Set([
  'host',
  'hostaddr',
  'dbname',
  'database',
  'user',
  'port'
]);

function prepareIsolatedPgTestEnv(env = process.env) {
  env.TPV_DISABLE_DOTENV = '1';
}

function parseDatabaseUrlStrict(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!/^postgres(?:ql)?:\/\//i.test(trimmed)) {
    throw new Error(
      'PROTECCIÓN DE PRUEBAS: DATABASE_URL tiene un formato no permitido. Debe ser una URL postgresql:// apuntando a guajira_test@127.0.0.1:5432/guajira_tpv_test (o elimina DATABASE_URL y usa variables PG*).'
    );
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      'PROTECCIÓN DE PRUEBAS: DATABASE_URL no es una URL válida. Abortando antes de conectar.'
    );
  }

  for (const key of parsed.searchParams.keys()) {
    if (FORBIDDEN_URL_QUERY_PARAMS.has(String(key).toLowerCase())) {
      throw new Error(
        `PROTECCIÓN DE PRUEBAS: DATABASE_URL contiene un parámetro de conexión no permitido ("${key}"). Abortando antes de conectar.`
      );
    }
  }

  let user = '';
  let password = '';
  let database = '';
  try {
    user = decodeURIComponent(parsed.username || '').trim();
    password = decodeURIComponent(parsed.password || '');
    database = decodeURIComponent((parsed.pathname || '').replace(/^\/+/, '')).trim();
  } catch {
    throw new Error(
      'PROTECCIÓN DE PRUEBAS: DATABASE_URL contiene caracteres codificados inválidos. Abortando antes de conectar.'
    );
  }

  const host = String(parsed.hostname || '').trim().toLowerCase();
  const port = parsed.port ? Number(parsed.port) : 5432;

  return {
    source: 'DATABASE_URL',
    host,
    port: Number.isInteger(port) && port > 0 ? port : 5432,
    database,
    user,
    hasPassword: password.length > 0
  };
}

function resolveEffectiveTestTarget(env = process.env) {
  const dbUrl = String(env.DATABASE_URL || '').trim();
  if (dbUrl) {
    return parseDatabaseUrlStrict(dbUrl);
  }

  const host = String(env.PGHOST || '127.0.0.1').trim().toLowerCase();
  const portRaw = Number(env.PGPORT || 5432);
  const port = Number.isInteger(portRaw) && portRaw > 0 ? portRaw : 5432;
  const database = String(env.PGDATABASE || 'guajira_tpv').trim();
  const user = String(env.PGUSER || 'postgres').trim();
  const hasPassword = String(env.PGPASSWORD || '').length > 0;

  return {
    source: 'PG*',
    host,
    port,
    database,
    user,
    hasPassword
  };
}

function assertIsolatedPgTestEnv(env = process.env) {
  const nodeEnv = String(env.NODE_ENV || '').trim().toLowerCase();
  if (nodeEnv === 'production') {
    throw new Error(
      'PROTECCIÓN DE PRUEBAS: NODE_ENV=production está prohibido para pruebas de integración PostgreSQL. Abortando antes de conectar.'
    );
  }

  const target = resolveEffectiveTestTarget(env);
  const violations = [];

  if (!ALLOWED_TEST_HOSTS.has(target.host)) {
    violations.push(
      `host "${target.host || '(vacío)'}" no permitido (solo 127.0.0.1 o localhost)`
    );
  }

  if (target.database !== REQUIRED_TEST_DATABASE) {
    violations.push(
      `base de datos "${target.database || '(vacía)'}" no permitida (debe ser exclusivamente "${REQUIRED_TEST_DATABASE}")`
    );
  }

  if (!ALLOWED_TEST_USERS.has(target.user)) {
    violations.push(
      `usuario "${target.user || '(vacío)'}" no permitido (solo "postgres" o "guajira_test")`
    );
  }

  if (!target.hasPassword) {
    violations.push('falta contraseña (PGPASSWORD o contraseña en DATABASE_URL)');
  }

  if (violations.length > 0) {
    throw new Error(
      `PROTECCIÓN DE PRUEBAS: conexión bloqueada antes de iniciar PostgreSQL (origen: ${target.source}). ` +
        `Motivos: ${violations.join('; ')}. ` +
        `Configura PGHOST=127.0.0.1, PGDATABASE=${REQUIRED_TEST_DATABASE}, PGUSER=postgres (o guajira_test) y PGPASSWORD (sin DATABASE_URL apuntando a otra base).`
    );
  }

  return {
    source: target.source,
    host: target.host,
    port: target.port,
    database: target.database,
    user: target.user
  };
}

module.exports = {
  ALLOWED_TEST_HOSTS,
  REQUIRED_TEST_DATABASE,
  ALLOWED_TEST_USERS,
  prepareIsolatedPgTestEnv,
  parseDatabaseUrlStrict,
  resolveEffectiveTestTarget,
  assertIsolatedPgTestEnv
};
