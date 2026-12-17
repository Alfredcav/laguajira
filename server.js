const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const db = require('./lib/db');
const storage = require('./lib/storage');
const {
  generateSalePdf,
  generateShiftClosePdfBuffer,
  generateInventoryMovementsPdfBuffer
} = require('./lib/pdf');
const { handleElaborationRoutes } = require('./lib/routes/elaborationRoutes');
const { handleRestaurantRoutes } = require('./lib/routes/restaurantRoutes');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const LEGACY_DIST_DIR = path.join(__dirname, 'admin-dashboard', 'dist');
const MAX_JSON_BYTES = 15 * 1024 * 1024; // 15 MB (soporta imágenes base64)

function resolveFrontendDir() {
  if (fs.existsSync(path.join(PUBLIC_DIR, 'index.html'))) {
    return PUBLIC_DIR;
  }
  if (fs.existsSync(path.join(LEGACY_DIST_DIR, 'index.html'))) {
    return LEGACY_DIST_DIR;
  }
  return PUBLIC_DIR;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const ALLOWED_IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);

function getLocalNetworkUrls(port) {
  const urls = [`http://localhost:${port}`];
  const interfaces = os.networkInterfaces();
  for (const ifaceList of Object.values(interfaces)) {
    if (!ifaceList) continue;
    for (const info of ifaceList) {
      if (info.family === 'IPv4' && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return urls;
}

function parseCookies(req) {
  const header = String(req.headers.cookie || '');
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function isHttpsRequest(req) {
  const override = String(process.env.COOKIE_SECURE || '').trim().toLowerCase();
  if (override === 'true' || override === '1') return true;
  if (override === 'false' || override === '0') return false;

  if (req?.socket?.encrypted) return true;

  const forwardedProto = req?.headers?.['x-forwarded-proto'];
  if (forwardedProto) {
    const rawProto = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto;
    const firstProto = String(rawProto).split(',')[0].trim().toLowerCase();
    if (firstProto === 'https') return true;
  }

  return false;
}

function buildSessionCookie(token, req, { clear = false } = {}) {
  const parts = [
    `tpv_session=${clear ? '' : token}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/'
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  if (clear) {
    parts.push('Max-Age=0');
  }
  return parts.join('; ');
}

async function getSessionUser(req, sessions) {
  const cookies = parseCookies(req);
  const token = cookies.tpv_session;
  if (!token) return null;
  const userId = sessions.get(token);
  if (!userId) return null;
  const user = await storage.getUserById(userId);
  if (!user || user.activo === false) {
    sessions.delete(token);
    return null;
  }
  return { user, token };
}

function isRoleAllowed(rol, method, pathname) {
  if (rol === 'Administrador') return true;
  if (rol === 'Almacenero') {
    if (method === 'GET' && pathname === '/api/events') return true;
    if (method === 'GET' && pathname === '/api/info') return true;
    if (method === 'GET' && pathname === '/api/products') return true;
    if (method === 'GET' && pathname === '/api/inventory/movements') return true;
    if (method === 'POST' && /^\/api\/inventory\/[^/]+\/adjust$/.test(pathname)) return true;
    if (
      method === 'GET' &&
      (pathname === '/api/export/inventario.csv' ||
        pathname === '/api/export/inventario.json' ||
        pathname === '/api/export/inventario.pdf')
    ) {
      return true;
    }
    if (
      method === 'GET' &&
      (pathname === '/api/elaboration/categories' ||
        pathname === '/api/elaboration/recipe-categories' ||
        pathname === '/api/elaboration/ingredients' ||
        pathname === '/api/elaboration/products' ||
        /^\/api\/elaboration\/products\/[^/]+$/.test(pathname) ||
        pathname === '/api/elaboration/sold-products' ||
        pathname === '/api/elaboration/movements' ||
        pathname === '/api/elaboration/movements/pdf')
    ) {
      return true;
    }
    if (
      method === 'POST' &&
      (pathname === '/api/elaboration/categories' ||
        pathname === '/api/elaboration/ingredients' ||
        /^\/api\/elaboration\/ingredients\/[^/]+\/adjust$/.test(pathname) ||
        pathname === '/api/upload')
    ) {
      return true;
    }
    if (
      method === 'PUT' &&
      (/^\/api\/elaboration\/categories\/[^/]+$/.test(pathname) ||
        /^\/api\/elaboration\/ingredients\/[^/]+$/.test(pathname))
    ) {
      return true;
    }
    if (method === 'DELETE' && /^\/api\/elaboration\/categories\/[^/]+$/.test(pathname)) {
      return true;
    }
    return false;
  }
  if (rol === 'Cajera') {
    if (method === 'GET' && pathname === '/api/events') return true;
    if (method === 'GET' && pathname === '/api/info') return true;
    if (method === 'GET' && pathname === '/api/products') return true;
    if (method === 'GET' && pathname === '/api/categories') return true;
    if (method === 'GET' && (pathname === '/api/elaboration/products' || pathname === '/api/elaboration/recipe-categories')) return true;
    if (method === 'GET' && (pathname === '/api/shifts/status' || pathname === '/api/shifts/current-sales' || pathname === '/api/shifts/requests' || pathname === '/api/shifts/close-requests')) return true;
    if (method === 'POST' && (pathname === '/api/shifts/start' || pathname === '/api/shifts/recount' || pathname === '/api/shifts/end' || pathname === '/api/shifts/requests' || pathname === '/api/shifts/close-requests')) return true;
    if (method === 'POST' && /^\/api\/shifts\/requests\/[^/]+\/(cancel|accept|reject-inventory)$/.test(pathname)) return true;
    if (method === 'POST' && /^\/api\/shifts\/close-requests\/[^/]+\/cancel$/.test(pathname)) return true;
    if (method === 'POST' && pathname === '/api/sales') return true;
    // Restaurante: ver mesas, consultar lo consumido en una cuenta, reabrir mesa pendiente y cobrar (sin abrir subcuentas ni editar consumos)
    if (method === 'GET' && (pathname === '/api/restaurant/overview' || /^\/api\/restaurant\/accounts\/[^/]+$/.test(pathname) || pathname === '/api/kds/orders')) return true;
    if (method === 'POST' && /^\/api\/restaurant\/accounts\/[^/]+\/(checkout|reopen)$/.test(pathname)) return true;
    return false;
  }
  if (rol === 'Camarero') {
    if (method === 'GET' && pathname === '/api/events') return true;
    if (method === 'GET' && pathname === '/api/info') return true;
    if (method === 'GET' && (pathname === '/api/products' || pathname === '/api/categories' || pathname === '/api/elaboration/products' || pathname === '/api/elaboration/recipe-categories')) return true;
    if (method === 'GET' && (pathname === '/api/restaurant/overview' || /^\/api\/restaurant\/accounts\/[^/]+$/.test(pathname) || pathname === '/api/kds/orders')) return true;
    if (method === 'POST' && /^\/api\/restaurant\/tables\/[^/]+\/open$/.test(pathname)) return true;
    if (method === 'POST' && /^\/api\/restaurant\/accounts\/[^/]+\/(items|send-kitchen|request-bill|transfer|split|cancel)$/.test(pathname)) return true;
    if (method === 'POST' && /^\/api\/restaurant\/accounts\/[^/]+\/items\/[^/]+\/deliver$/.test(pathname)) return true;
    if (method === 'POST' && /^\/api\/kds\/orders\/[^/]+\/waiter-deliver$/.test(pathname)) return true;
    if ((method === 'PUT' || method === 'DELETE') && /^\/api\/restaurant\/accounts\/[^/]+\/items\/[^/]+$/.test(pathname)) return true;
    return false;
  }
  if (rol === 'Cocinero' || rol === 'Bartender') {
    if (method === 'GET' && pathname === '/api/events') return true;
    if (method === 'GET' && pathname === '/api/info') return true;
    if (method === 'GET' && (pathname === '/api/products' || pathname === '/api/kds/orders')) return true;
    if (
      method === 'PATCH' &&
      (/^\/api\/kds\/orders\/[^/]+\/status$/.test(pathname) ||
        /^\/api\/kds\/order-items\/[^/]+\/status$/.test(pathname))
    ) {
      return true;
    }
    return false;
  }
  return false;
}

function shapeShiftStateForUser(state, user) {
  const safeState = state || {
    activeShift: null,
    history: [],
    requests: [],
    pendingRequests: [],
    closeRequests: [],
    pendingCloseRequests: []
  };
  const allRequests = Array.isArray(safeState.requests) ? safeState.requests : [];
  const allCloseRequests = Array.isArray(safeState.closeRequests) ? safeState.closeRequests : [];
  const activeShift = safeState.activeShift || null;

  if (user?.rol === 'Cajera') {
    const ownRequests = allRequests.filter((r) => r.userId === user.id);
    const activeRequest =
      ownRequests.find((r) => r.estado === 'approved' || r.estado === 'pending') || null;
    const ownCloseRequests = allCloseRequests.filter((r) => r.userId === user.id);
    const activeCloseRequest =
      (activeShift
        ? ownCloseRequests.find((r) => r.turnoId === activeShift.id && r.estado === 'pending')
        : null) || null;
    const latestCloseRequest =
      (activeShift
        ? ownCloseRequests.find((r) => r.turnoId === activeShift.id)
        : ownCloseRequests[0]) || null;

    return {
      activeShift,
      history: safeState.history || [],
      requests: ownRequests,
      pendingRequests: ownRequests.filter((r) => r.estado === 'pending'),
      activeRequest,
      latestRequest: ownRequests[0] || null,
      closeRequests: ownCloseRequests,
      pendingCloseRequests: ownCloseRequests.filter((r) => r.estado === 'pending'),
      activeCloseRequest,
      latestCloseRequest
    };
  }
  const pendingRequests = allRequests.filter((r) => r.estado === 'pending');
  const pendingCloseRequests = allCloseRequests.filter((r) => r.estado === 'pending');
  return {
    activeShift,
    history: safeState.history || [],
    requests: allRequests,
    pendingRequests,
    activeRequest: allRequests.find((r) => r.estado === 'approved') || null,
    latestRequest: allRequests[0] || null,
    closeRequests: allCloseRequests,
    pendingCloseRequests,
    activeCloseRequest: pendingCloseRequests[0] || null,
    latestCloseRequest: allCloseRequests[0] || null
  };
}

const ALLOWED_SSE_EVENTS = new Set([
  'products:changed',
  'sales:changed',
  'inventory:changed',
  'shift:changed',
  'categories:changed',
  'elaboration:changed',
  'tables:changed',
  'kds:changed',
  'config:changed',
  'system:status'
]);

function createSseHub() {
  const clients = new Set();

  function addClient(req, res, { userId, rol, token, currentDbStatus = null }) {
    req.setTimeout?.(0);
    res.setTimeout?.(0);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.flushHeaders?.();

    const heartbeatMs = Math.max(100, Number(process.env.SSE_HEARTBEAT_MS) || 25000);
    let closed = false;
    let heartbeatTimer = null;

    const cleanup = (endResponse = false) => {
      if (closed) return;
      closed = true;
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      clients.delete(entry);
      if (endResponse && !res.writableEnded && !res.destroyed) {
        try {
          res.end();
        } catch {
          // Ignorar errores al cerrar un stream ya cerrado
        }
      }
    };

    const entry = {
      res,
      userId,
      rol,
      token,
      cleanup
    };
    clients.add(entry);

    const writeSafe = (chunk) => {
      if (closed || res.writableEnded || res.destroyed) {
        cleanup(false);
        return false;
      }
      try {
        res.write(chunk);
        return true;
      } catch {
        cleanup(false);
        return false;
      }
    };

    const dbConnected =
      currentDbStatus && typeof currentDbStatus.connected === 'boolean'
        ? currentDbStatus.connected
        : null;
    const initialStatus = dbConnected === false ? 'degraded' : 'online';

    // Configurar reconexión automática del navegador y confirmación inicial sin datos sensibles
    writeSafe('retry: 3000\n');
    writeSafe(
      `event: connected\ndata: ${JSON.stringify({
        ok: true,
        ts: new Date().toISOString(),
        dbConnected,
        status: initialStatus
      })}\n\n`
    );

    // Si PostgreSQL ya se encuentra degradado al conectarse el equipo, notificarle únicamente a ese cliente
    if (dbConnected === false) {
      writeSafe(
        `event: system:status\ndata: ${JSON.stringify({
          type: 'system:status',
          dbConnected: false,
          status: 'degraded',
          timestamp: currentDbStatus.lastErrorAt || new Date().toISOString()
        })}\n\n`
      );
    }

    heartbeatTimer = setInterval(() => {
      writeSafe(`: heartbeat ${Date.now()}\n\n`);
    }, heartbeatMs);
    heartbeatTimer.unref?.();

    req.on('close', () => cleanup(false));
    req.on('error', () => cleanup(false));
    res.on('close', () => cleanup(false));
    res.on('error', () => cleanup(false));
  }

  function broadcast(eventName, payload = {}) {
    if (!ALLOWED_SSE_EVENTS.has(eventName) || clients.size === 0) return;
    const safePayload =
      eventName === 'system:status'
        ? {
            type: 'system:status',
            dbConnected: Boolean(payload.dbConnected),
            status: payload.dbConnected ? 'online' : 'degraded',
            timestamp: String(payload.timestamp || new Date().toISOString())
          }
        : {
            type: eventName,
            ts: new Date().toISOString(),
            action: String(payload.action || 'updated'),
            ...(payload.id ? { id: String(payload.id) } : {}),
            ...(eventName === 'tables:changed' && payload.action === 'account-checked-out'
              ? {
                  mesaNombre: String(payload.mesaNombre || ''),
                  areaNombre: String(payload.areaNombre || ''),
                  numeroCuenta: String(payload.numeroCuenta || ''),
                  etiqueta: String(payload.etiqueta || ''),
                  numeroTicket: String(payload.numeroTicket || ''),
                  total: Number(payload.total || 0),
                  cobradoPor: String(payload.cobradoPor || '')
                }
              : {})
          };
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(safePayload)}\n\n`;
    for (const client of Array.from(clients)) {
      if (client.res.writableEnded || client.res.destroyed) {
        client.cleanup(false);
        continue;
      }
      try {
        client.res.write(frame);
      } catch {
        client.cleanup(false);
      }
    }
  }

  function closeForToken(token) {
    if (!token) return;
    for (const client of Array.from(clients)) {
      if (client.token === token) {
        client.cleanup(true);
      }
    }
  }

  function closeAll() {
    for (const client of Array.from(clients)) {
      client.cleanup(true);
    }
  }

  return {
    addClient,
    broadcast,
    closeForToken,
    closeAll,
    getClientCount: () => clients.size
  };
}

function createDbHealthMonitor({ sseHub, intervalMs } = {}) {
  const rawInterval =
    intervalMs !== undefined
      ? intervalMs
      : process.env.DB_HEALTH_CHECK_INTERVAL_MS !== undefined
        ? process.env.DB_HEALTH_CHECK_INTERVAL_MS
        : 15000;
  const parsedInterval = Number(rawInterval);

  let lastPublishedConnected = db.getConnectionStatus().connected;
  let timer = null;
  let checking = false;
  let stopped = false;

  const publishIfChanged = (connStatus) => {
    if (stopped || !connStatus) return false;
    const nextConnected = connStatus.connected;
    if (nextConnected === null || nextConnected === undefined) return false;

    if (lastPublishedConnected === null) {
      lastPublishedConnected = nextConnected;
      if (nextConnected === false) {
        sseHub?.broadcast('system:status', {
          dbConnected: false,
          timestamp: connStatus.lastErrorAt || new Date().toISOString()
        });
        return true;
      }
      return false;
    }

    if (nextConnected === lastPublishedConnected) return false;
    lastPublishedConnected = nextConnected;
    sseHub?.broadcast('system:status', {
      dbConnected: nextConnected,
      timestamp:
        (nextConnected ? connStatus.lastConnectedAt : connStatus.lastErrorAt) ||
        new Date().toISOString()
    });
    return true;
  };

  const unsubscribe = db.onConnectionStatusChange((snapshot) => {
    publishIfChanged(snapshot);
  });

  const checkOnce = async () => {
    if (stopped || checking) return db.getConnectionStatus();
    checking = true;
    try {
      const status = await db.recoverConnection();
      publishIfChanged(status);
      return status;
    } finally {
      checking = false;
    }
  };

  if (Number.isFinite(parsedInterval) && parsedInterval > 0) {
    const effectiveMs = Math.max(50, parsedInterval);
    timer = setInterval(() => {
      checkOnce().catch(() => {});
    }, effectiveMs);
    timer.unref?.();
  }

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    unsubscribe();
  };

  return {
    checkOnce,
    publishIfChanged,
    stop,
    getLastPublishedConnected: () => lastPublishedConnected
  };
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function sendError(res, statusCode, message) {
  sendJson(res, statusCode, { error: message });
}

function sanitizeClientMessage(rawMessage) {
  return String(rawMessage || 'Error interno del servidor.')
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[conexion-oculta]')
    .replace(/password\s*=\s*[^\s;]+/gi, 'password=***');
}

function sanitizeHealthError(err) {
  if (!err) return null;
  const classified = db.classifyPgError(err);
  if (classified.isConnectionError || err?.code === 'DB_UNAVAILABLE') {
    return 'PostgreSQL no está accesible en este momento.';
  }
  const msg = String(err.message || '');
  if (/sasl|scram|password|authentication/i.test(msg)) {
    return 'PostgreSQL rechazó la conexión por configuración o autenticación.';
  }
  return sanitizeClientMessage(msg) || 'PostgreSQL no disponible.';
}

function sendRouteError(res, err, fallbackStatus = 400) {
  const classified = db.classifyPgError(err);
  if (
    err?.code === 'DB_UNAVAILABLE' ||
    err?.statusCode === 503 ||
    classified.isConnectionError ||
    (!classified.isBusinessError && classified.isRetryableSafe)
  ) {
    const safeMsg =
      err?.code === 'DB_UNAVAILABLE' && err.message
        ? sanitizeClientMessage(err.message)
        : 'La base de datos PostgreSQL no está disponible temporalmente. Intenta nuevamente en unos segundos.';
    return sendJson(res, 503, {
      error: safeMsg,
      code: 'DB_UNAVAILABLE',
      retryable: true
    });
  }

  const status = Number.isInteger(err?.statusCode) ? err.statusCode : fallbackStatus;
  if (err?.code === 'PRODUCT_VERSION_CONFLICT' || (status === 409 && err?.currentProduct)) {
    return sendJson(res, 409, {
      error: sanitizeClientMessage(err.message),
      code: 'PRODUCT_VERSION_CONFLICT',
      currentProduct: err.currentProduct || null
    });
  }

  return sendError(res, status, sanitizeClientMessage(err?.message));
}

function readRequestBody(req, maxBytes = MAX_JSON_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('El archivo o petición supera el tamaño máximo permitido.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody(req) {
  const buf = await readRequestBody(req);
  if (!buf.length) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    throw new Error('JSON inválido en la petición.');
  }
}

function safeServeFile(res, baseDir, relPath, downloadName = null) {
  const cleanRel = decodeURIComponent(relPath).replace(/^\/+/, '');
  const resolved = path.resolve(baseDir, cleanRel);
  if (!resolved.startsWith(path.resolve(baseDir) + path.sep) && resolved !== path.resolve(baseDir)) {
    sendError(res, 403, 'Acceso denegado');
    return;
  }
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    sendError(res, 404, 'Archivo no encontrado');
    return;
  }
  const ext = path.extname(resolved).toLowerCase();
  const headers = {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream'
  };
  if (ext === '.html' || ext === '.css' || ext === '.js') {
    headers['Cache-Control'] = 'no-store, no-cache, must-revalidate';
  }
  if (downloadName) {
    headers['Content-Disposition'] = `attachment; filename="${downloadName}"`;
  }
  res.writeHead(200, headers);
  fs.createReadStream(resolved).pipe(res);
}

function sanitizeImageFilename(originalName, fallbackExt = '.png') {
  const parsed = path.parse(String(originalName || 'imagen'));
  const ext = ALLOWED_IMAGE_EXT.has(parsed.ext.toLowerCase()) ? parsed.ext.toLowerCase() : fallbackExt;
  const slug = parsed.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'producto';
  const unique = crypto.randomBytes(4).toString('hex');
  return `${slug}-${unique}${ext}`;
}

function extFromMime(mime) {
  const map = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/svg+xml': '.svg'
  };
  return map[String(mime || '').toLowerCase()] || null;
}

function formatTicketStamp(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds())
  ].join('');
}

function parseSalePayload(body, req = null) {
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    const err = new Error('La cesta está vacía. Añade al menos un artículo.');
    err.statusCode = 400;
    throw err;
  }

  const items = [];
  let total = 0;

  for (const raw of rawItems) {
    const cantidad = Number(raw.cantidad);
    const precio = storage.roundCurrency(Number(raw.precio));
    const producto = String(raw.producto || '').trim();
    if (!producto || !Number.isFinite(cantidad) || cantidad <= 0 || !Number.isFinite(precio) || precio < 0) {
      const err = new Error('Hay un artículo inválido en la cesta.');
      err.statusCode = 400;
      throw err;
    }
    const subtotal = storage.roundCurrency(cantidad * precio);
    total = storage.roundCurrency(total + subtotal);
    const rawId = raw.id ? String(raw.id).trim() : '';
    const rawElabId = raw.elaboratedProductId ? String(raw.elaboratedProductId).trim() : '';
    const isElaborated =
      raw.itemType === 'elaborated' || Boolean(rawElabId) || rawId.startsWith('elab:');
    const resolvedElabId = isElaborated
      ? rawElabId || (rawId.startsWith('elab:') ? rawId.slice('elab:'.length) : '')
      : null;
    const isService = !isElaborated && (raw.itemType === 'service' || !rawId || rawId.startsWith('service:'));
    const itemId = !isElaborated && !isService ? rawId : null;
    items.push({
      id: itemId,
      itemType: isElaborated ? 'elaborated' : isService ? 'service' : 'physical',
      elaboratedProductId: resolvedElabId || null,
      ...(isElaborated && (raw.destinoKds === 'bar' || raw.destinoKds === 'cocina')
        ? { destinoKds: raw.destinoKds }
        : {}),
      producto,
      descripcion: String(raw.descripcion || '').trim(),
      observaciones: String(raw.observaciones || '').trim(),
      precio,
      ...(raw.precioCosto !== undefined && Number.isFinite(Number(raw.precioCosto))
        ? { precioCosto: storage.roundCurrency(Number(raw.precioCosto)) }
        : {}),
      cantidad,
      subtotal
    });
  }

  const metodoPago = ['efectivo', 'tarjeta', 'transferencia', 'bizum', 'otro'].includes(body.metodoPago)
    ? body.metodoPago
    : 'efectivo';

  let efectivoRecibido = null;
  let cambio = null;
  if (metodoPago === 'efectivo') {
    if (body.efectivoRecibido === null || body.efectivoRecibido === undefined || body.efectivoRecibido === '') {
      const err = new Error('Debes indicar el dinero entregado para completar la venta en efectivo.');
      err.statusCode = 400;
      throw err;
    }
    const recibido = storage.roundCurrency(Number(body.efectivoRecibido));
    if (!Number.isFinite(recibido) || recibido < total) {
      const err = new Error('El dinero entregado no puede ser menor que el total de la venta.');
      err.statusCode = 400;
      throw err;
    }
    efectivoRecibido = recibido;
    cambio = storage.roundCurrency(recibido - total);
  }

  const rawRequestId = body?.clientRequestId ?? req?.headers?.['idempotency-key'];
  const clientRequestId =
    rawRequestId !== undefined && rawRequestId !== null
      ? String(rawRequestId).trim().slice(0, 128) || null
      : null;

  return {
    items,
    total,
    metodoPago,
    efectivoRecibido,
    cambio,
    notas: String(body.notas || '').trim(),
    enviarAElaborar: Boolean(body?.enviarAElaborar),
    clientRequestId
  };
}

function sendDownloadText(res, statusCode, content, contentType, downloadName) {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Content-Disposition': `attachment; filename="${downloadName}"`,
    'Cache-Control': 'no-store'
  });
  res.end(content);
}

async function handleApi(req, res, urlObj, sessions, sseHub) {
  const method = req.method;
  const pathname = urlObj.pathname;

  if (method === 'GET' && pathname === '/api/health') {
    const frontendDir = resolveFrontendDir();
    const uiReady = fs.existsSync(path.join(frontendDir, 'index.html'));
    const startedNs = process.hrtime.bigint();
    try {
      const dbInfo = await db.checkConnection();
      const latencyMs = Number((Number(process.hrtime.bigint() - startedNs) / 1e6).toFixed(2));
      const connStatus = db.getConnectionStatus();
      return sendJson(res, 200, {
        ok: true,
        status: 'online',
        db: 'postgresql',
        dbConnected: true,
        database: dbInfo.database,
        latencyMs,
        initialized: initStatus === 'ready',
        initialization: {
          status: initStatus,
          ready: initStatus === 'ready',
          error: initError
        },
        pool: connStatus.pool,
        lastError: null,
        timestamp: new Date().toISOString(),
        uiReady
      });
    } catch (err) {
      const latencyMs = Number((Number(process.hrtime.bigint() - startedNs) / 1e6).toFixed(2));
      const connStatus = db.getConnectionStatus();
      const classified = db.classifyPgError(err);
      const lastErrSource = connStatus.lastError || err;
      return sendJson(res, 503, {
        ok: false,
        status: 'degraded',
        db: 'postgresql',
        dbConnected: false,
        code: 'DB_UNAVAILABLE',
        retryable: true,
        error: sanitizeHealthError(err),
        latencyMs,
        initialized: initStatus === 'ready',
        initialization: {
          status: initStatus,
          ready: initStatus === 'ready',
          error: initError
        },
        pool: connStatus.pool,
        lastError: {
          code: connStatus.lastError?.code || classified.code || 'DB_UNAVAILABLE',
          category: connStatus.lastError?.category || classified.category,
          timestamp: connStatus.lastError?.timestamp || new Date().toISOString(),
          message: sanitizeHealthError(lastErrSource)
        },
        timestamp: new Date().toISOString(),
        uiReady
      });
    }
  }

  const sessionInfo = await getSessionUser(req, sessions);
  const currentUser = sessionInfo ? sessionInfo.user : null;

  // Autenticación
  if (method === 'GET' && pathname === '/api/auth/status') {
    const [usersExist, rawShiftState] = await Promise.all([
      storage.hasUsers(),
      currentUser
        ? storage.getShiftState()
        : Promise.resolve({ activeShift: null, history: [], requests: [], pendingRequests: [] })
    ]);
    return sendJson(res, 200, {
      needsSetup: !usersExist,
      authenticated: Boolean(currentUser),
      user: currentUser,
      shiftState: currentUser ? shapeShiftStateForUser(rawShiftState, currentUser) : rawShiftState
    });
  }

  if (method === 'POST' && pathname === '/api/auth/bootstrap') {
    if (await storage.hasUsers()) {
      return sendError(res, 403, 'Ya existen usuarios registrados. Inicia sesión.');
    }
    const body = await readJsonBody(req);
    try {
      const created = await storage.createUser({ ...body, rol: 'Administrador', activo: true });
      const token = crypto.randomBytes(24).toString('hex');
      sessions.set(token, created.id);
      return sendJson(
        res,
        201,
        { user: created },
        { 'Set-Cookie': buildSessionCookie(token, req) }
      );
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    try {
      const user = await storage.authenticateUser(body.usuario, body.contrasena);
      const token = crypto.randomBytes(24).toString('hex');
      sessions.set(token, user.id);
      const rawShiftState = await storage.getShiftState();
      const shiftState = shapeShiftStateForUser(rawShiftState, user);
      return sendJson(
        res,
        200,
        { user, shiftState },
        { 'Set-Cookie': buildSessionCookie(token, req) }
      );
    } catch (err) {
      return sendRouteError(res, err, 401);
    }
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    if (sessionInfo?.token) {
      sessions.delete(sessionInfo.token);
      sseHub?.closeForToken(sessionInfo.token);
    }
    return sendJson(
      res,
      200,
      { ok: true },
      { 'Set-Cookie': buildSessionCookie('', req, { clear: true }) }
    );
  }

  // Exigir sesión y permiso de rol para cualquier otra ruta API
  if (!currentUser) {
    return sendError(res, 401, 'Debes iniciar sesión para continuar.');
  }
  if (!isRoleAllowed(currentUser.rol, method, pathname)) {
    return sendError(res, 403, 'Tu rol no tiene permiso para realizar esta acción.');
  }

  // Sincronización en tiempo real mediante Server-Sent Events (SSE)
  if (method === 'GET' && pathname === '/api/events') {
    sseHub?.addClient(req, res, {
      userId: currentUser.id,
      rol: currentUser.rol,
      token: sessionInfo?.token || null,
      currentDbStatus: db.getConnectionStatus()
    });
    return;
  }

  // Info del sistema y rutas en disco
  if (method === 'GET' && pathname === '/api/info') {
    const config = await storage.getConfig();
    const dbCfg = db.getDbConfig();
    return sendJson(res, 200, {
      storageEngine: 'postgresql',
      database: dbCfg,
      config,
      networkUrls: getLocalNetworkUrls(PORT),
      paths: {
        database: `${dbCfg.database} (${dbCfg.host}${dbCfg.port ? ':' + dbCfg.port : ''})`,
        dataDir: storage.DATA_DIR,
        imagesDir: storage.IMAGES_DIR,
        ticketsDir: storage.TICKETS_DIR
      }
    });
  }

  // Configuración
  if (method === 'GET' && pathname === '/api/config') {
    return sendJson(res, 200, await storage.getConfig());
  }

  if (method === 'PUT' && pathname === '/api/config') {
    const body = await readJsonBody(req);
    const updated = await storage.saveConfig(body);
    sseHub?.broadcast('config:changed', { action: 'updated' });
    return sendJson(res, 200, updated);
  }

  // Turnos de caja
  if (method === 'GET' && pathname === '/api/shifts/status') {
    const state = await storage.getShiftState();
    return sendJson(res, 200, shapeShiftStateForUser(state, currentUser));
  }

  if (method === 'GET' && pathname === '/api/shifts/requests') {
    const state = await storage.getShiftState();
    const shaped = shapeShiftStateForUser(state, currentUser);
    return sendJson(res, 200, {
      requests: shaped.requests,
      pendingRequests: shaped.pendingRequests,
      activeRequest: shaped.activeRequest,
      latestRequest: shaped.latestRequest,
      activeShift: shaped.activeShift
    });
  }

  if (method === 'POST' && pathname === '/api/shifts/requests') {
    const body = await readJsonBody(req);
    try {
      const { request, created } = await storage.createShiftRequest(currentUser, {
        notas: body.notas
      });
      const state = shapeShiftStateForUser(await storage.getShiftState(), currentUser);
      if (created) {
        sseHub?.broadcast('shift:changed', { action: 'request-created', id: request.id });
      }
      return sendJson(res, created ? 201 : 200, { request, created, ...state });
    } catch (err) {
      return sendRouteError(res, err, 409);
    }
  }

  const approveReqMatch = pathname.match(/^\/api\/shifts\/requests\/([^/]+)\/(approve|assign-inventory)$/);
  if (method === 'POST' && approveReqMatch) {
    const reqId = decodeURIComponent(approveReqMatch[1]);
    const body = await readJsonBody(req);
    try {
      const request = await storage.approveShiftRequest(reqId, currentUser, {
        notas: body.notas,
        inventarioItems: body.inventarioItems,
        fondoInicial: body.fondoInicial
      });
      const state = shapeShiftStateForUser(await storage.getShiftState(), currentUser);
      sseHub?.broadcast('shift:changed', { action: 'inventory-assigned', id: request.id });
      return sendJson(res, 200, { request, ...state });
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  const acceptInvMatch = pathname.match(/^\/api\/shifts\/requests\/([^/]+)\/accept$/);
  if (method === 'POST' && acceptInvMatch) {
    const reqId = decodeURIComponent(acceptInvMatch[1]);
    try {
      const result = await storage.acceptShiftRequestInventory(reqId, currentUser);
      const state = shapeShiftStateForUser(await storage.getShiftState(), currentUser);
      sseHub?.broadcast('shift:changed', { action: 'started', id: result.activeShift?.id });
      if (result.stockAdjusted) {
        sseHub?.broadcast('products:changed', { action: 'stock-updated' });
        sseHub?.broadcast('inventory:changed', { action: 'shift-assignment' });
      }
      return sendJson(res, 200, {
        activeShift: result.activeShift,
        request: result.request,
        stockAdjusted: result.stockAdjusted,
        ...state
      });
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  const rejectInvMatch = pathname.match(/^\/api\/shifts\/requests\/([^/]+)\/reject-inventory$/);
  if (method === 'POST' && rejectInvMatch) {
    const reqId = decodeURIComponent(rejectInvMatch[1]);
    const body = await readJsonBody(req);
    try {
      const request = await storage.rejectShiftRequestInventory(reqId, currentUser, {
        motivo: body.motivo || body.notas
      });
      const state = shapeShiftStateForUser(await storage.getShiftState(), currentUser);
      sseHub?.broadcast('shift:changed', { action: 'inventory-rejected', id: request.id });
      return sendJson(res, 200, { request, ...state });
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  const rejectReqMatch = pathname.match(/^\/api\/shifts\/requests\/([^/]+)\/reject$/);
  if (method === 'POST' && rejectReqMatch) {
    const reqId = decodeURIComponent(rejectReqMatch[1]);
    const body = await readJsonBody(req);
    try {
      const request = await storage.rejectShiftRequest(reqId, currentUser, {
        notas: body.notas
      });
      const state = shapeShiftStateForUser(await storage.getShiftState(), currentUser);
      sseHub?.broadcast('shift:changed', { action: 'request-rejected', id: request.id });
      return sendJson(res, 200, { request, ...state });
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  const cancelReqMatch = pathname.match(/^\/api\/shifts\/requests\/([^/]+)\/cancel$/);
  if (method === 'POST' && cancelReqMatch) {
    const reqId = decodeURIComponent(cancelReqMatch[1]);
    try {
      const request = await storage.cancelShiftRequest(reqId, currentUser);
      const state = shapeShiftStateForUser(await storage.getShiftState(), currentUser);
      sseHub?.broadcast('shift:changed', { action: 'request-cancelled', id: request.id });
      return sendJson(res, 200, { request, ...state });
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  // Solicitudes de cierre de turno (cuadre de caja)
  const closePdfMatch = pathname.match(/^\/api\/shifts\/close-requests\/([^/]+)\/pdf$/);
  if (method === 'GET' && closePdfMatch) {
    const reqId = decodeURIComponent(closePdfMatch[1]);
    const closeRequest = await storage.getShiftCloseRequestById(reqId);
    if (!closeRequest) {
      return sendError(res, 404, 'Solicitud de cierre de turno no encontrada.');
    }
    const [config, products] = await Promise.all([storage.getConfig(), storage.getProducts()]);
    const pdfBuffer = await generateShiftClosePdfBuffer(closeRequest, config, products);
    const datePart = String(closeRequest.creadoEn || new Date().toISOString()).slice(0, 10);
    const userPart = String(closeRequest.usuario || 'cajera')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'cajera';
    const fileName = `cierre-caja-${datePart}-${userPart}.pdf`;
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Length': pdfBuffer.length,
      'Content-Disposition': `inline; filename="${fileName}"`,
      'Cache-Control': 'no-store'
    });
    res.end(pdfBuffer);
    return;
  }

  if (method === 'GET' && pathname === '/api/shifts/close-requests') {
    const state = shapeShiftStateForUser(await storage.getShiftState(), currentUser);
    return sendJson(res, 200, {
      closeRequests: state.closeRequests,
      pendingCloseRequests: state.pendingCloseRequests,
      activeCloseRequest: state.activeCloseRequest,
      latestCloseRequest: state.latestCloseRequest,
      activeShift: state.activeShift
    });
  }

  if (method === 'POST' && pathname === '/api/shifts/close-requests') {
    const body = await readJsonBody(req);
    try {
      const closeRequest = await storage.createShiftCloseRequest(currentUser, {
        dineroActual: body.dineroActual,
        desgloseBilletes: body.desgloseBilletes,
        notas: body.notas
      });
      const state = shapeShiftStateForUser(await storage.getShiftState(), currentUser);
      sseHub?.broadcast('shift:changed', { action: 'close-request-created', id: closeRequest.id });
      return sendJson(res, 201, { closeRequest, ...state });
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  const approveCloseMatch = pathname.match(/^\/api\/shifts\/close-requests\/([^/]+)\/approve$/);
  if (method === 'POST' && approveCloseMatch) {
    const reqId = decodeURIComponent(approveCloseMatch[1]);
    const body = await readJsonBody(req);
    try {
      const result = await storage.approveShiftCloseRequest(reqId, currentUser, {
        notas: body.notas
      });
      const state = shapeShiftStateForUser(result, currentUser);
      sseHub?.broadcast('shift:changed', { action: 'ended', id: result.closedShift?.id });
      return sendJson(res, 200, {
        closedShift: result.closedShift,
        closeRequest: result.closeRequest,
        ...state
      });
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  const rejectCloseMatch = pathname.match(/^\/api\/shifts\/close-requests\/([^/]+)\/reject$/);
  if (method === 'POST' && rejectCloseMatch) {
    const reqId = decodeURIComponent(rejectCloseMatch[1]);
    const body = await readJsonBody(req);
    try {
      const closeRequest = await storage.rejectShiftCloseRequest(reqId, currentUser, {
        notas: body.notas
      });
      const state = shapeShiftStateForUser(await storage.getShiftState(), currentUser);
      sseHub?.broadcast('shift:changed', { action: 'close-request-rejected', id: closeRequest.id });
      return sendJson(res, 200, { closeRequest, ...state });
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  const cancelCloseMatch = pathname.match(/^\/api\/shifts\/close-requests\/([^/]+)\/cancel$/);
  if (method === 'POST' && cancelCloseMatch) {
    const reqId = decodeURIComponent(cancelCloseMatch[1]);
    try {
      const closeRequest = await storage.cancelShiftCloseRequest(reqId, currentUser);
      const state = shapeShiftStateForUser(await storage.getShiftState(), currentUser);
      sseHub?.broadcast('shift:changed', { action: 'close-request-cancelled', id: closeRequest.id });
      return sendJson(res, 200, { closeRequest, ...state });
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  if (method === 'GET' && pathname === '/api/shifts/current-sales') {
    const shiftState = await storage.getShiftState();
    const active = shiftState.activeShift;
    if (!active || (currentUser.rol === 'Cajera' && active.userId !== currentUser.id)) {
      return sendJson(res, 200, { activeShift: null, sales: [] });
    }
    const shiftSales = await storage.getSales(active.id);
    return sendJson(res, 200, { activeShift: active, sales: shiftSales });
  }

  if (method === 'POST' && pathname === '/api/shifts/start') {
    const body = await readJsonBody(req);
    try {
      const shift = await storage.startShift(currentUser, {
        countedItems: body.countedItems,
        fondoInicial: body.fondoInicial,
        chequeoNotas: body.chequeoNotas
      });
      const state = shapeShiftStateForUser(await storage.getShiftState(), currentUser);
      sseHub?.broadcast('shift:changed', { action: 'started', id: shift.id });
      return sendJson(res, 200, { activeShift: shift, ...state });
    } catch (err) {
      return sendRouteError(res, err, 409);
    }
  }

  if (method === 'POST' && pathname === '/api/shifts/recount') {
    const body = await readJsonBody(req);
    try {
      const result = await storage.recountShiftTransaction(
        currentUser,
        {
          reconteoItems: body.reconteoItems,
          metodoPago: body.metodoPago,
          notas: body.notas
        },
        generateSalePdf
      );
      sseHub?.broadcast('shift:changed', { action: 'recounted', id: result?.activeShift?.id });
      if (result?.recountSale) {
        sseHub?.broadcast('sales:changed', { action: 'recount-sale', id: result.recountSale.id });
        sseHub?.broadcast('products:changed', { action: 'stock-updated' });
        sseHub?.broadcast('inventory:changed', { action: 'recount-sale' });
      }
      return sendJson(res, 200, result);
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  if (method === 'POST' && pathname === '/api/shifts/end') {
    const body = await readJsonBody(req);
    try {
      const result = await storage.endShiftTransaction(
        currentUser,
        {
          notas: body.notas,
          reconteoItems: body.reconteoItems,
          metodoPagoCierre: body.metodoPagoCierre,
          dineroActual: body.dineroActual,
          desgloseBilletes: body.desgloseBilletes
        },
        generateSalePdf
      );
      sseHub?.broadcast('shift:changed', { action: 'ended', id: result?.closedShift?.id });
      if (result?.recountSale) {
        sseHub?.broadcast('sales:changed', { action: 'recount-sale', id: result.recountSale.id });
        sseHub?.broadcast('products:changed', { action: 'stock-updated' });
        sseHub?.broadcast('inventory:changed', { action: 'recount-sale' });
      }
      return sendJson(res, 200, {
        ...result,
        ...shapeShiftStateForUser(result, currentUser)
      });
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  // Usuarios
  if (method === 'GET' && pathname === '/api/users') {
    return sendJson(res, 200, await storage.getUsers());
  }

  if (method === 'POST' && pathname === '/api/users') {
    const body = await readJsonBody(req);
    try {
      const created = await storage.createUser(body);
      return sendJson(res, 201, created);
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  const userMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
  if (userMatch) {
    const id = decodeURIComponent(userMatch[1]);
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      try {
        const updated = await storage.updateUser(id, body);
        if (!updated) return sendError(res, 404, 'Usuario no encontrado.');
        return sendJson(res, 200, updated);
      } catch (err) {
        return sendRouteError(res, err, 400);
      }
    }
    if (method === 'DELETE') {
      const removed = await storage.deleteUser(id);
      if (!removed) return sendError(res, 404, 'Usuario no encontrado.');
      return sendJson(res, 200, { ok: true, removed });
    }
  }

  // Categorías
  if (method === 'GET' && pathname === '/api/categories') {
    return sendJson(res, 200, await storage.getCategories());
  }

  if (method === 'POST' && pathname === '/api/categories') {
    const body = await readJsonBody(req);
    try {
      const created = await storage.createCategory({
        nombre: body.nombre,
        imagen: body.imagen
      });
      sseHub?.broadcast('categories:changed', { action: 'created', id: created.id });
      return sendJson(res, 201, created);
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  const categoryMatch = pathname.match(/^\/api\/categories\/([^/]+)$/);
  if (categoryMatch) {
    const id = decodeURIComponent(categoryMatch[1]);
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      try {
        const updated = await storage.updateCategory(id, {
          nombre: body.nombre,
          imagen: body.imagen
        });
        if (!updated) return sendError(res, 404, 'Categoría no encontrada.');
        sseHub?.broadcast('categories:changed', { action: 'updated', id: updated.id });
        sseHub?.broadcast('products:changed', { action: 'category-renamed' });
        return sendJson(res, 200, updated);
      } catch (err) {
        return sendRouteError(res, err, 400);
      }
    }
    if (method === 'DELETE') {
      const removed = await storage.deleteCategory(id);
      if (!removed) return sendError(res, 404, 'Categoría no encontrada.');
      sseHub?.broadcast('categories:changed', { action: 'deleted', id: removed.id });
      sseHub?.broadcast('products:changed', { action: 'category-deleted' });
      return sendJson(res, 200, { ok: true, removed });
    }
  }

  // Productos
  if (method === 'GET' && pathname === '/api/products') {
    return sendJson(res, 200, await storage.getProducts());
  }

  if (method === 'POST' && pathname === '/api/products') {
    const body = await readJsonBody(req);
    const nombre = String(body.producto || '').trim();
    const precio = Number(body.precio);
    const costoRaw = body.precioCosto;
    const costoTrimmed = costoRaw === undefined || costoRaw === null ? '' : String(costoRaw).trim();
    const precioCosto = costoTrimmed === '' ? NaN : Number(costoTrimmed);
    if (!nombre) {
      return sendError(res, 400, 'El nombre del producto es obligatorio.');
    }
    if (!Number.isFinite(precio) || precio < 0) {
      return sendError(res, 400, 'El precio de venta debe ser un número válido mayor o igual a 0.');
    }
    if (!Number.isFinite(precioCosto) || precioCosto < 0) {
      return sendError(res, 400, 'El precio de costo es obligatorio y debe ser un número válido mayor o igual a 0.');
    }
    const created = await storage.createProduct(body);
    sseHub?.broadcast('products:changed', { action: 'created', id: created.id });
    if (created.controlarStock && created.stock > 0) {
      sseHub?.broadcast('inventory:changed', { action: 'initial-stock', id: created.id });
    }
    if (created.categoria) {
      sseHub?.broadcast('categories:changed', { action: 'synced' });
    }
    return sendJson(res, 201, created);
  }

  if (method === 'POST' && pathname === '/api/products/sample') {
    const current = await storage.getProducts();
    if (current.length > 0) {
      return sendJson(res, 200, { added: 0, products: current });
    }
    const samples = [
      { producto: 'Café espresso', precio: 150, precioCosto: 80, descripcion: 'Café cubano recién colado.', categoria: 'Bebidas', controlarStock: true, stock: 40, stockMinimo: 8, unidad: 'ud.' },
      { producto: 'Tostada con queso', precio: 250, precioCosto: 140, descripcion: 'Pan tostado caliente con queso fundido.', categoria: 'Desayunos', controlarStock: true, stock: 25, stockMinimo: 5, unidad: 'ud.' },
      { producto: 'Jugo natural', precio: 300, precioCosto: 160, descripcion: 'Jugo de fruta fresca de temporada, 250 ml.', categoria: 'Bebidas', controlarStock: true, stock: 20, stockMinimo: 5, unidad: 'ud.' },
      { producto: 'Bocadito de jamón y queso', precio: 450, precioCosto: 250, descripcion: 'Pan suave con jamón y queso.', categoria: 'Comida', controlarStock: true, stock: 18, stockMinimo: 4, unidad: 'ud.' }
    ];
    for (const item of samples) {
      await storage.createProduct(item);
    }
    sseHub?.broadcast('products:changed', { action: 'samples-created' });
    sseHub?.broadcast('inventory:changed', { action: 'samples-created' });
    sseHub?.broadcast('categories:changed', { action: 'synced' });
    return sendJson(res, 201, { added: samples.length, products: await storage.getProducts() });
  }

  if (method === 'POST' && pathname === '/api/products/import') {
    const body = await readJsonBody(req);
    if (!Array.isArray(body.products)) {
      return sendError(res, 400, 'Formato inválido: se esperaba una lista de productos.');
    }
    const existing = await storage.getProducts();
    let importedCount = 0;
    for (const item of body.products) {
      const nombre = String(item.producto || '').trim();
      const precio = Number(item.precio);
      if (!nombre || !Number.isFinite(precio) || precio < 0) continue;
      const costoRaw = Number(item.precioCosto);
      await storage.createProduct({
        producto: nombre,
        precio,
        precioCosto: Number.isFinite(costoRaw) && costoRaw >= 0 ? costoRaw : 0,
        descripcion: item.descripcion || '',
        categoria: item.categoria || '',
        imagen: typeof item.imagen === 'string' && item.imagen.startsWith('/imagenes/') ? item.imagen : '',
        activo: item.activo !== false,
        controlarStock: item.controlarStock !== undefined ? Boolean(item.controlarStock) : true,
        stock: Number.isFinite(Number(item.stock)) ? Number(item.stock) : 0,
        stockMinimo: Number.isFinite(Number(item.stockMinimo)) ? Number(item.stockMinimo) : 5,
        unidad: item.unidad || 'ud.'
      });
      importedCount++;
    }
    if (importedCount > 0) {
      sseHub?.broadcast('products:changed', { action: 'imported' });
      sseHub?.broadcast('inventory:changed', { action: 'imported' });
      sseHub?.broadcast('categories:changed', { action: 'synced' });
    }
    return sendJson(res, 200, { imported: importedCount, total: existing.length + importedCount });
  }

  const productMatch = pathname.match(/^\/api\/products\/([^/]+)$/);
  if (productMatch) {
    const id = decodeURIComponent(productMatch[1]);
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      if (body.producto !== undefined && !String(body.producto).trim()) {
        return sendError(res, 400, 'El nombre del producto no puede quedar vacío.');
      }
      if (body.precio !== undefined) {
        const precio = Number(body.precio);
        if (!Number.isFinite(precio) || precio < 0) {
          return sendError(res, 400, 'El precio de venta debe ser un número válido mayor o igual a 0.');
        }
      }
      if (body.precioCosto !== undefined) {
        const costoTrimmed = body.precioCosto === null ? '' : String(body.precioCosto).trim();
        const precioCosto = costoTrimmed === '' ? NaN : Number(costoTrimmed);
        if (!Number.isFinite(precioCosto) || precioCosto < 0) {
          return sendError(res, 400, 'El precio de costo es obligatorio y debe ser un número válido mayor o igual a 0.');
        }
      }
      const versionRaw = body.version;
      const version =
        versionRaw === undefined || versionRaw === null || versionRaw === '' ? NaN : Number(versionRaw);
      if (!Number.isInteger(version) || version < 1) {
        return sendError(res, 400, 'La versión del producto es obligatoria y debe ser un número entero válido.');
      }
      // Ignorar stock al editar información del artículo; los cambios de stock deben usar /api/inventory/:id/adjust.
      const { stock: _ignoredStock, ...productPayload } = body || {};
      try {
        const updated = await storage.updateProduct(id, { ...productPayload, version });
        if (!updated) return sendError(res, 404, 'Artículo no encontrado.');
        sseHub?.broadcast('products:changed', { action: 'updated', id: updated.id });
        if (updated.categoria) {
          sseHub?.broadcast('categories:changed', { action: 'synced' });
        }
        return sendJson(res, 200, updated);
      } catch (err) {
        return sendRouteError(res, err, 400);
      }
    }
    if (method === 'DELETE') {
      const removed = await storage.deleteProduct(id);
      if (!removed) return sendError(res, 404, 'Artículo no encontrado.');
      sseHub?.broadcast('products:changed', { action: 'deleted', id: removed.id });
      sseHub?.broadcast('inventory:changed', { action: 'product-deleted', id: removed.id });
      return sendJson(res, 200, { ok: true, removed });
    }
  }

  // Inventario y movimientos
  if (method === 'GET' && pathname === '/api/inventory/movements') {
    return sendJson(res, 200, await storage.getInventoryMovements());
  }

  const invAdjustMatch = pathname.match(/^\/api\/inventory\/([^/]+)\/adjust$/);
  if (method === 'POST' && invAdjustMatch) {
    const id = decodeURIComponent(invAdjustMatch[1]);
    const body = await readJsonBody(req);
    try {
      const result = await storage.adjustProductStock(id, {
        mode: body.mode,
        cantidad: body.cantidad,
        motivo: body.motivo
      });
      if (!result) return sendError(res, 404, 'Artículo no encontrado.');
      sseHub?.broadcast('inventory:changed', { action: body.mode || 'adjust', id });
      sseHub?.broadcast('products:changed', { action: 'stock-adjusted', id });
      return sendJson(res, 200, result);
    } catch (err) {
      return sendRouteError(res, err, 400);
    }
  }

  // Subida de imágenes locales
  if (method === 'POST' && pathname === '/api/upload') {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    let buffer;
    let filename;
    let ext;

    if (contentType.includes('application/json')) {
      const body = await readJsonBody(req);
      const dataUrl = String(body.dataUrl || '');
      const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!match) {
        return sendError(res, 400, 'Formato de imagen inválido.');
      }
      ext = extFromMime(match[1]);
      if (!ext) {
        return sendError(res, 400, 'Tipo de imagen no permitido. Usa PNG, JPG, WEBP, GIF o SVG.');
      }
      buffer = Buffer.from(match[2], 'base64');
      filename = sanitizeImageFilename(body.filename || 'producto', ext);
    } else {
      ext = extFromMime(contentType);
      const rawName = req.headers['x-filename'] ? decodeURIComponent(String(req.headers['x-filename'])) : 'producto';
      const extFromName = path.extname(rawName).toLowerCase();
      if (!ext && ALLOWED_IMAGE_EXT.has(extFromName)) {
        ext = extFromName;
      }
      if (!ext) {
        return sendError(res, 400, 'Tipo de imagen no permitido. Usa PNG, JPG, WEBP, GIF o SVG.');
      }
      buffer = await readRequestBody(req);
      if (!buffer.length) {
        return sendError(res, 400, 'La imagen está vacía.');
      }
      filename = sanitizeImageFilename(rawName, ext);
    }

    storage.ensureDirs();
    const outPath = path.join(storage.IMAGES_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    return sendJson(res, 201, {
      url: `/imagenes/${filename}`,
      filename,
      diskPath: outPath
    });
  }

  // Ventas y generación de PDF
  if (method === 'GET' && pathname === '/api/sales') {
    return sendJson(res, 200, await storage.getSales());
  }

  if (method === 'POST' && pathname === '/api/sales') {
    const body = await readJsonBody(req);
    let parsed;
    try {
      parsed = parseSalePayload(body, req);
    } catch (err) {
      return sendError(res, err.statusCode || 400, err.message);
    }

    try {
      const saleResult = await storage.executeSaleTransaction(
        {
          items: parsed.items,
          metodoPago: parsed.metodoPago,
          efectivoRecibido: parsed.efectivoRecibido,
          cambio: parsed.cambio,
          notas: parsed.notas,
          enviarAElaborar: parsed.enviarAElaborar,
          clientRequestId: parsed.clientRequestId,
          currentUser
        },
        generateSalePdf
      );
      if (!saleResult.idempotentReplay) {
        sseHub?.broadcast('sales:changed', { action: 'created', id: saleResult.sale?.id });
        sseHub?.broadcast('products:changed', { action: 'stock-updated' });
        sseHub?.broadcast('inventory:changed', { action: 'sale', id: saleResult.sale?.id });
        if (parsed.items.some((i) => i.itemType === 'elaborated')) {
          sseHub?.broadcast('elaboration:changed', { action: 'sale', id: saleResult.sale?.id });
        }
        if (Array.isArray(saleResult.kitchenOrders) && saleResult.kitchenOrders.length > 0) {
          sseHub?.broadcast('kds:changed', {
            action: 'order-created',
            id: saleResult.kitchenOrders[0].id,
            ids: saleResult.kitchenOrders.map((o) => o.id)
          });
        }
        if (saleResult.activeShift) {
          sseHub?.broadcast('shift:changed', { action: 'sale', id: saleResult.activeShift.id });
        }
      }
      return sendJson(res, saleResult.idempotentReplay ? 200 : 201, saleResult);
    } catch (err) {
      return sendRouteError(res, err, 409);
    }
  }

  const saleMatch = pathname.match(/^\/api\/sales\/([^/]+)$/);
  if (saleMatch && method === 'PUT') {
    const saleId = decodeURIComponent(saleMatch[1]);
    const body = await readJsonBody(req);
    let parsed;
    try {
      parsed = parseSalePayload(body);
    } catch (err) {
      return sendError(res, err.statusCode || 400, err.message);
    }

    const editorName = `${currentUser.nombre} ${currentUser.apellido}`.trim() || currentUser.usuario;
    try {
      const result = await storage.editSaleTransaction(
        saleId,
        parsed,
        editorName,
        generateSalePdf
      );
      if (!result) return sendError(res, 404, 'Venta no encontrada.');
      sseHub?.broadcast('sales:changed', { action: 'updated', id: saleId });
      sseHub?.broadcast('products:changed', { action: 'stock-updated' });
      sseHub?.broadcast('inventory:changed', { action: 'sale-edited', id: saleId });
      sseHub?.broadcast('shift:changed', { action: 'sale-edited' });
      return sendJson(res, 200, result);
    } catch (err) {
      return sendRouteError(res, err, 409);
    }
  }

  // Exportaciones desde PostgreSQL
  if (method === 'GET' && pathname === '/api/export/ventas.csv') {
    const csv = await storage.buildSalesCsv();
    return sendDownloadText(res, 200, csv, 'text/csv; charset=utf-8', 'ventas-tpv.csv');
  }
  if (method === 'GET' && pathname === '/api/export/ventas.json') {
    const json = JSON.stringify(await storage.getSales(), null, 2);
    return sendDownloadText(res, 200, json, 'application/json; charset=utf-8', 'ventas-tpv.json');
  }
  if (method === 'GET' && pathname === '/api/export/productos.json') {
    const json = JSON.stringify(await storage.getProducts(), null, 2);
    return sendDownloadText(res, 200, json, 'application/json; charset=utf-8', 'productos-tpv.json');
  }
  if (method === 'GET' && pathname === '/api/export/inventario.pdf') {
    const [movements, config] = await Promise.all([
      storage.getInventoryMovements(),
      storage.getConfig()
    ]);
    const pdfBuffer = await generateInventoryMovementsPdfBuffer(movements, config);
    const disposition = urlObj.searchParams.get('download') === '1' ? 'attachment' : 'inline';
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Length': pdfBuffer.length,
      'Content-Disposition': `${disposition}; filename="historial-movimientos-inventario.pdf"`,
      'Cache-Control': 'no-store'
    });
    res.end(pdfBuffer);
    return;
  }
  if (method === 'GET' && pathname === '/api/export/inventario.csv') {
    const csv = await storage.buildInventoryMovementsCsv();
    return sendDownloadText(
      res,
      200,
      csv,
      'text/csv; charset=utf-8',
      'movimientos-inventario.csv'
    );
  }
  if (method === 'GET' && pathname === '/api/export/inventario.json') {
    const json = JSON.stringify(await storage.getInventoryMovements(), null, 2);
    return sendDownloadText(
      res,
      200,
      json,
      'application/json; charset=utf-8',
      'movimientos-inventario.json'
    );
  }

  // Rutas delegadas: Elaboración, Restaurante (Mesas) y Cocina (KDS)
  const routeCtx = {
    currentUser,
    sseHub,
    readJsonBody,
    sendJson,
    sendError,
    sendRouteError
  };
  if (await handleElaborationRoutes(req, res, urlObj, routeCtx)) {
    return;
  }
  if (await handleRestaurantRoutes(req, res, urlObj, routeCtx)) {
    return;
  }

  return sendError(res, 404, 'Ruta API no encontrada.');
}

function serveFrontendRequest(req, res, pathname) {
  const frontendDir = resolveFrontendDir();
  const indexPath = path.join(frontendDir, 'index.html');
  if (!fs.existsSync(indexPath)) {
    sendError(
      res,
      503,
      'Interfaz no compilada (falta public/index.html). Ejecuta "npm run build" o "npm run build:ui".'
    );
    return;
  }

  if (pathname === '/' || pathname === '') {
    safeServeFile(res, frontendDir, 'index.html');
    return;
  }

  let cleanRel;
  try {
    cleanRel = decodeURIComponent(pathname).replace(/^\/+/, '');
  } catch {
    sendError(res, 400, 'Ruta no válida');
    return;
  }
  const resolved = path.resolve(frontendDir, cleanRel);
  const insideDir =
    resolved.startsWith(path.resolve(frontendDir) + path.sep) ||
    resolved === path.resolve(frontendDir);

  if (!insideDir) {
    sendError(res, 403, 'Acceso denegado');
    return;
  }

  if (fs.existsSync(resolved) && !fs.statSync(resolved).isDirectory()) {
    safeServeFile(res, frontendDir, cleanRel);
    return;
  }

  // Fallback SPA para rutas de cliente sin extensión (ej. /login, /tpv)
  const method = req.method || 'GET';
  if ((method === 'GET' || method === 'HEAD') && !path.extname(pathname) && !pathname.startsWith('/assets/')) {
    safeServeFile(res, frontendDir, 'index.html');
    return;
  }

  sendError(res, 404, 'Archivo no encontrado');
}

let initPromise = null;
let initStatus = 'pending'; // 'pending' | 'initializing' | 'ready' | 'error'
let initError = null;

function ensureInitialized() {
  if (!initPromise) {
    initStatus = 'initializing';
    initError = null;
    initPromise = storage
      .initDatabase()
      .then((info) => {
        initStatus = 'ready';
        initError = null;
        return info;
      })
      .catch((err) => {
        initStatus = 'error';
        initError = sanitizeHealthError(err);
        initPromise = null;
        throw err;
      });
  }
  return initPromise;
}

function createServer(options = {}) {
  storage.ensureDirs();
  const sessions = new Map();
  const sseHub = createSseHub();
  const dbMonitor = createDbHealthMonitor({
    sseHub,
    intervalMs: options.healthCheckIntervalMs
  });

  const server = http.createServer(async (req, res) => {
    try {
      let urlObj;
      try {
        urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      } catch {
        urlObj = new URL(req.url, 'http://localhost');
      }
      const pathname = urlObj.pathname;

      if (pathname.startsWith('/api/')) {
        if (pathname !== '/api/health') {
          await ensureInitialized();
        }
        await handleApi(req, res, urlObj, sessions, sseHub);
        return;
      }

      if (pathname.startsWith('/imagenes/')) {
        const rel = pathname.slice('/imagenes/'.length);
        safeServeFile(res, storage.IMAGES_DIR, rel);
        return;
      }

      if (pathname.startsWith('/tickets/')) {
        const rel = pathname.slice('/tickets/'.length);
        const download = urlObj.searchParams.get('download') === '1' ? path.basename(rel) : null;
        safeServeFile(res, storage.TICKETS_DIR, rel, download);
        return;
      }

      serveFrontendRequest(req, res, pathname);
    } catch (err) {
      console.error('Error en petición:', err.message);
      if (!res.headersSent) {
        sendRouteError(res, err, 500);
      }
    }
  });

  server._sseHub = sseHub;
  server._dbMonitor = dbMonitor;

  server.on('close', () => {
    dbMonitor.stop();
    sseHub.closeAll();
  });

  return server;
}

async function shutdownServer(server, { timeoutMs = 2000 } = {}) {
  if (!server) {
    await db.closePool();
    return;
  }
  if (server._shutdownPromise) {
    return server._shutdownPromise;
  }

  server._shutdownPromise = (async () => {
    server._dbMonitor?.stop();
    server._sseHub?.closeAll();

    if (server.listening) {
      await new Promise((resolve) => {
        const forceTimer = setTimeout(() => {
          server.closeAllConnections?.();
          resolve();
        }, timeoutMs);
        forceTimer.unref?.();

        server.close(() => {
          clearTimeout(forceTimer);
          resolve();
        });
        server.closeIdleConnections?.();
      });
    }

    await db.closePool();
  })();

  return server._shutdownPromise;
}

function registerSignalHandlers(server) {
  let handling = false;
  const onSignal = async (signal) => {
    if (handling) return;
    handling = true;
    console.log(`\nRecibida señal ${signal}. Cerrando servidor La Guajira TPV limpiamente...`);
    try {
      await shutdownServer(server);
      process.exit(0);
    } catch (err) {
      console.error('Error durante el cierre limpio:', err.message);
      process.exit(1);
    }
  };

  process.once('SIGINT', () => onSignal('SIGINT'));
  process.once('SIGTERM', () => onSignal('SIGTERM'));
}

async function startServer() {
  const initInfo = await ensureInitialized();
  const server = createServer();
  await new Promise((resolve) => {
    server.listen(PORT, HOST, resolve);
  });
  registerSignalHandlers(server);

  const urls = getLocalNetworkUrls(PORT);
  const dbCfg = db.getDbConfig();
  console.log('');
  console.log('==============================================');
  console.log('  TPV Local - La Guajira iniciado');
  console.log('==============================================');
  console.log('  Acceso en este equipo / red local:');
  for (const u of urls) {
    console.log(`   -> ${u}`);
  }
  console.log('');
  console.log(`  Base de datos PostgreSQL : ${dbCfg.database} (${dbCfg.host}${dbCfg.port ? ':' + dbCfg.port : ''})`);
  console.log(`  Migraciones aplicadas    : ${initInfo.migrationResult.applied.length}`);
  if (!initInfo.jsonMigrationResult.skipped) {
    console.log('  Migración JSON -> PG     :', initInfo.jsonMigrationResult.counts);
  }
  console.log(`  Tickets PDF guardados en : ${storage.TICKETS_DIR}`);
  console.log(`  Imágenes guardadas en    : ${storage.IMAGES_DIR}`);
  console.log(`  Frontend servido desde   : ${resolveFrontendDir()}`);
  console.log('  Inicio de caja mínimo    : 0 CUP');
  console.log('==============================================');
  if (!fs.existsSync(path.join(resolveFrontendDir(), 'index.html'))) {
    console.warn('AVISO: No existe public/index.html. Ejecuta "npm run build" antes de abrir el TPV.');
  }
  console.log('');
  return server;
}

if (require.main === module) {
  startServer().catch(async (err) => {
    console.error('Error crítico iniciando el servidor con PostgreSQL:', err.message);
    await db.closePool().catch(() => {});
    process.exit(1);
  });
}

module.exports = {
  createServer,
  startServer,
  shutdownServer,
  ensureInitialized,
  isHttpsRequest,
  buildSessionCookie
};
