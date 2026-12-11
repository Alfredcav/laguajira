const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const storage = require('./lib/storage');
const { generateSalePdf } = require('./lib/pdf');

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

function getSessionUser(req, sessions) {
  const cookies = parseCookies(req);
  const token = cookies.tpv_session;
  if (!token) return null;
  const userId = sessions.get(token);
  if (!userId) return null;
  const user = storage.getUserById(userId);
  if (!user || user.activo === false) {
    sessions.delete(token);
    return null;
  }
  return { user, token };
}

function isRoleAllowed(rol, method, pathname) {
  if (rol === 'Administrador') return true;
  if (rol === 'Almacenero') {
    if (method === 'GET' && pathname === '/api/info') return true;
    if (method === 'GET' && pathname === '/api/products') return true;
    if (method === 'GET' && pathname === '/api/inventory/movements') return true;
    if (method === 'POST' && /^\/api\/inventory\/[^/]+\/adjust$/.test(pathname)) return true;
    if (method === 'GET' && (pathname === '/api/export/inventario.csv' || pathname === '/api/export/inventario.json')) return true;
    return false;
  }
  if (rol === 'Cajera') {
    if (method === 'GET' && pathname === '/api/info') return true;
    if (method === 'GET' && pathname === '/api/products') return true;
    if (method === 'GET' && pathname === '/api/categories') return true;
    if (method === 'GET' && (pathname === '/api/shifts/status' || pathname === '/api/shifts/current-sales')) return true;
    if (method === 'POST' && (pathname === '/api/shifts/start' || pathname === '/api/shifts/recount' || pathname === '/api/shifts/end')) return true;
    if (method === 'POST' && pathname === '/api/sales') return true;
    return false;
  }
  return false;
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

function parseSalePayload(body) {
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
    items.push({
      id: raw.id || null,
      producto,
      descripcion: String(raw.descripcion || '').trim(),
      precio,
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

  return {
    items,
    total,
    metodoPago,
    efectivoRecibido,
    cambio,
    notas: String(body.notas || '').trim()
  };
}

async function createAndPersistSale({
  items,
  metodoPago,
  efectivoRecibido,
  cambio,
  notas,
  currentUser,
  activeShift,
  extraFields = {}
}) {
  const total = items.reduce(
    (sum, item) => storage.roundCurrency(sum + Number(item.subtotal || 0)),
    0
  );
  const config = storage.getConfig();
  const ticketSeq = config.nextTicketNumber || 1;
  const paddedSeq = String(ticketSeq).padStart(4, '0');
  const numeroTicket = `T-${paddedSeq}`;

  storage.validateAndDeductSaleStock(items, numeroTicket, config, true);

  const now = new Date();
  const pdfFilename = `ticket-${paddedSeq}-${formatTicketStamp(now)}.pdf`;
  const pdfPath = path.join(storage.TICKETS_DIR, pdfFilename);
  const pdfUrl = `/tickets/${pdfFilename}`;

  const sale = {
    id: crypto.randomUUID(),
    numeroTicket,
    fecha: now.toISOString(),
    items,
    total,
    metodoPago,
    efectivoRecibido,
    cambio,
    notas: String(notas || '').trim(),
    vendedor: `${currentUser.nombre} ${currentUser.apellido}`.trim() || currentUser.usuario,
    turnoId: activeShift ? activeShift.id : null,
    pdfArchivo: pdfFilename,
    pdfUrl,
    pdfPath,
    ...extraFields
  };

  await generateSalePdf(sale, config, pdfPath);
  storage.validateAndDeductSaleStock(items, numeroTicket, config, false);
  storage.saveConfig({ nextTicketNumber: ticketSeq + 1 });
  storage.appendSale(sale);

  return {
    sale,
    pdfUrl,
    pdfPath,
    salesFilePath: storage.SALES_FILE,
    salesCsvPath: storage.SALES_CSV_FILE
  };
}

async function createRecountSaleIfNeeded({
  saleItems,
  metodoPago,
  notas,
  defaultNota,
  currentUser,
  activeShift,
  extraFields
}) {
  if (!saleItems || saleItems.length === 0) return null;
  const metodo = ['efectivo', 'tarjeta', 'transferencia', 'otro'].includes(metodoPago)
    ? metodoPago
    : 'efectivo';
  const totalRecount = saleItems.reduce(
    (sum, item) => storage.roundCurrency(sum + item.subtotal),
    0
  );
  const notaExtra = String(notas || '').trim();
  const notaFinal = notaExtra ? `${defaultNota} — ${notaExtra}` : defaultNota;

  return createAndPersistSale({
    items: saleItems,
    metodoPago: metodo,
    efectivoRecibido: metodo === 'efectivo' ? totalRecount : null,
    cambio: metodo === 'efectivo' ? 0 : null,
    notas: notaFinal,
    currentUser,
    activeShift,
    extraFields
  });
}

async function handleApi(req, res, urlObj, sessions) {
  const method = req.method;
  const pathname = urlObj.pathname;

  if (method === 'GET' && pathname === '/api/health') {
    const frontendDir = resolveFrontendDir();
    return sendJson(res, 200, {
      ok: true,
      uiReady: fs.existsSync(path.join(frontendDir, 'index.html'))
    });
  }

  const sessionInfo = getSessionUser(req, sessions);
  const currentUser = sessionInfo ? sessionInfo.user : null;

  // Autenticación
  if (method === 'GET' && pathname === '/api/auth/status') {
    return sendJson(res, 200, {
      needsSetup: !storage.hasUsers(),
      authenticated: Boolean(currentUser),
      user: currentUser,
      shiftState: currentUser ? storage.getShiftState() : { activeShift: null, history: [] }
    });
  }

  if (method === 'POST' && pathname === '/api/auth/bootstrap') {
    if (storage.hasUsers()) {
      return sendError(res, 403, 'Ya existen usuarios registrados. Inicia sesión.');
    }
    const body = await readJsonBody(req);
    try {
      const created = storage.createUser({ ...body, rol: 'Administrador', activo: true });
      const token = crypto.randomBytes(24).toString('hex');
      sessions.set(token, created.id);
      return sendJson(
        res,
        201,
        { user: created },
        { 'Set-Cookie': `tpv_session=${token}; HttpOnly; SameSite=Lax; Path=/` }
      );
    } catch (err) {
      return sendError(res, 400, err.message);
    }
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    try {
      const user = storage.authenticateUser(body.usuario, body.contrasena);
      const token = crypto.randomBytes(24).toString('hex');
      sessions.set(token, user.id);
      return sendJson(
        res,
        200,
        { user, shiftState: storage.getShiftState() },
        { 'Set-Cookie': `tpv_session=${token}; HttpOnly; SameSite=Lax; Path=/` }
      );
    } catch (err) {
      return sendError(res, 401, err.message);
    }
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    if (sessionInfo?.token) {
      sessions.delete(sessionInfo.token);
    }
    return sendJson(
      res,
      200,
      { ok: true },
      { 'Set-Cookie': 'tpv_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' }
    );
  }

  // Exigir sesión y permiso de rol para cualquier otra ruta API
  if (!currentUser) {
    return sendError(res, 401, 'Debes iniciar sesión para continuar.');
  }
  if (!isRoleAllowed(currentUser.rol, method, pathname)) {
    return sendError(res, 403, 'Tu rol no tiene permiso para realizar esta acción.');
  }

  // Info del sistema y rutas en disco
  if (method === 'GET' && pathname === '/api/info') {
    const config = storage.getConfig();
    return sendJson(res, 200, {
      config,
      networkUrls: getLocalNetworkUrls(PORT),
      paths: {
        dataDir: storage.DATA_DIR,
        productsFile: storage.PRODUCTS_FILE,
        categoriesFile: storage.CATEGORIES_FILE,
        usersFile: storage.USERS_FILE,
        shiftsFile: storage.SHIFTS_FILE,
        salesFile: storage.SALES_FILE,
        salesCsvFile: storage.SALES_CSV_FILE,
        inventoryLogFile: storage.INVENTORY_LOG_FILE,
        inventoryCsvFile: storage.INVENTORY_CSV_FILE,
        imagesDir: storage.IMAGES_DIR,
        ticketsDir: storage.TICKETS_DIR
      }
    });
  }

  // Configuración
  if (method === 'GET' && pathname === '/api/config') {
    return sendJson(res, 200, storage.getConfig());
  }

  if (method === 'PUT' && pathname === '/api/config') {
    const body = await readJsonBody(req);
    const updated = storage.saveConfig(body);
    return sendJson(res, 200, updated);
  }

  // Turnos de caja
  if (method === 'GET' && pathname === '/api/shifts/status') {
    return sendJson(res, 200, storage.getShiftState());
  }

  if (method === 'GET' && pathname === '/api/shifts/current-sales') {
    const shiftState = storage.getShiftState();
    const active = shiftState.activeShift;
    if (!active || (currentUser.rol === 'Cajera' && active.userId !== currentUser.id)) {
      return sendJson(res, 200, { activeShift: null, sales: [] });
    }
    const shiftSales = storage.getSales().filter((s) => s.turnoId === active.id);
    return sendJson(res, 200, { activeShift: active, sales: shiftSales });
  }

  if (method === 'POST' && pathname === '/api/shifts/start') {
    const body = await readJsonBody(req);
    try {
      const shift = storage.startShift(currentUser, {
        countedItems: body.countedItems,
        fondoInicial: body.fondoInicial,
        chequeoNotas: body.chequeoNotas
      });
      return sendJson(res, 200, { activeShift: shift, ...storage.getShiftState() });
    } catch (err) {
      return sendError(res, err.statusCode || 409, err.message);
    }
  }

  if (method === 'POST' && pathname === '/api/shifts/recount') {
    const body = await readJsonBody(req);
    try {
      const { active, saleItems, recountSummary } = storage.prepareShiftRecount(currentUser, {
        reconteoItems: body.reconteoItems
      });

      const saleCreated = await createRecountSaleIfNeeded({
        saleItems,
        metodoPago: body.metodoPago,
        notas: body.notas,
        defaultNota: 'Venta generada por reconteo de inventario',
        currentUser,
        activeShift: active,
        extraFields: { esReconteoInventario: true }
      });

      const updatedShift = storage.recordRecountInActiveShift(
        recountSummary,
        saleCreated ? saleCreated.sale : null
      );

      return sendJson(res, 200, {
        activeShift: updatedShift,
        recountSummary,
        recountSale: saleCreated ? saleCreated.sale : null,
        pdfUrl: saleCreated ? saleCreated.pdfUrl : null
      });
    } catch (err) {
      return sendError(res, err.statusCode || 400, err.message);
    }
  }

  if (method === 'POST' && pathname === '/api/shifts/end') {
    const body = await readJsonBody(req);
    try {
      const { active, saleItems, recountSummary } = storage.prepareShiftEndRecount(currentUser, {
        reconteoItems: body.reconteoItems,
        dineroActual: body.dineroActual
      });

      const saleCreated = await createRecountSaleIfNeeded({
        saleItems,
        metodoPago: body.metodoPagoCierre,
        notas: body.notas,
        defaultNota: 'Venta generada por reconteo al finalizar turno',
        currentUser,
        activeShift: active,
        extraFields: { esCierreReconteo: true }
      });

      const endResult = storage.endShift(currentUser, {
        notas: body.notas,
        recountSummary,
        recountSale: saleCreated ? saleCreated.sale : null,
        dineroActual: body.dineroActual
      });

      return sendJson(res, 200, {
        ...endResult,
        recountSale: saleCreated ? saleCreated.sale : null,
        pdfUrl: saleCreated ? saleCreated.pdfUrl : null
      });
    } catch (err) {
      return sendError(res, err.statusCode || 400, err.message);
    }
  }

  // Usuarios
  if (method === 'GET' && pathname === '/api/users') {
    return sendJson(res, 200, storage.getUsers());
  }

  if (method === 'POST' && pathname === '/api/users') {
    const body = await readJsonBody(req);
    try {
      const created = storage.createUser(body);
      return sendJson(res, 201, created);
    } catch (err) {
      return sendError(res, 400, err.message);
    }
  }

  const userMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
  if (userMatch) {
    const id = decodeURIComponent(userMatch[1]);
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      try {
        const updated = storage.updateUser(id, body);
        if (!updated) return sendError(res, 404, 'Usuario no encontrado.');
        return sendJson(res, 200, updated);
      } catch (err) {
        return sendError(res, 400, err.message);
      }
    }
    if (method === 'DELETE') {
      const removed = storage.deleteUser(id);
      if (!removed) return sendError(res, 404, 'Usuario no encontrado.');
      return sendJson(res, 200, { ok: true, removed });
    }
  }

  // Categorías
  if (method === 'GET' && pathname === '/api/categories') {
    return sendJson(res, 200, storage.getCategories());
  }

  if (method === 'POST' && pathname === '/api/categories') {
    const body = await readJsonBody(req);
    try {
      const created = storage.createCategory(body.nombre);
      return sendJson(res, 201, created);
    } catch (err) {
      return sendError(res, 400, err.message);
    }
  }

  const categoryMatch = pathname.match(/^\/api\/categories\/([^/]+)$/);
  if (categoryMatch) {
    const id = decodeURIComponent(categoryMatch[1]);
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      try {
        const updated = storage.updateCategory(id, body.nombre);
        if (!updated) return sendError(res, 404, 'Categoría no encontrada.');
        return sendJson(res, 200, updated);
      } catch (err) {
        return sendError(res, 400, err.message);
      }
    }
    if (method === 'DELETE') {
      const removed = storage.deleteCategory(id);
      if (!removed) return sendError(res, 404, 'Categoría no encontrada.');
      return sendJson(res, 200, { ok: true, removed });
    }
  }

  // Productos
  if (method === 'GET' && pathname === '/api/products') {
    return sendJson(res, 200, storage.getProducts());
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
    const created = storage.createProduct(body);
    return sendJson(res, 201, created);
  }

  if (method === 'POST' && pathname === '/api/products/sample') {
    const current = storage.getProducts();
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
      storage.createProduct(item);
    }
    return sendJson(res, 201, { added: samples.length, products: storage.getProducts() });
  }

  if (method === 'POST' && pathname === '/api/products/import') {
    const body = await readJsonBody(req);
    if (!Array.isArray(body.products)) {
      return sendError(res, 400, 'Formato inválido: se esperaba una lista de productos.');
    }
    const existing = storage.getProducts();
    let importedCount = 0;
    for (const item of body.products) {
      const nombre = String(item.producto || '').trim();
      const precio = Number(item.precio);
      if (!nombre || !Number.isFinite(precio) || precio < 0) continue;
      const costoRaw = Number(item.precioCosto);
      storage.createProduct({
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
      const updated = storage.updateProduct(id, body);
      if (!updated) return sendError(res, 404, 'Artículo no encontrado.');
      return sendJson(res, 200, updated);
    }
    if (method === 'DELETE') {
      const removed = storage.deleteProduct(id);
      if (!removed) return sendError(res, 404, 'Artículo no encontrado.');
      return sendJson(res, 200, { ok: true, removed });
    }
  }

  // Inventario y movimientos
  if (method === 'GET' && pathname === '/api/inventory/movements') {
    return sendJson(res, 200, storage.getInventoryMovements());
  }

  const invAdjustMatch = pathname.match(/^\/api\/inventory\/([^/]+)\/adjust$/);
  if (method === 'POST' && invAdjustMatch) {
    const id = decodeURIComponent(invAdjustMatch[1]);
    const body = await readJsonBody(req);
    try {
      const result = storage.adjustProductStock(id, {
        mode: body.mode,
        cantidad: body.cantidad,
        motivo: body.motivo
      });
      if (!result) return sendError(res, 404, 'Artículo no encontrado.');
      return sendJson(res, 200, result);
    } catch (err) {
      return sendError(res, 400, err.message);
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
    return sendJson(res, 200, storage.getSales());
  }

  if (method === 'POST' && pathname === '/api/sales') {
    const body = await readJsonBody(req);
    const shiftState = storage.getShiftState();
    if (currentUser.rol === 'Cajera') {
      if (!shiftState.activeShift) {
        return sendError(res, 409, 'Debes aceptar el inicio de turno antes de registrar una venta.');
      }
      if (shiftState.activeShift.userId !== currentUser.id) {
        return sendError(
          res,
          409,
          `No puedes vender. ${shiftState.activeShift.nombreCompleto} está en turno y debe darle al botón Finalizar turno.`
        );
      }
    }

    let parsed;
    try {
      parsed = parseSalePayload(body);
    } catch (err) {
      return sendError(res, err.statusCode || 400, err.message);
    }

    let saleResult;
    try {
      saleResult = await createAndPersistSale({
        items: parsed.items,
        metodoPago: parsed.metodoPago,
        efectivoRecibido: parsed.efectivoRecibido,
        cambio: parsed.cambio,
        notas: parsed.notas,
        currentUser,
        activeShift: shiftState.activeShift
      });
    } catch (stockErr) {
      return sendError(res, 409, stockErr.message);
    }

    const updatedShift = storage.recordSaleInActiveShift(saleResult.sale.total);

    return sendJson(res, 201, {
      ...saleResult,
      activeShift: updatedShift
    });
  }

  const saleMatch = pathname.match(/^\/api\/sales\/([^/]+)$/);
  if (saleMatch && method === 'PUT') {
    const saleId = decodeURIComponent(saleMatch[1]);
    const existing = storage.getSales().find((s) => s.id === saleId);
    if (!existing) {
      return sendError(res, 404, 'Venta no encontrada.');
    }

    const body = await readJsonBody(req);
    let parsed;
    try {
      parsed = parseSalePayload(body);
    } catch (err) {
      return sendError(res, err.statusCode || 400, err.message);
    }

    const config = storage.getConfig();
    try {
      storage.reconcileEditedSaleStock(
        existing.items,
        parsed.items,
        existing.numeroTicket,
        config,
        true
      );
    } catch (stockErr) {
      return sendError(res, 409, stockErr.message);
    }

    const editorName = `${currentUser.nombre} ${currentUser.apellido}`.trim() || currentUser.usuario;
    const pdfPath = existing.pdfPath || (existing.pdfArchivo ? path.join(storage.TICKETS_DIR, existing.pdfArchivo) : null);
    const updatedSale = {
      ...existing,
      items: parsed.items,
      total: parsed.total,
      metodoPago: parsed.metodoPago,
      efectivoRecibido: parsed.efectivoRecibido,
      cambio: parsed.cambio,
      notas: parsed.notas,
      editadoEn: new Date().toISOString(),
      editadoPor: editorName
    };

    if (pdfPath) {
      await generateSalePdf(updatedSale, config, pdfPath);
    }

    storage.reconcileEditedSaleStock(
      existing.items,
      parsed.items,
      existing.numeroTicket,
      config,
      false
    );
    const result = storage.updateSaleAndShift(saleId, updatedSale);

    return sendJson(res, 200, {
      sale: result.sale,
      activeShift: result.shiftState?.activeShift || null
    });
  }

  // Exportaciones directas desde disco
  if (method === 'GET' && pathname === '/api/export/ventas.csv') {
    storage.ensureDirs();
    return safeServeFile(res, storage.DATA_DIR, 'ventas.csv', 'ventas-tpv.csv');
  }
  if (method === 'GET' && pathname === '/api/export/ventas.json') {
    storage.ensureDirs();
    return safeServeFile(res, storage.DATA_DIR, 'ventas.json', 'ventas-tpv.json');
  }
  if (method === 'GET' && pathname === '/api/export/productos.json') {
    storage.ensureDirs();
    return safeServeFile(res, storage.DATA_DIR, 'productos.json', 'productos-tpv.json');
  }
  if (method === 'GET' && pathname === '/api/export/inventario.csv') {
    storage.ensureDirs();
    return safeServeFile(res, storage.DATA_DIR, 'movimientos_inventario.csv', 'movimientos-inventario.csv');
  }
  if (method === 'GET' && pathname === '/api/export/inventario.json') {
    storage.ensureDirs();
    return safeServeFile(res, storage.DATA_DIR, 'movimientos_inventario.json', 'movimientos-inventario.json');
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

function createServer() {
  storage.ensureDirs();
  const sessions = new Map();

  return http.createServer(async (req, res) => {
    try {
      let urlObj;
      try {
        urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      } catch {
        urlObj = new URL(req.url, 'http://localhost');
      }
      const pathname = urlObj.pathname;

      if (pathname.startsWith('/api/')) {
        await handleApi(req, res, urlObj, sessions);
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
      console.error('Error en petición:', err);
      if (!res.headersSent) {
        sendError(res, 500, err.message || 'Error interno del servidor.');
      }
    }
  });
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, HOST, () => {
    const urls = getLocalNetworkUrls(PORT);
    console.log('');
    console.log('==============================================');
    console.log('  TPV Local - La Guajira iniciado');
    console.log('==============================================');
    console.log('  Acceso en este equipo / red local:');
    for (const u of urls) {
      console.log(`   -> ${u}`);
    }
    console.log('');
    console.log(`  Carpeta de datos en disco: ${storage.DATA_DIR}`);
    console.log(`  Tickets PDF guardados en : ${storage.TICKETS_DIR}`);
    console.log(`  Imágenes guardadas en    : ${storage.IMAGES_DIR}`);
    console.log(`  Frontend servido desde   : ${resolveFrontendDir()}`);
    console.log('  Inicio de caja mínimo    : 0 CUP');
    console.log('==============================================');
    if (!fs.existsSync(path.join(resolveFrontendDir(), 'index.html'))) {
      console.warn('AVISO: No existe public/index.html. Ejecuta "npm run build" antes de abrir el TPV.');
    }
    console.log('');
  });
}

module.exports = { createServer };
