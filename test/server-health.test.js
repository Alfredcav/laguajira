const test = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');

const db = require('../lib/db');
const storage = require('../lib/storage');
const {
  createServer,
  shutdownServer,
  isHttpsRequest,
  buildSessionCookie
} = require('../server');

function createFakePgClient(onQuery) {
  const emitter = new EventEmitter();
  return Object.assign(emitter, {
    query: async (sql, params) => onQuery(String(sql), params),
    release: () => {}
  });
}

async function openSseClient(baseUrl, cookie) {
  const controller = new AbortController();
  const res = await fetch(`${baseUrl}/api/events`, {
    headers: { Cookie: cookie },
    signal: controller.signal
  });
  assert.equal(res.status, 200);
  assert.match(String(res.headers.get('content-type') || ''), /^text\/event-stream/i);

  const events = [];
  const rawChunks = [];
  const waiters = [];
  let ended = false;
  let resolveEnd;
  const endedPromise = new Promise((r) => {
    resolveEnd = r;
  });

  const notifyWaiters = () => {
    for (let i = waiters.length - 1; i >= 0; i--) {
      const w = waiters[i];
      const match = events.slice(w.startIndex).find((e) => e.event === w.eventName && w.predicate(e));
      if (match) {
        clearTimeout(w.timer);
        waiters.splice(i, 1);
        w.resolve(match);
      }
    }
  };

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const pump = (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        rawChunks.push(chunk);
        buffer += chunk;

        let idx;
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
          const frame = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          let eventName = 'message';
          const dataLines = [];
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) {
              eventName = line.slice('event:'.length).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice('data:'.length).trim());
            }
          }
          if (dataLines.length > 0) {
            const rawData = dataLines.join('\n');
            events.push({ event: eventName, data: JSON.parse(rawData), rawData });
            notifyWaiters();
          }
        }
      }
    } catch {
      // Esperado al abortar manualmente
    } finally {
      ended = true;
      resolveEnd();
    }
  })();

  const waitForEvent = (eventName, { startIndex = 0, predicate = () => true, timeoutMs = 4000 } = {}) => {
    const existing = events.slice(startIndex).find((e) => e.event === eventName && predicate(e));
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const pos = waiters.indexOf(entry);
        if (pos !== -1) waiters.splice(pos, 1);
        reject(new Error(`Timeout esperando evento SSE "${eventName}"`));
      }, timeoutMs);
      const entry = { eventName, startIndex, predicate, resolve, reject, timer };
      waiters.push(entry);
    });
  };

  const close = async () => {
    controller.abort();
    await Promise.allSettled([pump, reader.cancel().catch(() => {}), endedPromise]);
  };

  return {
    events,
    rawChunks,
    isEnded: () => ended,
    endedPromise,
    waitForEvent,
    close
  };
}

test.afterEach(async () => {
  await db.closePool();
});

test('health check 200 y 503 con métricas del pool, latencia, inicialización y sin exponer credenciales', async (t) => {
  const origInitDatabase = storage.initDatabase;
  t.mock.method(storage, 'initDatabase', async () => ({
    migrationResult: { applied: [] },
    jsonMigrationResult: { skipped: true }
  }));

  let dbUp = true;
  const pool = db.getPool();
  t.mock.method(pool, 'connect', async () => {
    if (!dbUp) {
      throw Object.assign(
        new Error('connect ECONNREFUSED postgresql://postgres:SuperSecreto123@127.0.0.1:5432/guajira_tpv'),
        { code: 'ECONNREFUSED' }
      );
    }
    return createFakePgClient(async () => ({
      rows: [
        {
          server_time: '2026-12-11T10:00:00.000Z',
          database_name: 'guajira_tpv',
          user_name: 'postgres',
          version: 'PostgreSQL 17'
        }
      ],
      rowCount: 1
    }));
  });

  const server = createServer({ healthCheckIntervalMs: 0 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Health check 200 cuando PostgreSQL responde
    const okRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.ok, true);
    assert.equal(okBody.status, 'online');
    assert.equal(okBody.db, 'postgresql');
    assert.equal(okBody.dbConnected, true);
    assert.equal(okBody.database, 'guajira_tpv');
    assert.equal(typeof okBody.latencyMs, 'number');
    assert.ok(okBody.latencyMs >= 0);
    assert.equal(typeof okBody.initialized, 'boolean');
    assert.ok(okBody.initialization);
    assert.equal(typeof okBody.pool.max, 'number');
    assert.equal(okBody.lastError, null);

    // 2. Health check 503 cuando PostgreSQL cae (y sin filtrar credenciales/connectionString)
    dbUp = false;
    const failRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(failRes.status, 503);
    const failRaw = await failRes.text();
    const failBody = JSON.parse(failRaw);
    assert.equal(failBody.ok, false);
    assert.equal(failBody.status, 'degraded');
    assert.equal(failBody.dbConnected, false);
    assert.equal(failBody.code, 'DB_UNAVAILABLE');
    assert.equal(failBody.retryable, true);
    assert.ok(failBody.lastError);
    assert.equal(failBody.lastError.code, 'ECONNREFUSED');
    assert.doesNotMatch(failRaw, /SuperSecreto123|postgresql:\/\//i);
  } finally {
    await shutdownServer(server);
    storage.initDatabase = origInitDatabase;
  }
});

test('errores HTTP 503 en fallos PostgreSQL, conservación de 409 negocio, monitor SSE online/degraded sin duplicados y cierre limpio', async (t) => {
  const adminUser = {
    id: 'u-admin-1',
    nombre: 'Admin',
    apellido: 'Principal',
    correo: 'admin@laguajira.cu',
    usuario: 'admin',
    rol: 'Administrador',
    activo: true
  };

  let dbUp = true;
  let saleBehavior = 'ok'; // 'ok' | 'db_down' | 'biz_409'

  t.mock.method(storage, 'initDatabase', async () => ({
    migrationResult: { applied: [] },
    jsonMigrationResult: { skipped: true }
  }));
  t.mock.method(storage, 'authenticateUser', async () => adminUser);
  t.mock.method(storage, 'getUserById', async (id) => (id === adminUser.id ? adminUser : null));
  t.mock.method(storage, 'getShiftState', async () => ({ activeShift: null, history: [] }));
  t.mock.method(storage, 'createCategory', async (nombre) => ({
    id: 'cat-1',
    nombre,
    creadoEn: '2026-12-11T10:00:00.000Z'
  }));
  t.mock.method(storage, 'executeSaleTransaction', async () => {
    if (saleBehavior === 'db_down') {
      throw Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' });
    }
    if (saleBehavior === 'biz_409') {
      const err = new Error('Stock insuficiente de "Café".');
      err.statusCode = 409;
      throw err;
    }
    return {
      sale: { id: 'sale-1', numeroTicket: 'T-0001', total: 150 },
      pdfUrl: '/tickets/t1.pdf',
      pdfPath: '/tmp/t1.pdf',
      activeShift: null
    };
  });

  const pool = db.getPool();
  t.mock.method(pool, 'connect', async () => {
    if (!dbUp) {
      throw Object.assign(new Error('the database system is shutting down'), { code: '57P03' });
    }
    return createFakePgClient(async () => ({ rows: [{ ok: 1 }], rowCount: 1 }));
  });

  // Inicializar estado conectado antes de abrir los clientes SSE
  await db.recoverConnection();

  const server = createServer({ healthCheckIntervalMs: 70 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  let clientA = null;
  let clientB = null;
  try {
    // Login de dos sesiones/equipos
    const login1 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'admin', contrasena: 'x' })
    });
    const login2 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'admin', contrasena: 'x' })
    });
    assert.equal(login1.status, 200);
    assert.equal(login2.status, 200);
    const cookie1 = login1.headers.get('set-cookie').split(';')[0];
    const cookie2 = login2.headers.get('set-cookie').split(';')[0];

    // 1. Verificar diferenciación 503 vs 409 en POST /api/sales
    saleBehavior = 'db_down';
    const sale503Res = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { Cookie: cookie1, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ producto: 'Café', precio: 150, cantidad: 1 }],
        metodoPago: 'efectivo',
        efectivoRecibido: 150
      })
    });
    assert.equal(sale503Res.status, 503);
    const sale503Body = await sale503Res.json();
    assert.equal(sale503Body.code, 'DB_UNAVAILABLE');
    assert.equal(sale503Body.retryable, true);

    saleBehavior = 'biz_409';
    const sale409Res = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { Cookie: cookie1, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ producto: 'Café', precio: 150, cantidad: 1 }],
        metodoPago: 'efectivo',
        efectivoRecibido: 150
      })
    });
    assert.equal(sale409Res.status, 409);
    const sale409Body = await sale409Res.json();
    assert.match(sale409Body.error, /Stock insuficiente/i);
    assert.notEqual(sale409Body.code, 'DB_UNAVAILABLE');

    // 2. Conectar dos clientes SSE y esperar estabilidad (sin eventos system:status duplicados)
    clientA = await openSseClient(baseUrl, cookie1);
    clientB = await openSseClient(baseUrl, cookie2);
    await Promise.all([
      clientA.waitForEvent('connected'),
      clientB.waitForEvent('connected')
    ]);
    await new Promise((r) => setTimeout(r, 220));
    assert.equal(
      clientA.events.filter((e) => e.event === 'system:status').length,
      0,
      'No debe emitir system:status mientras sigue online'
    );

    // 3. Simular desconexión de PostgreSQL -> ambos clientes reciben exactamente 1 system:status degraded
    dbUp = false;
    await Promise.all([
      clientA.waitForEvent('system:status', {
        predicate: (e) => e.data.status === 'degraded' && e.data.dbConnected === false
      }),
      clientB.waitForEvent('system:status', {
        predicate: (e) => e.data.status === 'degraded' && e.data.dbConnected === false
      })
    ]);
    // Esperar varios ciclos del monitor -> ausencia de duplicados mientras continúa caído
    await new Promise((r) => setTimeout(r, 230));
    assert.equal(clientA.events.filter((e) => e.event === 'system:status').length, 1);
    assert.equal(clientB.events.filter((e) => e.event === 'system:status').length, 1);

    // 4. Simular recuperación de PostgreSQL -> ambos clientes reciben exactamente 1 system:status online
    dbUp = true;
    await Promise.all([
      clientA.waitForEvent('system:status', {
        predicate: (e) => e.data.status === 'online' && e.data.dbConnected === true
      }),
      clientB.waitForEvent('system:status', {
        predicate: (e) => e.data.status === 'online' && e.data.dbConnected === true
      })
    ]);
    await new Promise((r) => setTimeout(r, 230));
    assert.equal(clientA.events.filter((e) => e.event === 'system:status').length, 2);
    assert.equal(clientB.events.filter((e) => e.event === 'system:status').length, 2);

    // 5. Conservación de eventos SSE de dominio existentes (categories:changed y sales:changed)
    const markA = clientA.events.length;
    const markB = clientB.events.length;
    const catRes = await fetch(`${baseUrl}/api/categories`, {
      method: 'POST',
      headers: { Cookie: cookie1, 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre: 'Bebidas Monitor' })
    });
    assert.equal(catRes.status, 201);

    saleBehavior = 'ok';
    const saleOkRes = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { Cookie: cookie1, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ producto: 'Café', precio: 150, cantidad: 1 }],
        metodoPago: 'efectivo',
        efectivoRecibido: 150
      })
    });
    assert.equal(saleOkRes.status, 201);

    await Promise.all([
      clientA.waitForEvent('categories:changed', { startIndex: markA }),
      clientB.waitForEvent('categories:changed', { startIndex: markB }),
      clientA.waitForEvent('sales:changed', { startIndex: markA }),
      clientB.waitForEvent('sales:changed', { startIndex: markB })
    ]);

    // 6. Cierre limpio cierra monitor, streams SSE, servidor HTTP y pool PostgreSQL
    await shutdownServer(server);
    await Promise.all([clientA.endedPromise, clientB.endedPromise]);
    assert.equal(clientA.isEnded(), true);
    assert.equal(clientB.isEnded(), true);
    assert.equal(server.listening, false);
    assert.equal(server._sseHub.getClientCount(), 0);
    assert.equal(db.getConnectionStatus().pool.initialized, false);
  } finally {
    await Promise.allSettled([clientA?.close(), clientB?.close(), shutdownServer(server)]);
  }
});

test('cookies de sesión incluyen Secure detrás de HTTPS (X-Forwarded-Proto) y mantienen HTTP local', async (t) => {
  const prevCookieSecure = process.env.COOKIE_SECURE;
  delete process.env.COOKIE_SECURE;

  try {
    // 1. Pruebas unitarias de detección HTTPS y construcción de cookie
    assert.equal(isHttpsRequest({ headers: {}, socket: { encrypted: false } }), false);
    assert.equal(isHttpsRequest({ headers: { 'x-forwarded-proto': 'http' } }), false);
    assert.equal(isHttpsRequest({ headers: { 'x-forwarded-proto': 'https' } }), true);
    assert.equal(isHttpsRequest({ headers: { 'x-forwarded-proto': 'https, http' } }), true);
    assert.equal(isHttpsRequest({ headers: {}, socket: { encrypted: true } }), true);

    const httpCookie = buildSessionCookie('abc123', { headers: {} });
    assert.equal(httpCookie, 'tpv_session=abc123; HttpOnly; SameSite=Lax; Path=/');

    const httpsCookie = buildSessionCookie('abc123', {
      headers: { 'x-forwarded-proto': 'https' }
    });
    assert.equal(httpsCookie, 'tpv_session=abc123; HttpOnly; SameSite=Lax; Path=/; Secure');

    const httpsClear = buildSessionCookie('', {
      headers: { 'x-forwarded-proto': 'https' }
    }, { clear: true });
    assert.equal(httpsClear, 'tpv_session=; HttpOnly; SameSite=Lax; Path=/; Secure; Max-Age=0');

    // Override explícito COOKIE_SECURE
    process.env.COOKIE_SECURE = 'true';
    assert.equal(isHttpsRequest({ headers: {} }), true);
    process.env.COOKIE_SECURE = 'false';
    assert.equal(isHttpsRequest({ headers: { 'x-forwarded-proto': 'https' } }), false);
    delete process.env.COOKIE_SECURE;

    // 2. Verificación HTTP real en bootstrap, login y logout
    t.mock.method(storage, 'initDatabase', async () => ({
      migrationResult: { applied: [] },
      jsonMigrationResult: { skipped: true }
    }));

    const adminUser = {
      id: 'u-admin-cookie',
      nombre: 'Admin',
      apellido: 'TPV',
      correo: 'admin@local',
      usuario: 'admin',
      rol: 'Administrador',
      activo: true
    };
    let usersExist = false;
    t.mock.method(storage, 'hasUsers', async () => usersExist);
    t.mock.method(storage, 'createUser', async () => {
      usersExist = true;
      return adminUser;
    });
    t.mock.method(storage, 'authenticateUser', async () => adminUser);
    t.mock.method(storage, 'getUserById', async () => adminUser);
    t.mock.method(storage, 'getShiftState', async () => ({
      activeShift: null,
      history: [],
      requests: [],
      pendingRequests: [],
      closeRequests: [],
      pendingCloseRequests: []
    }));

    const server = createServer({ healthCheckIntervalMs: 0 });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Bootstrap detrás de proxy HTTPS
      const bootRes = await fetch(`${baseUrl}/api/auth/bootstrap`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'https'
        },
        body: JSON.stringify({ usuario: 'admin', contrasena: 'x', nombre: 'Admin' })
      });
      assert.equal(bootRes.status, 201);
      const bootCookie = bootRes.headers.get('set-cookie') || '';
      assert.match(bootCookie, /^tpv_session=[a-f0-9]+; HttpOnly; SameSite=Lax; Path=\/; Secure$/);

      // Login local HTTP sin X-Forwarded-Proto -> sin Secure
      const loginHttp = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario: 'admin', contrasena: 'x' })
      });
      assert.equal(loginHttp.status, 200);
      const loginHttpCookie = loginHttp.headers.get('set-cookie') || '';
      assert.match(loginHttpCookie, /^tpv_session=[a-f0-9]+; HttpOnly; SameSite=Lax; Path=\/$/);
      assert.doesNotMatch(loginHttpCookie, /;\s*Secure\b/i);

      // Login detrás de proxy HTTPS encadenado -> con Secure
      const loginHttps = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'https, http'
        },
        body: JSON.stringify({ usuario: 'admin', contrasena: 'x' })
      });
      assert.equal(loginHttps.status, 200);
      const loginHttpsCookie = loginHttps.headers.get('set-cookie') || '';
      assert.match(loginHttpsCookie, /^tpv_session=[a-f0-9]+; HttpOnly; SameSite=Lax; Path=\/; Secure$/);

      // Logout detrás de proxy HTTPS -> conserva Secure y Max-Age=0
      const logoutHttps = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: {
          Cookie: loginHttpsCookie.split(';')[0],
          'X-Forwarded-Proto': 'https'
        }
      });
      assert.equal(logoutHttps.status, 200);
      assert.equal(
        logoutHttps.headers.get('set-cookie'),
        'tpv_session=; HttpOnly; SameSite=Lax; Path=/; Secure; Max-Age=0'
      );
    } finally {
      await shutdownServer(server);
    }
  } finally {
    if (prevCookieSecure === undefined) {
      delete process.env.COOKIE_SECURE;
    } else {
      process.env.COOKIE_SECURE = prevCookieSecure;
    }
  }
});

test('GET /api/export/inventario.pdf genera un PDF válido con la tabla de historial de movimientos', async (t) => {
  t.mock.method(storage, 'initDatabase', async () => ({
    migrationResult: { applied: [] },
    jsonMigrationResult: { skipped: true }
  }));

  const almaceneroUser = {
    id: 'u-alm-pdf',
    nombre: 'Luis',
    apellido: 'Almacen',
    correo: 'almacen@local',
    usuario: 'almacenero',
    rol: 'Almacenero',
    activo: true
  };

  t.mock.method(storage, 'authenticateUser', async () => almaceneroUser);
  t.mock.method(storage, 'getUserById', async () => almaceneroUser);
  t.mock.method(storage, 'getShiftState', async () => ({
    activeShift: null,
    history: [],
    requests: [],
    pendingRequests: [],
    closeRequests: [],
    pendingCloseRequests: []
  }));
  t.mock.method(storage, 'getConfig', async () => ({
    businessName: 'La Guajira',
    subtitle: 'Punto de Venta',
    currencySymbol: 'CUP'
  }));
  t.mock.method(storage, 'getInventoryMovements', async () => [
    {
      id: 'm1',
      fecha: '2026-12-14T10:15:00.000Z',
      producto: 'Café espresso',
      tipo: 'entrada',
      cantidad: 20,
      stockAnterior: 10,
      stockNuevo: 30,
      referencia: '',
      motivo: 'Reposición proveedor'
    },
    {
      id: 'm2',
      fecha: '2026-12-14T11:30:00.000Z',
      producto: 'Café espresso',
      tipo: 'venta',
      cantidad: -2,
      stockAnterior: 30,
      stockNuevo: 28,
      referencia: 'T-0001',
      motivo: 'Venta T-0001'
    }
  ]);

  const server = createServer({ healthCheckIntervalMs: 0 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'almacenero', contrasena: 'x' })
    });
    assert.equal(loginRes.status, 200);
    const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];

    const pdfRes = await fetch(`${baseUrl}/api/export/inventario.pdf`, {
      headers: { Cookie: cookie }
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    assert.match(
      String(pdfRes.headers.get('content-disposition') || ''),
      /inline; filename="historial-movimientos-inventario\.pdf"/
    );
    const buf = Buffer.from(await pdfRes.arrayBuffer());
    assert.ok(buf.length > 1000, 'El PDF del historial debe tener contenido válido');
    assert.equal(buf.subarray(0, 5).toString('utf8'), '%PDF-');
  } finally {
    await shutdownServer(server);
  }
});
