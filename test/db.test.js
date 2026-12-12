const test = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');

const db = require('../lib/db');

function createFakeClient(queryImpl) {
  const emitter = new EventEmitter();
  const releases = [];
  const queries = [];
  const client = Object.assign(emitter, {
    query: async (text, params) => {
      queries.push({ text: String(text), params });
      return queryImpl(String(text), params, queries.length);
    },
    release: (destroy = false) => {
      releases.push(Boolean(destroy));
    },
    queries,
    releases
  });
  return client;
}

function withEnv(vars, fn) {
  const backup = {};
  for (const key of Object.keys(vars)) {
    backup[key] = Object.prototype.hasOwnProperty.call(process.env, key) ? process.env[key] : undefined;
    if (vars[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = String(vars[key]);
    }
  }
  try {
    return fn();
  } finally {
    for (const [key, prev] of Object.entries(backup)) {
      if (prev === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = prev;
      }
    }
  }
}

test.afterEach(async () => {
  await db.closePool();
});

test('clasificador centralizado diferencia errores de conexión, transitorios y de negocio', () => {
  for (const netCode of ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE']) {
    const info = db.classifyPgError(Object.assign(new Error(`Socket ${netCode}`), { code: netCode }));
    assert.equal(info.isConnectionError, true, `Debe detectar ${netCode}`);
    assert.equal(info.isSocketBroken, true);
    assert.equal(info.isRetryableSafe, true);
    assert.equal(info.isBusinessError, false);
    assert.equal(info.httpStatus, 503);
    assert.equal(db.isConnectionError({ message: 'x', code: netCode }), true);
  }

  for (const pgCode of ['08000', '08003', '08006', '08P01', '57P01', '57P02', '57P03']) {
    const err = Object.assign(new Error(`PG ${pgCode}`), { code: pgCode });
    const info = db.classifyPgError(err);
    assert.equal(info.isConnectionError, true, `Debe detectar código PG ${pgCode}`);
    assert.equal(info.isSocketBroken, true);
    assert.equal(info.httpStatus, 503);
  }

  // AggregateError (ej. localhost IPv6+IPv4 en Node)
  const agg = new AggregateError([Object.assign(new Error('refused'), { code: 'ECONNREFUSED' })], 'connect failed');
  assert.equal(db.isConnectionError(agg), true);

  // Transitorios reintentables sin socket roto (deadlock / serialización)
  for (const trCode of ['40001', '40P01']) {
    const info = db.classifyPgError(Object.assign(new Error(`Transient ${trCode}`), { code: trCode }));
    assert.equal(info.category, 'transient');
    assert.equal(info.isConnectionError, false);
    assert.equal(info.isSocketBroken, false);
    assert.equal(info.isRetryableSafe, true);
    assert.equal(db.isRetryableDbError(Object.assign(new Error('deadlock'), { code: trCode })), true);
  }

  // Errores de negocio (stock insuficiente, turno activo, conflicto de versión) NUNCA son errores de conexión
  const stockErr = Object.assign(new Error('Stock insuficiente de "Café"'), { statusCode: 409 });
  const shiftErr = Object.assign(new Error('Debes aceptar el inicio de turno'), { statusCode: 409 });
  const versionErr = Object.assign(new Error('Conflicto de versión'), {
    statusCode: 409,
    code: 'PRODUCT_VERSION_CONFLICT'
  });
  const constraintErr = Object.assign(new Error('duplicate key value'), { code: '23505' });

  for (const bizErr of [stockErr, shiftErr, versionErr, constraintErr]) {
    const info = db.classifyPgError(bizErr);
    assert.equal(info.isConnectionError, false);
    assert.equal(info.isSocketBroken, false);
    assert.equal(info.isRetryableSafe, false);
  }
  assert.equal(db.classifyPgError(versionErr).isBusinessError, true);
  assert.equal(db.classifyPgError(versionErr).httpStatus, 409);
});

test('configuración del pool mantiene compatibilidad SSL, keepAlive y timeouts configurables', () => {
  withEnv(
    {
      DATABASE_URL: undefined,
      PGHOST: '127.0.0.1',
      PGPORT: '5432',
      PGDATABASE: 'guajira_tpv',
      PGUSER: 'postgres',
      PGPASSWORD: 'secret-value',
      PGSSL: undefined,
      PGSSLMODE: undefined,
      PGPOOL_MAX: '20',
      PGCONNECT_TIMEOUT_MS: '7500',
      PGIDLE_TIMEOUT_MS: '45000',
      PGQUERY_TIMEOUT_MS: '15000',
      PGSTATEMENT_TIMEOUT_MS: '18000',
      PGKEEPALIVE: 'true',
      PGKEEPALIVE_DELAY_MS: '8000',
      NODE_ENV: 'development'
    },
    () => {
      const cfg = db.buildPoolConfig();
      assert.equal(cfg.max, 20);
      assert.equal(cfg.connectionTimeoutMillis, 7500);
      assert.equal(cfg.idleTimeoutMillis, 45000);
      assert.equal(cfg.query_timeout, 15000);
      assert.equal(cfg.statement_timeout, 18000);
      assert.equal(cfg.keepAlive, true);
      assert.equal(cfg.keepAliveInitialDelayMillis, 8000);
      assert.equal(cfg.ssl, false);

      const safeSummary = db.getDbConfig();
      assert.equal(safeSummary.hasPassword, true);
      assert.equal('password' in safeSummary, false);
      assert.equal(safeSummary.ssl, false);
      assert.equal(safeSummary.max, 20);
      assert.equal(safeSummary.queryTimeoutMillis, 15000);
    }
  );

  // DATABASE_URL remoto activa SSL automáticamente
  withEnv(
    {
      DATABASE_URL: 'postgresql://user:pass@db.render.internal:5432/guajira',
      PGSSL: undefined,
      PGSSLMODE: undefined,
      PGKEEPALIVE: 'false'
    },
    () => {
      const cfg = db.buildPoolConfig();
      assert.deepEqual(cfg.ssl, { rejectUnauthorized: false });
      assert.equal(cfg.keepAlive, false);
    }
  );

  // PGSSLMODE=disable desactiva SSL aunque DATABASE_URL sea remoto
  withEnv(
    {
      DATABASE_URL: 'postgresql://user:pass@db.render.internal:5432/guajira',
      PGSSL: undefined,
      PGSSLMODE: 'disable'
    },
    () => {
      assert.equal(db.buildPoolConfig().ssl, false);
    }
  );

  // PGSSL=true / PGHOST remoto en producción activa SSL
  withEnv(
    {
      DATABASE_URL: undefined,
      PGHOST: 'pg.remote.local',
      PGSSL: undefined,
      PGSSLMODE: undefined,
      NODE_ENV: 'production'
    },
    () => {
      assert.deepEqual(db.buildPoolConfig().ssl, { rejectUnauthorized: false });
    }
  );
});

test('descarta conexiones dañadas con client.release(true) y libera clientes sanos con false', async (t) => {
  const pool = db.getPool();
  const brokenClient = createFakeClient(async () => {
    throw Object.assign(new Error('Connection reset'), { code: 'ECONNRESET' });
  });
  const healthyClient = createFakeClient(async (sql) => {
    if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rows: [] };
    const err = new Error('Stock insuficiente');
    err.statusCode = 409;
    throw err;
  });

  // 1. Consulta sin reintentos fallida por socket -> release(true)
  t.mock.method(pool, 'connect', async () => brokenClient);
  await assert.rejects(
    () => db.query('SELECT 1', [], { retrySafe: false }),
    (err) => err.code === 'ECONNRESET'
  );
  assert.deepEqual(brokenClient.releases, [true]);

  // 2. Error de negocio en withTransaction -> ROLLBACK y release(false)
  t.mock.restoreAll();
  t.mock.method(pool, 'connect', async () => healthyClient);
  await assert.rejects(
    () =>
      db.withTransaction(async (c) => {
        await c.query('UPDATE products SET stock = 0');
      }),
    (err) => err.statusCode === 409
  );
  assert.ok(healthyClient.queries.some((q) => q.text === 'ROLLBACK'));
  assert.deepEqual(healthyClient.releases, [false]);
});

test('reintenta únicamente lecturas seguras ante errores recuperables y nunca repite escrituras ni COMMIT', async (t) => {
  const pool = db.getPool();
  const clients = [];
  let connectCount = 0;

  t.mock.method(pool, 'connect', async () => {
    connectCount += 1;
    const currentCall = connectCount;
    const c = createFakeClient(async (sql) => {
      if (currentCall <= 2 && sql.startsWith('SELECT')) {
        throw Object.assign(new Error('terminating connection due to administrator command'), {
          code: '57P01'
        });
      }
      return { rows: [{ ok: 1 }], rowCount: 1 };
    });
    clients.push(c);
    return c;
  });

  const readRes = await db.query('SELECT * FROM products ORDER BY creado_en ASC', [], {
    baseDelayMs: 10,
    maxRetries: 2
  });
  assert.equal(readRes.rows[0].ok, 1);
  assert.equal(connectCount, 3);
  assert.deepEqual(clients[0].releases, [true]);
  assert.deepEqual(clients[1].releases, [true]);
  assert.deepEqual(clients[2].releases, [false]);

  // Escritura directa via db.query() NO se reintenta aunque falle por conexión
  t.mock.restoreAll();
  let writeAttempts = 0;
  t.mock.method(pool, 'connect', async () => {
    writeAttempts += 1;
    return createFakeClient(async () => {
      throw Object.assign(new Error('socket closed'), { code: 'EPIPE' });
    });
  });
  await assert.rejects(
    () => db.query('DELETE FROM products WHERE id = $1', ['p1'], { baseDelayMs: 10 }),
    (err) => err.code === 'EPIPE'
  );
  assert.equal(writeAttempts, 1);

  // withTransaction NO repite callback ni repite COMMIT si COMMIT pierde conexión
  t.mock.restoreAll();
  let txClient = null;
  let commitAttempts = 0;
  let callbackRuns = 0;
  t.mock.method(pool, 'connect', async () => {
    txClient = createFakeClient(async (sql) => {
      if (sql === 'COMMIT') {
        commitAttempts += 1;
        throw Object.assign(new Error('Connection terminated unexpectedly'), { code: 'ECONNRESET' });
      }
      return { rows: [], rowCount: 1 };
    });
    return txClient;
  });

  await assert.rejects(
    () =>
      db.withTransaction(async (c) => {
        callbackRuns += 1;
        await c.query('INSERT INTO sales (id) VALUES ($1)', ['s1']);
      }),
    (err) => err.code === 'ECONNRESET' && err.commitUncertain === true && err.dbPhase === 'commit'
  );
  assert.equal(callbackRuns, 1);
  assert.equal(commitAttempts, 1);
  assert.equal(txClient.queries.some((q) => q.text === 'ROLLBACK'), false);
  assert.deepEqual(txClient.releases, [true]);
});

test('recuperación del pool, getConnectionStatus, métricas y notificación de cambios de estado', async (t) => {
  const pool = db.getPool();
  const transitions = [];
  const unsubscribe = db.onConnectionStatusChange((snap) => {
    transitions.push({ prev: snap.previousStatus, next: snap.status, connected: snap.connected });
  });

  try {
    // Error asíncrono en cliente inactivo del pool marca desconectado y registra último error
    pool.emit('error', Object.assign(new Error('PG shutting down'), { code: '57P03' }));
    let status = db.getConnectionStatus();
    assert.equal(status.connected, false);
    assert.equal(status.status, 'disconnected');
    assert.equal(status.lastError?.code, '57P03');
    assert.ok(status.consecutiveFailures >= 1);
    assert.equal(status.pool.initialized, true);

    // Intento fallido de recuperación incrementa fallos
    t.mock.method(pool, 'connect', async () => {
      throw Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' });
    });
    status = await db.recoverConnection();
    assert.equal(status.connected, false);
    assert.equal(status.lastError?.code, 'ECONNREFUSED');

    // PostgreSQL vuelve a estar disponible -> recoverConnection pasa a connected y limpia lastError
    t.mock.restoreAll();
    const okClient = createFakeClient(async () => ({ rows: [{ ok: 1 }], rowCount: 1 }));
    t.mock.method(pool, 'connect', async () => okClient);

    status = await db.recoverConnection();
    assert.equal(status.connected, true);
    assert.equal(status.status, 'connected');
    assert.equal(status.consecutiveFailures, 0);
    assert.equal(status.lastError, null);
    assert.ok(status.lastConnectedAt);
    assert.deepEqual(okClient.releases, [false]);

    assert.deepEqual(transitions, [
      { prev: 'unknown', next: 'disconnected', connected: false },
      { prev: 'disconnected', next: 'connected', connected: true }
    ]);
  } finally {
    unsubscribe();
  }
});
