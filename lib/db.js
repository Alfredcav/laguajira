const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

const ROOT_ENV_PATH = path.resolve(__dirname, '..', '.env');
if (
  process.env.TPV_DISABLE_DOTENV !== '1' &&
  typeof process.loadEnvFile === 'function' &&
  fs.existsSync(ROOT_ENV_PATH)
) {
  try {
    process.loadEnvFile(ROOT_ENV_PATH);
  } catch {
    // Ignorar si .env no es legible
  }
}

const CLIENT_ERR_BOUND = Symbol('pg_client_err_bound');
const CLIENT_BROKEN = Symbol('pg_client_broken');

const NETWORK_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ECONNABORTED',
  'ENOTFOUND',
  'ERR_SOCKET_CLOSED'
]);

const PG_CONNECTION_ERROR_CODES = new Set(['57P01', '57P02', '57P03']);
const PG_TRANSIENT_RETRY_CODES = new Set(['40001', '40P01']);

const BUSINESS_ERROR_CODES = new Set([
  'PRODUCT_VERSION_CONFLICT',
  'PRODUCT_VERSION_REQUIRED',
  'SHIFT_ACTIVE',
  'SHIFT_REQUIRED',
  'INSUFFICIENT_STOCK'
]);

let poolInstance = null;

const statusListeners = new Set();

const connectionState = {
  connected: null,
  status: 'unknown', // 'unknown' | 'connected' | 'disconnected'
  consecutiveFailures: 0,
  lastConnectedAt: null,
  lastErrorAt: null,
  lastCheckedAt: null,
  lastError: null
};

function parsePositiveInt(raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

function parseNonNegativeInt(raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

function resolveSchemaName() {
  const raw = String(process.env.PGSCHEMA || '').trim();
  if (!raw) return null;
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(raw)) {
    throw new Error(`Nombre de esquema PostgreSQL no válido: ${raw}`);
  }
  return raw;
}

function extractErrorCodes(err) {
  const codes = [];
  if (!err || typeof err !== 'object') return codes;
  if (err.code) codes.push(String(err.code).trim().toUpperCase());
  if (err.cause?.code) codes.push(String(err.cause.code).trim().toUpperCase());
  if (Array.isArray(err.errors)) {
    for (const nested of err.errors) {
      if (nested?.code) codes.push(String(nested.code).trim().toUpperCase());
    }
  }
  return codes;
}

/**
 * Clasifica errores de PostgreSQL y de red diferenciando fallos de conexión,
 * errores transitorios reintentables y errores de negocio/validación.
 */
function classifyPgError(err) {
  if (!err || typeof err !== 'object') {
    return {
      category: 'unknown',
      isConnectionError: false,
      isSocketBroken: false,
      isRetryableSafe: false,
      isBusinessError: false,
      code: null,
      httpStatus: 500,
      message: String(err || 'Error desconocido')
    };
  }

  const codes = extractErrorCodes(err);
  const primaryCode = codes[0] || null;
  const message = String(err.message || '');
  const has4xxStatus = Number.isInteger(err.statusCode) && err.statusCode >= 400 && err.statusCode < 500;

  if (has4xxStatus || (primaryCode && BUSINESS_ERROR_CODES.has(primaryCode))) {
    return {
      category: 'business',
      isConnectionError: false,
      isSocketBroken: false,
      isRetryableSafe: false,
      isBusinessError: true,
      code: primaryCode,
      httpStatus: has4xxStatus ? err.statusCode : 400,
      message
    };
  }

  const matchedNetCode = codes.find((c) => NETWORK_ERROR_CODES.has(c));
  const matchedPgConnCode = codes.find((c) => /^08/.test(c) || PG_CONNECTION_ERROR_CODES.has(c));
  if (matchedNetCode || matchedPgConnCode) {
    return {
      category: 'connection',
      isConnectionError: true,
      isSocketBroken: true,
      isRetryableSafe: true,
      isBusinessError: false,
      code: matchedPgConnCode || matchedNetCode,
      httpStatus: 503,
      message
    };
  }

  const matchedPgTransient = codes.find((c) => PG_TRANSIENT_RETRY_CODES.has(c));
  if (matchedPgTransient) {
    return {
      category: 'transient',
      isConnectionError: false,
      isSocketBroken: false,
      isRetryableSafe: true,
      isBusinessError: false,
      code: matchedPgTransient,
      httpStatus: 503,
      message
    };
  }

  if (primaryCode && /^(22|23|42)/.test(primaryCode)) {
    return {
      category: /^23/.test(primaryCode) ? 'constraint' : 'database',
      isConnectionError: false,
      isSocketBroken: false,
      isRetryableSafe: false,
      isBusinessError: false,
      code: primaryCode,
      httpStatus: 500,
      message
    };
  }

  const connMsgPattern =
    /connection terminated|connection timeout|timeout exceeded when trying to connect|not queryable|socket hang up|cannot use a pool after calling end|econnrefused|econnreset|etimedout|epipe|terminating connection due to administrator command|the database system is (starting up|shutting down)/i;
  if (connMsgPattern.test(message)) {
    return {
      category: 'connection',
      isConnectionError: true,
      isSocketBroken: true,
      isRetryableSafe: true,
      isBusinessError: false,
      code: primaryCode,
      httpStatus: 503,
      message
    };
  }

  return {
    category: 'database',
    isConnectionError: false,
    isSocketBroken: false,
    isRetryableSafe: false,
    isBusinessError: false,
    code: primaryCode,
    httpStatus: Number.isInteger(err.statusCode) ? err.statusCode : 500,
    message
  };
}

function isConnectionError(err) {
  return classifyPgError(err).isConnectionError;
}

function isRetryableDbError(err) {
  return classifyPgError(err).isRetryableSafe;
}

function getPoolMetrics() {
  const cfg = buildPoolConfig();
  return {
    initialized: Boolean(poolInstance),
    totalCount: poolInstance ? Number(poolInstance.totalCount || 0) : 0,
    idleCount: poolInstance ? Number(poolInstance.idleCount || 0) : 0,
    waitingCount: poolInstance ? Number(poolInstance.waitingCount || 0) : 0,
    max: Number(cfg.max || 10)
  };
}

function getConnectionStatus() {
  return {
    connected: connectionState.connected,
    status: connectionState.status,
    consecutiveFailures: connectionState.consecutiveFailures,
    lastConnectedAt: connectionState.lastConnectedAt,
    lastErrorAt: connectionState.lastErrorAt,
    lastCheckedAt: connectionState.lastCheckedAt,
    lastError: connectionState.lastError ? { ...connectionState.lastError } : null,
    pool: getPoolMetrics()
  };
}

function notifyStatusListeners(previousStatus) {
  if (statusListeners.size === 0) return;
  const snapshot = {
    ...getConnectionStatus(),
    previousStatus
  };
  for (const listener of Array.from(statusListeners)) {
    try {
      listener(snapshot);
    } catch {
      // No interrumpir flujo por errores en suscriptores
    }
  }
}

function onConnectionStatusChange(listener) {
  if (typeof listener !== 'function') {
    throw new TypeError('El listener de estado de PostgreSQL debe ser una función.');
  }
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

function markDbConnected() {
  const now = new Date().toISOString();
  const prevStatus = connectionState.status;
  connectionState.connected = true;
  connectionState.status = 'connected';
  connectionState.consecutiveFailures = 0;
  connectionState.lastConnectedAt = now;
  connectionState.lastCheckedAt = now;
  connectionState.lastError = null;
  if (prevStatus !== 'connected') {
    notifyStatusListeners(prevStatus);
  }
}

function markDbFailure(err) {
  const info = classifyPgError(err);
  if (!info.isConnectionError) return info;

  const now = new Date().toISOString();
  const prevStatus = connectionState.status;
  connectionState.connected = false;
  connectionState.status = 'disconnected';
  connectionState.consecutiveFailures += 1;
  connectionState.lastErrorAt = now;
  connectionState.lastCheckedAt = now;
  connectionState.lastError = {
    message: info.message || 'Error de conexión con PostgreSQL',
    code: info.code,
    category: info.category,
    timestamp: now
  };
  if (prevStatus !== 'disconnected') {
    notifyStatusListeners(prevStatus);
  }
  return info;
}

/**
 * Construye la configuración de conexión para PostgreSQL usando variables de entorno.
 * Nunca almacena contraseñas en código fuente.
 */
function buildPoolConfig() {
  const isLocalHost = (h) => !h || h === 'localhost' || h === '127.0.0.1';
  const dbUrl = String(process.env.DATABASE_URL || '').trim();
  const explicitSsl = String(process.env.PGSSL || '').trim().toLowerCase();
  const sslMode = String(process.env.PGSSLMODE || '').trim().toLowerCase();

  let useSsl = false;
  if (explicitSsl === 'true' || sslMode === 'require' || sslMode === 'verify-full') {
    useSsl = true;
  } else if (explicitSsl === 'false' || sslMode === 'disable') {
    useSsl = false;
  } else if (dbUrl && !/localhost|127\.0\.0\.1/.test(dbUrl)) {
    useSsl = true;
  }

  const queryTimeout = parseNonNegativeInt(process.env.PGQUERY_TIMEOUT_MS, 30000);
  const statementTimeout = parseNonNegativeInt(process.env.PGSTATEMENT_TIMEOUT_MS, 30000);
  const keepAlive = String(process.env.PGKEEPALIVE || '').trim().toLowerCase() !== 'false';
  const keepAliveInitialDelayMillis = parsePositiveInt(process.env.PGKEEPALIVE_DELAY_MS, 10000);

  const baseConfig = {
    max: parsePositiveInt(process.env.PGPOOL_MAX, 10),
    idleTimeoutMillis: parsePositiveInt(process.env.PGIDLE_TIMEOUT_MS, 30000),
    connectionTimeoutMillis: parsePositiveInt(process.env.PGCONNECT_TIMEOUT_MS, 5000),
    keepAlive,
    keepAliveInitialDelayMillis,
    ...(queryTimeout > 0 ? { query_timeout: queryTimeout } : {}),
    ...(statementTimeout > 0 ? { statement_timeout: statementTimeout } : {}),
    ssl: useSsl ? { rejectUnauthorized: false } : false
  };

  if (dbUrl) {
    return {
      ...baseConfig,
      connectionString: dbUrl
    };
  }

  const host = process.env.PGHOST || '127.0.0.1';
  if (explicitSsl === '' && sslMode === '' && !isLocalHost(host) && process.env.NODE_ENV === 'production') {
    baseConfig.ssl = { rejectUnauthorized: false };
  }

  return {
    ...baseConfig,
    host,
    port: parsePositiveInt(process.env.PGPORT, 5432),
    database: process.env.PGDATABASE || 'guajira_tpv',
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD
  };
}

/**
 * Devuelve un resumen no sensible de la configuración actual de PostgreSQL.
 */
function getDbConfig() {
  const cfg = buildPoolConfig();
  return {
    host: cfg.host || '(DATABASE_URL)',
    port: cfg.port || null,
    database: cfg.database || '(DATABASE_URL)',
    user: cfg.user || '(DATABASE_URL)',
    schema: resolveSchemaName() || 'public',
    hasPassword: Boolean(process.env.PGPASSWORD || process.env.DATABASE_URL),
    ssl: Boolean(cfg.ssl),
    max: cfg.max,
    keepAlive: Boolean(cfg.keepAlive),
    connectionTimeoutMillis: cfg.connectionTimeoutMillis,
    idleTimeoutMillis: cfg.idleTimeoutMillis,
    queryTimeoutMillis: cfg.query_timeout || 0,
    statementTimeoutMillis: cfg.statement_timeout || 0
  };
}

/**
 * Obtiene o inicializa el Pool compartido de conexiones a PostgreSQL.
 */
function getPool() {
  if (!poolInstance) {
    poolInstance = new Pool(buildPoolConfig());
    poolInstance.on('error', (err) => {
      markDbFailure(err);
      console.error('Error inesperado en cliente inactivo de PostgreSQL:', err.message);
    });
  }
  return poolInstance;
}

function attachClientErrorHandler(client) {
  if (!client || typeof client.on !== 'function' || client[CLIENT_ERR_BOUND]) return;
  client[CLIENT_ERR_BOUND] = true;
  client.on('error', (err) => {
    client[CLIENT_BROKEN] = true;
    markDbFailure(err);
  });
}

function releaseClientSafe(client, err = null) {
  if (!client || typeof client.release !== 'function') return;
  const broken = Boolean(client[CLIENT_BROKEN] || (err && classifyPgError(err).isSocketBroken));
  try {
    client.release(broken);
  } catch {
    // Ignorar si el cliente ya fue liberado o descartado
  }
}

async function applySchemaOnClient(client) {
  const schema = resolveSchemaName();
  if (schema) {
    await client.query(`SET search_path TO "${schema}", public`);
    markDbConnected();
  }
}

/**
 * Obtiene una conexión del pool con el search_path configurado.
 */
async function getClient() {
  let client;
  try {
    client = await getPool().connect();
  } catch (err) {
    markDbFailure(err);
    throw err;
  }

  attachClientErrorHandler(client);
  try {
    await applySchemaOnClient(client);
    return client;
  } catch (err) {
    markDbFailure(err);
    releaseClientSafe(client, err);
    throw err;
  }
}

function isReadOnlySql(text) {
  const normalized = String(text || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--.*$/gm, ' ')
    .trim();
  if (!normalized) return false;
  if (!/^(SELECT|WITH)\b/i.test(normalized)) return false;
  if (/\b(INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|TRUNCATE|GRANT|REVOKE|COPY|VACUUM|FOR\s+(UPDATE|SHARE))\b/i.test(normalized)) {
    return false;
  }
  return true;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Ejecuta una operación segura con reintentos y backoff exponencial únicamente
 * ante errores transitorios o de conexión recuperables.
 */
async function withSafeRetry(operation, options = {}) {
  const maxRetries = parseNonNegativeInt(
    options.maxRetries ?? process.env.PGRETRY_MAX_ATTEMPTS,
    2
  );
  const baseDelayMs = parsePositiveInt(
    options.baseDelayMs ?? process.env.PGRETRY_BASE_DELAY_MS,
    100
  );
  const shouldRetry =
    typeof options.shouldRetry === 'function' ? options.shouldRetry : isRetryableDbError;

  let attempt = 0;
  while (true) {
    try {
      return await operation(attempt);
    } catch (err) {
      if (attempt >= maxRetries || !shouldRetry(err, attempt)) {
        throw err;
      }
      const delayMs = baseDelayMs * 2 ** attempt;
      attempt += 1;
      await sleep(delayMs);
    }
  }
}

async function runSingleQuery(text, params) {
  const client = await getClient();
  let queryErr = null;
  try {
    const res = await client.query(text, params);
    markDbConnected();
    return res;
  } catch (err) {
    queryErr = err;
    markDbFailure(err);
    throw err;
  } finally {
    releaseClientSafe(client, queryErr);
  }
}

/**
 * Ejecuta una consulta SQL parametrizada usando el Pool compartido.
 * Solo reintenta automáticamente lecturas seguras (o cuando options.retrySafe = true).
 */
async function query(text, params = [], options = {}) {
  const retrySafe =
    options.retrySafe !== undefined ? Boolean(options.retrySafe) : isReadOnlySql(text);

  if (!retrySafe) {
    return runSingleQuery(text, params);
  }

  return withSafeRetry(() => runSingleQuery(text, params), options);
}

/**
 * Ejecuta una función dentro de una transacción PostgreSQL (BEGIN / COMMIT / ROLLBACK).
 * Nunca repite automáticamente la transacción ni el COMMIT si ocurre un error.
 */
async function withTransaction(callback) {
  const client = await getClient();
  let phase = 'begin';
  let txError = null;
  try {
    await client.query('BEGIN');
    phase = 'callback';
    const result = await callback(client);
    phase = 'commit';
    await client.query('COMMIT');
    markDbConnected();
    return result;
  } catch (err) {
    txError = err;
    const errInfo = markDbFailure(err);
    if (err && typeof err === 'object') {
      err.dbPhase = phase;
      err.commitUncertain = phase === 'commit' && errInfo.isConnectionError;
    }

    if (phase !== 'commit' && !client[CLIENT_BROKEN] && !errInfo.isSocketBroken) {
      try {
        await client.query('ROLLBACK');
      } catch (rbErr) {
        markDbFailure(rbErr);
        client[CLIENT_BROKEN] = true;
        console.error('Error al hacer ROLLBACK en PostgreSQL:', rbErr.message);
      }
    }
    throw err;
  } finally {
    releaseClientSafe(client, txError);
  }
}

/**
 * Comprueba la conectividad real contra PostgreSQL sin reintentos prolongados.
 */
async function checkConnection() {
  const cfg = getDbConfig();
  const res = await query(
    'SELECT NOW() AS server_time, current_database() AS database_name, current_user AS user_name, version() AS version',
    [],
    { retrySafe: false }
  );
  const row = res.rows[0] || {};
  return {
    ok: true,
    host: cfg.host,
    port: cfg.port,
    schema: cfg.schema,
    database: row.database_name || cfg.database,
    user: row.user_name || cfg.user,
    serverTime: row.server_time,
    version: row.version,
    connectionStatus: getConnectionStatus()
  };
}

/**
 * Sondea PostgreSQL para verificar recuperación del pool y actualizar el estado interno.
 */
async function recoverConnection() {
  try {
    await query('SELECT 1 AS ok', [], { retrySafe: false });
    return getConnectionStatus();
  } catch {
    return getConnectionStatus();
  }
}

/**
 * Cierra el Pool de conexiones activas limpiamente.
 */
async function closePool() {
  if (poolInstance) {
    const current = poolInstance;
    poolInstance = null;
    await current.end();
  }
  connectionState.connected = null;
  connectionState.status = 'unknown';
  connectionState.consecutiveFailures = 0;
  connectionState.lastConnectedAt = null;
  connectionState.lastErrorAt = null;
  connectionState.lastCheckedAt = null;
  connectionState.lastError = null;
}

if (require.main === module) {
  checkConnection()
    .then(async (info) => {
      console.log('Conexión a PostgreSQL exitosa:', {
        database: info.database,
        user: info.user,
        host: info.host,
        port: info.port,
        schema: info.schema,
        serverTime: info.serverTime
      });
      await closePool();
    })
    .catch(async (err) => {
      console.error('Error al conectar con PostgreSQL:', err.message);
      await closePool().catch(() => {});
      process.exit(1);
    });
}

module.exports = {
  buildPoolConfig,
  getDbConfig,
  getPool,
  getClient,
  query,
  withSafeRetry,
  withTransaction,
  checkConnection,
  recoverConnection,
  closePool,
  classifyPgError,
  isConnectionError,
  isRetryableDbError,
  getPoolMetrics,
  getConnectionStatus,
  onConnectionStatusChange
};
