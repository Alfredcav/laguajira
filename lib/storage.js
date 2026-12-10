const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = process.env.TPV_DATA_DIR ? path.resolve(process.env.TPV_DATA_DIR) : path.join(ROOT_DIR, 'datos');
const IMAGES_DIR = path.join(DATA_DIR, 'imagenes');
const TICKETS_DIR = path.join(DATA_DIR, 'tickets');
const PRODUCTS_FILE = path.join(DATA_DIR, 'productos.json');
const SALES_FILE = path.join(DATA_DIR, 'ventas.json');
const SALES_CSV_FILE = path.join(DATA_DIR, 'ventas.csv');
const INVENTORY_LOG_FILE = path.join(DATA_DIR, 'movimientos_inventario.json');
const INVENTORY_CSV_FILE = path.join(DATA_DIR, 'movimientos_inventario.csv');
const CATEGORIES_FILE = path.join(DATA_DIR, 'categorias.json');
const USERS_FILE = path.join(DATA_DIR, 'usuarios.json');
const SHIFTS_FILE = path.join(DATA_DIR, 'turnos.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

const ALLOWED_ROLES = ['Administrador', 'Almacenero', 'Cajera'];

const DEFAULT_CONFIG = {
  businessName: 'La Guajira',
  subtitle: 'Punto de Venta Local',
  taxId: '',
  address: '',
  phone: '',
  currencySymbol: 'CUP',
  currencyPosition: 'after',
  ticketFormat: 'ticket80',
  ticketFooter: '¡Gracias por su compra!',
  nextTicketNumber: 1,
  allowNegativeStock: false
};

function ensureDirs() {
  for (const dir of [DATA_DIR, IMAGES_DIR, TICKETS_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(PRODUCTS_FILE)) {
    writeJsonAtomic(PRODUCTS_FILE, []);
  }
  if (!fs.existsSync(SALES_FILE)) {
    writeJsonAtomic(SALES_FILE, []);
  }
  if (!fs.existsSync(INVENTORY_LOG_FILE)) {
    writeJsonAtomic(INVENTORY_LOG_FILE, []);
  }
  if (!fs.existsSync(CATEGORIES_FILE)) {
    writeJsonAtomic(CATEGORIES_FILE, []);
  }
  if (!fs.existsSync(USERS_FILE)) {
    writeJsonAtomic(USERS_FILE, []);
  }
  if (!fs.existsSync(SHIFTS_FILE)) {
    writeJsonAtomic(SHIFTS_FILE, { activeShift: null, history: [] });
  }
  if (!fs.existsSync(CONFIG_FILE)) {
    writeJsonAtomic(CONFIG_FILE, DEFAULT_CONFIG);
  }
  if (!fs.existsSync(SALES_CSV_FILE)) {
    const header = '\uFEFFNumeroTicket;Fecha;MetodoPago;Articulos;Total;EfectivoRecibido;Cambio;Notas;FicheroPDF\r\n';
    fs.writeFileSync(SALES_CSV_FILE, header, 'utf8');
  }
  if (!fs.existsSync(INVENTORY_CSV_FILE)) {
    const header = '\uFEFFFecha;Producto;Tipo;Cantidad;StockAnterior;StockNuevo;Referencia;Motivo\r\n';
    fs.writeFileSync(INVENTORY_CSV_FILE, header, 'utf8');
  }
}

function writeJsonAtomic(filePath, data) {
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe(filePath, fallback) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function getConfig() {
  ensureDirs();
  const saved = readJsonSafe(CONFIG_FILE, {});
  return { ...DEFAULT_CONFIG, ...saved };
}

function saveConfig(patch) {
  const current = getConfig();
  const updated = {
    ...current,
    businessName: typeof patch.businessName === 'string' ? patch.businessName.trim() || 'La Guajira' : current.businessName,
    subtitle: typeof patch.subtitle === 'string' ? patch.subtitle.trim() : current.subtitle,
    taxId: typeof patch.taxId === 'string' ? patch.taxId.trim() : current.taxId,
    address: typeof patch.address === 'string' ? patch.address.trim() : current.address,
    phone: typeof patch.phone === 'string' ? patch.phone.trim() : current.phone,
    currencySymbol: typeof patch.currencySymbol === 'string' ? (patch.currencySymbol.trim() || 'CUP') : current.currencySymbol,
    currencyPosition: patch.currencyPosition === 'before' ? 'before' : (patch.currencyPosition === 'after' ? 'after' : current.currencyPosition),
    ticketFormat: patch.ticketFormat === 'a4' ? 'a4' : (patch.ticketFormat === 'ticket80' ? 'ticket80' : current.ticketFormat),
    ticketFooter: typeof patch.ticketFooter === 'string' ? patch.ticketFooter.trim() : current.ticketFooter,
    nextTicketNumber: Number.isInteger(patch.nextTicketNumber) && patch.nextTicketNumber > 0
      ? patch.nextTicketNumber
      : current.nextTicketNumber,
    allowNegativeStock: patch.allowNegativeStock !== undefined ? Boolean(patch.allowNegativeStock) : current.allowNegativeStock
  };
  writeJsonAtomic(CONFIG_FILE, updated);
  return updated;
}

function roundQty(num) {
  const n = Number(num);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

function normalizeProduct(p) {
  const hasStockFields = p.controlarStock !== undefined || p.stock !== undefined;
  return {
    ...p,
    precio: roundCurrency(Number(p.precio ?? 0)),
    precioCosto: roundCurrency(Number(p.precioCosto ?? 0)),
    controlarStock: p.controlarStock !== undefined ? Boolean(p.controlarStock) : hasStockFields,
    stock: roundQty(p.stock ?? 0),
    stockMinimo: Math.max(0, roundQty(p.stockMinimo ?? 5)),
    unidad: String(p.unidad || 'ud.').trim() || 'ud.'
  };
}

function getProducts() {
  ensureDirs();
  const list = readJsonSafe(PRODUCTS_FILE, []);
  return Array.isArray(list) ? list.map(normalizeProduct) : [];
}

function saveProducts(products) {
  ensureDirs();
  writeJsonAtomic(PRODUCTS_FILE, products);
  return products;
}

function getCategories() {
  ensureDirs();
  const raw = readJsonSafe(CATEGORIES_FILE, []);
  const categories = Array.isArray(raw) ? raw : [];

  // Sincronizar categorías que ya existan en productos pero falten en categorias.json
  const products = readJsonSafe(PRODUCTS_FILE, []);
  if (Array.isArray(products) && products.length > 0) {
    const known = new Set(categories.map((c) => String(c.nombre || '').toLowerCase()));
    let added = false;
    for (const p of products) {
      const cat = String(p.categoria || '').trim();
      if (cat && !known.has(cat.toLowerCase())) {
        known.add(cat.toLowerCase());
        categories.push({
          id: crypto.randomUUID(),
          nombre: cat,
          creadoEn: new Date().toISOString()
        });
        added = true;
      }
    }
    if (added) {
      writeJsonAtomic(CATEGORIES_FILE, categories);
    }
  }

  return categories.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
}

function ensureCategoryExists(nombre) {
  const clean = String(nombre || '').trim();
  if (!clean) return null;
  const list = getCategories();
  const existing = list.find((c) => c.nombre.toLowerCase() === clean.toLowerCase());
  if (existing) return existing;
  const created = {
    id: crypto.randomUUID(),
    nombre: clean,
    creadoEn: new Date().toISOString()
  };
  list.push(created);
  writeJsonAtomic(CATEGORIES_FILE, list);
  return created;
}

function createCategory(nombre) {
  const clean = String(nombre || '').trim();
  if (!clean) {
    throw new Error('El nombre de la categoría es obligatorio.');
  }
  const list = getCategories();
  if (list.some((c) => c.nombre.toLowerCase() === clean.toLowerCase())) {
    throw new Error(`La categoría "${clean}" ya existe.`);
  }
  const created = {
    id: crypto.randomUUID(),
    nombre: clean,
    creadoEn: new Date().toISOString()
  };
  list.push(created);
  writeJsonAtomic(CATEGORIES_FILE, list);
  return created;
}

function updateCategory(id, nombre) {
  const clean = String(nombre || '').trim();
  if (!clean) {
    throw new Error('El nombre de la categoría es obligatorio.');
  }
  const list = getCategories();
  const idx = list.findIndex((c) => c.id === id);
  if (idx === -1) return null;

  if (list.some((c, i) => i !== idx && c.nombre.toLowerCase() === clean.toLowerCase())) {
    throw new Error(`Ya existe otra categoría llamada "${clean}".`);
  }

  const oldName = list[idx].nombre;
  list[idx] = { ...list[idx], nombre: clean, actualizadoEn: new Date().toISOString() };
  writeJsonAtomic(CATEGORIES_FILE, list);

  if (oldName !== clean) {
    const products = getProducts();
    let changed = false;
    for (const p of products) {
      if (String(p.categoria || '').toLowerCase() === oldName.toLowerCase()) {
        p.categoria = clean;
        changed = true;
      }
    }
    if (changed) {
      saveProducts(products);
    }
  }

  return list[idx];
}

function deleteCategory(id) {
  const list = getCategories();
  const idx = list.findIndex((c) => c.id === id);
  if (idx === -1) return null;
  const [removed] = list.splice(idx, 1);
  writeJsonAtomic(CATEGORIES_FILE, list);

  const products = getProducts();
  let changed = false;
  for (const p of products) {
    if (String(p.categoria || '').toLowerCase() === removed.nombre.toLowerCase()) {
      p.categoria = '';
      changed = true;
    }
  }
  if (changed) {
    saveProducts(products);
  }

  return removed;
}

function getInventoryMovements() {
  ensureDirs();
  const list = readJsonSafe(INVENTORY_LOG_FILE, []);
  return Array.isArray(list) ? list : [];
}

function appendInventoryMovement(mov) {
  const list = getInventoryMovements();
  list.unshift(mov);
  if (list.length > 5000) {
    list.length = 5000;
  }
  writeJsonAtomic(INVENTORY_LOG_FILE, list);

  const row = [
    mov.fecha,
    mov.producto,
    mov.tipo,
    mov.cantidad,
    mov.stockAnterior,
    mov.stockNuevo,
    mov.referencia || '',
    mov.motivo || ''
  ].map(csvEscape).join(';') + '\r\n';
  fs.appendFileSync(INVENTORY_CSV_FILE, row, 'utf8');
  return mov;
}

function createProduct(input) {
  const products = getProducts();
  const now = new Date().toISOString();
  const controlarStock = input.controlarStock !== undefined ? Boolean(input.controlarStock) : true;
  const stock = Math.max(0, roundQty(input.stock ?? 0));
  const stockMinimo = Math.max(0, roundQty(input.stockMinimo ?? 5));

  const product = {
    id: crypto.randomUUID(),
    producto: String(input.producto || '').trim(),
    precio: roundCurrency(Number(input.precio)),
    precioCosto: roundCurrency(Number(input.precioCosto ?? 0)),
    descripcion: String(input.descripcion || '').trim(),
    categoria: String(input.categoria || '').trim(),
    imagen: input.imagen ? String(input.imagen).trim() : '',
    activo: input.activo !== false,
    controlarStock,
    stock,
    stockMinimo,
    unidad: String(input.unidad || 'ud.').trim() || 'ud.',
    creadoEn: now,
    actualizadoEn: now
  };
  products.push(product);
  saveProducts(products);
  if (product.categoria) {
    ensureCategoryExists(product.categoria);
  }

  if (controlarStock && stock > 0) {
    appendInventoryMovement({
      id: crypto.randomUUID(),
      fecha: now,
      productoId: product.id,
      producto: product.producto,
      tipo: 'entrada',
      cantidad: stock,
      stockAnterior: 0,
      stockNuevo: stock,
      referencia: '',
      motivo: 'Stock inicial'
    });
  }

  return product;
}

function updateProduct(id, input) {
  const products = getProducts();
  const idx = products.findIndex((p) => p.id === id);
  if (idx === -1) return null;

  const prev = products[idx];
  const now = new Date().toISOString();
  const nextControl = input.controlarStock !== undefined ? Boolean(input.controlarStock) : prev.controlarStock;
  const nextStock = input.stock !== undefined ? Math.max(0, roundQty(input.stock)) : prev.stock;
  const nextMin = input.stockMinimo !== undefined ? Math.max(0, roundQty(input.stockMinimo)) : prev.stockMinimo;

  const updated = {
    ...prev,
    producto: input.producto !== undefined ? String(input.producto).trim() : prev.producto,
    precio: input.precio !== undefined ? roundCurrency(Number(input.precio)) : prev.precio,
    precioCosto:
      input.precioCosto !== undefined
        ? roundCurrency(Number(input.precioCosto))
        : roundCurrency(Number(prev.precioCosto ?? 0)),
    descripcion: input.descripcion !== undefined ? String(input.descripcion).trim() : prev.descripcion,
    categoria: input.categoria !== undefined ? String(input.categoria).trim() : prev.categoria,
    imagen: input.imagen !== undefined ? String(input.imagen).trim() : prev.imagen,
    activo: input.activo !== undefined ? Boolean(input.activo) : prev.activo,
    controlarStock: nextControl,
    stock: nextStock,
    stockMinimo: nextMin,
    unidad: input.unidad !== undefined ? (String(input.unidad || 'ud.').trim() || 'ud.') : prev.unidad,
    actualizadoEn: now
  };

  if (prev.imagen && prev.imagen !== updated.imagen) {
    removeUnusedImage(prev.imagen, products.filter((_, i) => i !== idx));
  }

  products[idx] = updated;
  saveProducts(products);
  if (updated.categoria) {
    ensureCategoryExists(updated.categoria);
  }

  if (nextControl && nextStock !== prev.stock) {
    const diff = roundQty(nextStock - prev.stock);
    appendInventoryMovement({
      id: crypto.randomUUID(),
      fecha: now,
      productoId: updated.id,
      producto: updated.producto,
      tipo: 'ajuste',
      cantidad: diff,
      stockAnterior: prev.stock,
      stockNuevo: nextStock,
      referencia: '',
      motivo: 'Edición de artículo'
    });
  }

  return updated;
}

function adjustProductStock(id, { mode, cantidad, motivo = '' }) {
  const products = getProducts();
  const idx = products.findIndex((p) => p.id === id);
  if (idx === -1) return null;

  const prev = products[idx];
  const qty = roundQty(cantidad);
  if (!Number.isFinite(qty) || qty < 0) {
    throw new Error('La cantidad debe ser un número válido mayor o igual a 0.');
  }

  let nextStock = prev.stock;
  let delta = 0;
  let tipo = 'ajuste';

  if (mode === 'entrada') {
    if (qty <= 0) throw new Error('La cantidad de entrada debe ser mayor que 0.');
    nextStock = roundQty(prev.stock + qty);
    delta = qty;
    tipo = 'entrada';
  } else if (mode === 'salida') {
    if (qty <= 0) throw new Error('La cantidad de salida debe ser mayor que 0.');
    if (qty > prev.stock) {
      throw new Error(`No puedes retirar ${qty} ${prev.unidad} de "${prev.producto}" (disponible: ${prev.stock}).`);
    }
    nextStock = roundQty(prev.stock - qty);
    delta = -qty;
    tipo = 'salida';
  } else if (mode === 'ajuste') {
    nextStock = qty;
    delta = roundQty(nextStock - prev.stock);
    tipo = 'ajuste';
  } else {
    throw new Error('Tipo de movimiento no válido.');
  }

  const now = new Date().toISOString();
  const updated = {
    ...prev,
    controlarStock: true,
    stock: nextStock,
    actualizadoEn: now
  };
  products[idx] = updated;
  saveProducts(products);
  if (updated.categoria) {
    ensureCategoryExists(updated.categoria);
  }

  const defaultReasons = {
    entrada: 'Reposición de inventario',
    salida: 'Salida manual / merma',
    ajuste: 'Ajuste manual de inventario'
  };

  const movement = appendInventoryMovement({
    id: crypto.randomUUID(),
    fecha: now,
    productoId: updated.id,
    producto: updated.producto,
    tipo,
    cantidad: delta,
    stockAnterior: prev.stock,
    stockNuevo: nextStock,
    referencia: '',
    motivo: String(motivo || '').trim() || defaultReasons[tipo]
  });

  return { product: updated, movement };
}

function validateAndDeductSaleStock(items, numeroTicket, config, dryRun = false) {
  const products = getProducts();
  const byId = new Map(products.map((p) => [p.id, p]));
  const requestedById = new Map();

  for (const item of items) {
    if (!item.id) continue;
    const prevReq = requestedById.get(item.id) || 0;
    requestedById.set(item.id, roundQty(prevReq + item.cantidad));
  }

  if (!config?.allowNegativeStock) {
    for (const [prodId, reqQty] of requestedById.entries()) {
      const product = byId.get(prodId);
      if (!product || !product.controlarStock) continue;
      if (product.stock < reqQty) {
        throw new Error(
          `Stock insuficiente de "${product.producto}". Disponible: ${product.stock} ${product.unidad}, solicitado: ${reqQty} ${product.unidad}.`
        );
      }
    }
  }

  if (dryRun) return [];

  const now = new Date().toISOString();
  const movements = [];
  let changed = false;

  for (const [prodId, reqQty] of requestedById.entries()) {
    const product = byId.get(prodId);
    if (!product || !product.controlarStock) continue;

    const stockAnterior = product.stock;
    const stockNuevo = config?.allowNegativeStock
      ? roundQty(stockAnterior - reqQty)
      : Math.max(0, roundQty(stockAnterior - reqQty));

    product.stock = stockNuevo;
    product.actualizadoEn = now;
    changed = true;

    movements.push(
      appendInventoryMovement({
        id: crypto.randomUUID(),
        fecha: now,
        productoId: product.id,
        producto: product.producto,
        tipo: 'venta',
        cantidad: -reqQty,
        stockAnterior,
        stockNuevo,
        referencia: numeroTicket,
        motivo: `Venta ${numeroTicket}`
      })
    );
  }

  if (changed) {
    saveProducts(products);
  }

  return movements;
}

function reconcileEditedSaleStock(oldItems = [], newItems = [], numeroTicket = '', config = {}, dryRun = false) {
  const products = getProducts();
  const byId = new Map(products.map((p) => [p.id, p]));

  const sumById = (items) => {
    const map = new Map();
    for (const item of items) {
      if (!item?.id) continue;
      map.set(item.id, roundQty((map.get(item.id) || 0) + Number(item.cantidad || 0)));
    }
    return map;
  };

  const oldMap = sumById(oldItems);
  const newMap = sumById(newItems);
  const allIds = new Set([...oldMap.keys(), ...newMap.keys()]);

  if (!config?.allowNegativeStock) {
    for (const prodId of allIds) {
      const product = byId.get(prodId);
      if (!product || !product.controlarStock) continue;
      const deltaReq = roundQty((newMap.get(prodId) || 0) - (oldMap.get(prodId) || 0));
      if (deltaReq > 0 && product.stock < deltaReq) {
        throw new Error(
          `Stock insuficiente de "${product.producto}". Disponible adicional: ${product.stock} ${product.unidad}, necesario: ${deltaReq} ${product.unidad}.`
        );
      }
    }
  }

  if (dryRun) return [];

  const now = new Date().toISOString();
  const movements = [];
  let changed = false;

  for (const prodId of allIds) {
    const product = byId.get(prodId);
    if (!product || !product.controlarStock) continue;
    const deltaReq = roundQty((newMap.get(prodId) || 0) - (oldMap.get(prodId) || 0));
    if (deltaReq === 0) continue;

    const stockAnterior = product.stock;
    const stockNuevo = config?.allowNegativeStock
      ? roundQty(stockAnterior - deltaReq)
      : Math.max(0, roundQty(stockAnterior - deltaReq));

    product.stock = stockNuevo;
    product.actualizadoEn = now;
    changed = true;

    movements.push(
      appendInventoryMovement({
        id: crypto.randomUUID(),
        fecha: now,
        productoId: product.id,
        producto: product.producto,
        tipo: deltaReq > 0 ? 'venta' : 'ajuste',
        cantidad: roundQty(-deltaReq),
        stockAnterior,
        stockNuevo,
        referencia: numeroTicket,
        motivo: `Edición de venta ${numeroTicket}`
      })
    );
  }

  if (changed) {
    saveProducts(products);
  }

  return movements;
}

function deleteProduct(id) {
  const products = getProducts();
  const idx = products.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  const [removed] = products.splice(idx, 1);
  saveProducts(products);
  if (removed.imagen) {
    removeUnusedImage(removed.imagen, products);
  }
  return removed;
}

function removeUnusedImage(imageUrl, remainingProducts) {
  if (!imageUrl.startsWith('/imagenes/')) return;
  const filename = path.basename(imageUrl);
  const stillUsed = remainingProducts.some((p) => p.imagen === imageUrl);
  if (stillUsed) return;
  const fullPath = path.join(IMAGES_DIR, filename);
  try {
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch {
    // Ignorar error si el archivo está bloqueado
  }
}

function getSales() {
  ensureDirs();
  const list = readJsonSafe(SALES_FILE, []);
  return Array.isArray(list) ? list : [];
}

function appendSale(sale) {
  const sales = getSales();
  sales.unshift(sale);
  writeJsonAtomic(SALES_FILE, sales);
  appendSaleCsv(sale);
  return sale;
}

function csvEscape(value) {
  const str = String(value ?? '');
  if (str.includes(';') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatSaleCsvRow(sale) {
  const itemsText = sale.items
    .map((item) => `${item.cantidad}x ${item.producto} (${Number(item.precio).toFixed(2)})`)
    .join(' | ');
  return [
    sale.numeroTicket,
    sale.fecha,
    sale.metodoPago,
    itemsText,
    Number(sale.total).toFixed(2),
    sale.efectivoRecibido !== null && sale.efectivoRecibido !== undefined ? Number(sale.efectivoRecibido).toFixed(2) : '',
    sale.cambio !== null && sale.cambio !== undefined ? Number(sale.cambio).toFixed(2) : '',
    sale.notas || '',
    sale.pdfArchivo || ''
  ].map(csvEscape).join(';') + '\r\n';
}

function appendSaleCsv(sale) {
  fs.appendFileSync(SALES_CSV_FILE, formatSaleCsvRow(sale), 'utf8');
}

function rebuildSalesCsv(sales) {
  const header = '\uFEFFNumeroTicket;Fecha;MetodoPago;Articulos;Total;EfectivoRecibido;Cambio;Notas;FicheroPDF\r\n';
  const rows = [...sales].reverse().map(formatSaleCsvRow).join('');
  fs.writeFileSync(SALES_CSV_FILE, header + rows, 'utf8');
}

function updateSaleAndShift(id, updatedSale) {
  const sales = getSales();
  const idx = sales.findIndex((s) => s.id === id);
  if (idx === -1) return null;

  const prevSale = sales[idx];
  const deltaTotal = roundCurrency(Number(updatedSale.total || 0)) - roundCurrency(Number(prevSale.total || 0));

  sales[idx] = updatedSale;
  writeJsonAtomic(SALES_FILE, sales);
  rebuildSalesCsv(sales);

  const shiftState = getShiftState();
  let shiftChanged = false;
  if (updatedSale.turnoId) {
    if (shiftState.activeShift && shiftState.activeShift.id === updatedSale.turnoId) {
      shiftState.activeShift.totalVendido = Math.max(
        0,
        Math.round((Number(shiftState.activeShift.totalVendido || 0) + deltaTotal + Number.EPSILON) * 100) / 100
      );
      shiftChanged = true;
    } else if (Array.isArray(shiftState.history)) {
      const histShift = shiftState.history.find((h) => h.id === updatedSale.turnoId);
      if (histShift) {
        histShift.totalVendido = Math.max(
          0,
          Math.round((Number(histShift.totalVendido || 0) + deltaTotal + Number.EPSILON) * 100) / 100
        );
        shiftChanged = true;
      }
    }
  }

  if (shiftChanged) {
    saveShiftState(shiftState);
  }

  return { sale: updatedSale, shiftState };
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  const derivedBuf = crypto.scryptSync(String(password || ''), salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derivedBuf.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

function sanitizeUser(user) {
  if (!user) return null;
  const { contrasenaHash, ...safe } = user;
  return safe;
}

function getRawUsers() {
  ensureDirs();
  const list = readJsonSafe(USERS_FILE, []);
  return Array.isArray(list) ? list : [];
}

function hasUsers() {
  return getRawUsers().length > 0;
}

function getUserById(id) {
  const found = getRawUsers().find((u) => u.id === id);
  return sanitizeUser(found);
}

function authenticateUser(usuarioInput, contrasenaInput) {
  const login = String(usuarioInput || '').trim().toLowerCase();
  const pass = String(contrasenaInput || '');
  if (!login || !pass) {
    throw new Error('Debes introducir tu usuario y contraseña.');
  }
  const found = getRawUsers().find(
    (u) => u.usuario.toLowerCase() === login || u.correo.toLowerCase() === login
  );
  if (!found || !verifyPassword(pass, found.contrasenaHash)) {
    throw new Error('Usuario o contraseña incorrectos.');
  }
  if (found.activo === false) {
    throw new Error('Este usuario está desactivado. Contacta al Administrador.');
  }
  return sanitizeUser(found);
}

function getUsers() {
  return getRawUsers().map(sanitizeUser);
}

function createUser(input) {
  const nombre = String(input.nombre || '').trim();
  const apellido = String(input.apellido || '').trim();
  const correo = String(input.correo || '').trim();
  const usuario = String(input.usuario || '').trim();
  const contrasena = String(input.contrasena || '');
  const rol = String(input.rol || '').trim();

  if (!nombre) throw new Error('El nombre es obligatorio.');
  if (!apellido) throw new Error('El apellido es obligatorio.');
  if (!correo || !correo.includes('@')) throw new Error('El correo electrónico no es válido.');
  if (!usuario) throw new Error('El nombre de usuario es obligatorio.');
  if (contrasena.length < 4) throw new Error('La contraseña debe tener al menos 4 caracteres.');
  if (!ALLOWED_ROLES.includes(rol)) {
    throw new Error('El rol debe ser Administrador, Almacenero o Cajera.');
  }

  const users = getRawUsers();
  if (users.some((u) => u.usuario.toLowerCase() === usuario.toLowerCase())) {
    throw new Error(`El usuario "${usuario}" ya existe.`);
  }
  if (users.some((u) => u.correo.toLowerCase() === correo.toLowerCase())) {
    throw new Error(`El correo "${correo}" ya está registrado.`);
  }

  const now = new Date().toISOString();
  const record = {
    id: crypto.randomUUID(),
    nombre,
    apellido,
    correo,
    usuario,
    rol,
    activo: input.activo !== false,
    contrasenaHash: hashPassword(contrasena),
    creadoEn: now,
    actualizadoEn: now
  };

  users.unshift(record);
  writeJsonAtomic(USERS_FILE, users);
  return sanitizeUser(record);
}

function updateUser(id, input) {
  const users = getRawUsers();
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) return null;

  const prev = users[idx];
  const nombre = input.nombre !== undefined ? String(input.nombre).trim() : prev.nombre;
  const apellido = input.apellido !== undefined ? String(input.apellido).trim() : prev.apellido;
  const correo = input.correo !== undefined ? String(input.correo).trim() : prev.correo;
  const usuario = input.usuario !== undefined ? String(input.usuario).trim() : prev.usuario;
  const rol = input.rol !== undefined ? String(input.rol).trim() : prev.rol;
  const contrasena = input.contrasena !== undefined ? String(input.contrasena) : '';

  if (!nombre) throw new Error('El nombre es obligatorio.');
  if (!apellido) throw new Error('El apellido es obligatorio.');
  if (!correo || !correo.includes('@')) throw new Error('El correo electrónico no es válido.');
  if (!usuario) throw new Error('El nombre de usuario es obligatorio.');
  if (!ALLOWED_ROLES.includes(rol)) {
    throw new Error('El rol debe ser Administrador, Almacenero o Cajera.');
  }
  if (contrasena && contrasena.length < 4) {
    throw new Error('La nueva contraseña debe tener al menos 4 caracteres.');
  }

  if (users.some((u, i) => i !== idx && u.usuario.toLowerCase() === usuario.toLowerCase())) {
    throw new Error(`El usuario "${usuario}" ya existe.`);
  }
  if (users.some((u, i) => i !== idx && u.correo.toLowerCase() === correo.toLowerCase())) {
    throw new Error(`El correo "${correo}" ya está registrado.`);
  }

  const updated = {
    ...prev,
    nombre,
    apellido,
    correo,
    usuario,
    rol,
    activo: input.activo !== undefined ? Boolean(input.activo) : prev.activo,
    contrasenaHash: contrasena ? hashPassword(contrasena) : prev.contrasenaHash,
    actualizadoEn: new Date().toISOString()
  };

  users[idx] = updated;
  writeJsonAtomic(USERS_FILE, users);
  return sanitizeUser(updated);
}

function deleteUser(id) {
  const users = getRawUsers();
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) return null;
  const [removed] = users.splice(idx, 1);
  writeJsonAtomic(USERS_FILE, users);
  return sanitizeUser(removed);
}

function getShiftState() {
  ensureDirs();
  const data = readJsonSafe(SHIFTS_FILE, { activeShift: null, history: [] });
  return {
    activeShift: data && data.activeShift ? data.activeShift : null,
    history: Array.isArray(data?.history) ? data.history : []
  };
}

function saveShiftState(state) {
  ensureDirs();
  writeJsonAtomic(SHIFTS_FILE, state);
  return state;
}

function parseCountedMap(items, valueKey = 'cantidadContada') {
  const map = new Map();
  if (Array.isArray(items)) {
    for (const entry of items) {
      if (!entry || !entry.id) continue;
      const rawVal = entry[valueKey] !== undefined ? entry[valueKey] : entry.cantidad;
      if (rawVal === '' || rawVal === null || rawVal === undefined) continue;
      const val = Number(rawVal);
      if (Number.isFinite(val) && val >= 0) {
        map.set(String(entry.id), roundQty(val));
      }
    }
  } else if (items && typeof items === 'object') {
    for (const [id, rawVal] of Object.entries(items)) {
      if (rawVal === '' || rawVal === null || rawVal === undefined) continue;
      const val = Number(rawVal);
      if (Number.isFinite(val) && val >= 0) {
        map.set(String(id), roundQty(val));
      }
    }
  }
  return map;
}

function startShift(user, { countedItems = [], fondoInicial = 0, chequeoNotas = '' } = {}) {
  const state = getShiftState();
  const active = state.activeShift;
  if (active && active.userId !== user.id) {
    const err = new Error(
      `No puedes iniciar turno. ${active.nombreCompleto} está en turno y debe darle al botón Finalizar turno.`
    );
    err.statusCode = 409;
    throw err;
  }
  if (active && active.userId === user.id) {
    return active;
  }

  const parsedFondo =
    fondoInicial === '' || fondoInicial === null || fondoInicial === undefined ? 0 : Number(fondoInicial);
  if (!Number.isFinite(parsedFondo) || parsedFondo < 0) {
    const sym = getConfig().currencySymbol || 'CUP';
    const err = new Error(`Para iniciar el turno debe haber al menos 0 ${sym} en el inicio de caja.`);
    err.statusCode = 400;
    throw err;
  }

  const itemsWithStock = getProducts().filter((p) => p.controlarStock && Number(p.stock) > 0);
  const countedById = parseCountedMap(countedItems, 'cantidadContada');

  const missing = itemsWithStock.filter((p) => !countedById.has(p.id));
  if (missing.length > 0) {
    const err = new Error(
      `Debes ingresar la cantidad de unidades de todos los artículos con stock actual antes de iniciar el turno (faltan ${missing.length}).`
    );
    err.statusCode = 400;
    throw err;
  }

  const checkItems = itemsWithStock.map((p) => {
    const stockSistema = Number(p.stock);
    const stockContado = countedById.get(p.id);
    const diferencia = roundQty(stockContado - stockSistema);
    return {
      id: p.id,
      producto: p.producto,
      stockSistema,
      stockContado,
      diferencia,
      unidad: p.unidad || 'ud.'
    };
  });

  const mismatched = checkItems.filter((i) => i.diferencia !== 0);
  if (mismatched.length > 0) {
    const detail = mismatched
      .slice(0, 3)
      .map((i) => `${i.producto} (sistema: ${i.stockSistema}, contado: ${i.stockContado})`)
      .join(', ');
    const err = new Error(
      `No puedes iniciar el turno. El inventario físico debe coincidir exactamente con el sistema (${mismatched.length} con diferencia: ${detail}).`
    );
    err.statusCode = 400;
    throw err;
  }

  const conDiferencias = 0;

  const now = new Date().toISOString();
  const nombreCompleto = `${user.nombre} ${user.apellido}`.trim() || user.usuario;
  const shift = {
    id: crypto.randomUUID(),
    userId: user.id,
    usuario: user.usuario,
    nombreCompleto,
    rol: user.rol,
    fechaInicio: now,
    fondoInicial: roundCurrency(parsedFondo),
    ventasCount: 0,
    totalVendido: 0,
    chequeoInventario: {
      fecha: now,
      totalArticulos: checkItems.length,
      conDiferencias,
      notas: String(chequeoNotas || '').trim(),
      items: checkItems
    }
  };
  saveShiftState({ activeShift: shift, history: state.history });
  return shift;
}

function assertCanOperateShift(user) {
  const state = getShiftState();
  const active = state.activeShift;
  if (!active) {
    const err = new Error('No hay ningún turno abierto actualmente.');
    err.statusCode = 400;
    throw err;
  }
  if (active.userId !== user.id && user.rol !== 'Administrador') {
    const err = new Error(
      `Solo ${active.nombreCompleto} o un Administrador puede operar este turno.`
    );
    err.statusCode = 403;
    throw err;
  }
  return active;
}

function computeInventoryRecount(reconteoItems) {
  const itemsWithStock = getProducts().filter((p) => p.controlarStock && Number(p.stock) > 0);
  if (itemsWithStock.length === 0) {
    return {
      saleItems: [],
      recountSummary: {
        fecha: new Date().toISOString(),
        totalArticulos: 0,
        unidadesVendidas: 0,
        totalVendidoReconteo: 0,
        items: []
      }
    };
  }

  const countedById = parseCountedMap(reconteoItems, 'cantidadFinal');
  const missing = itemsWithStock.filter((p) => !countedById.has(p.id));
  if (missing.length > 0) {
    const err = new Error(
      `Debes ingresar la cantidad final de todos los artículos con stock antes de confirmar el reconteo (faltan ${missing.length}).`
    );
    err.statusCode = 400;
    throw err;
  }

  const summaryItems = [];
  const saleItems = [];
  let unidadesVendidas = 0;
  let totalVendidoReconteo = 0;

  for (const p of itemsWithStock) {
    const stockSistema = Number(p.stock);
    const stockFinal = countedById.get(p.id);
    if (stockFinal > stockSistema) {
      const err = new Error(
        `El reconteo de "${p.producto}" (${stockFinal}) no puede ser mayor al stock actual en sistema (${stockSistema}).`
      );
      err.statusCode = 400;
      throw err;
    }

    const vendidas = roundQty(stockSistema - stockFinal);
    const importe = roundCurrency(vendidas * Number(p.precio));
    summaryItems.push({
      id: p.id,
      producto: p.producto,
      stockSistema,
      stockFinal,
      vendidas,
      importe,
      unidad: p.unidad || 'ud.'
    });

    if (vendidas > 0) {
      unidadesVendidas = roundQty(unidadesVendidas + vendidas);
      totalVendidoReconteo = roundCurrency(totalVendidoReconteo + importe);
      saleItems.push({
        id: p.id,
        producto: p.producto,
        descripcion: p.descripcion || '',
        precio: roundCurrency(Number(p.precio)),
        cantidad: vendidas,
        subtotal: importe
      });
    }
  }

  return {
    saleItems,
    recountSummary: {
      fecha: new Date().toISOString(),
      totalArticulos: summaryItems.length,
      unidadesVendidas,
      totalVendidoReconteo,
      items: summaryItems
    }
  };
}

function prepareShiftRecount(user, { reconteoItems } = {}) {
  const active = assertCanOperateShift(user);
  const { saleItems, recountSummary } = computeInventoryRecount(reconteoItems);
  return { active, saleItems, recountSummary };
}

function validateShiftEndCash(active, user, { dineroActual, extraTotal = 0 } = {}) {
  if (dineroActual === undefined && user.rol === 'Administrador') {
    return null;
  }
  const trimmed =
    dineroActual === null || dineroActual === undefined ? '' : String(dineroActual).trim();
  if (trimmed === '') {
    const err = new Error('Debes ingresar el dinero actual en caja para finalizar el turno.');
    err.statusCode = 400;
    throw err;
  }
  const parsedCash = Number(trimmed);
  if (!Number.isFinite(parsedCash) || parsedCash < 0) {
    const err = new Error('El dinero actual en caja debe ser un monto válido mayor o igual a 0.');
    err.statusCode = 400;
    throw err;
  }
  const actualRounded = roundCurrency(parsedCash);
  const expectedTotal = roundCurrency(Number(active.totalVendido || 0) + Number(extraTotal || 0));
  if (actualRounded !== expectedTotal) {
    const cfg = getConfig();
    const err = new Error(
      `No puedes finalizar el turno. El dinero actual en caja (${formatMoney(actualRounded, cfg)}) debe coincidir exactamente con el total de ventas en el sistema (${formatMoney(expectedTotal, cfg)}).`
    );
    err.statusCode = 400;
    throw err;
  }
  return actualRounded;
}

function prepareShiftEndRecount(user, { reconteoItems, dineroActual } = {}) {
  const active = assertCanOperateShift(user);
  if (reconteoItems === undefined) {
    validateShiftEndCash(active, user, { dineroActual, extraTotal: 0 });
    return { active, saleItems: [], recountSummary: null };
  }
  const { saleItems, recountSummary } = computeInventoryRecount(reconteoItems);
  const extraTotal = recountSummary ? Number(recountSummary.totalVendidoReconteo || 0) : 0;
  validateShiftEndCash(active, user, { dineroActual, extraTotal });
  return { active, saleItems, recountSummary };
}

function recordRecountInActiveShift(recountSummary, recountSale = null) {
  const state = getShiftState();
  if (!state.activeShift) return null;

  if (recountSale) {
    state.activeShift.ventasCount = Number(state.activeShift.ventasCount || 0) + 1;
    state.activeShift.totalVendido = roundCurrency(
      Number(state.activeShift.totalVendido || 0) + Number(recountSale.total || 0)
    );
  }

  const entry = {
    ...recountSummary,
    ticketGenerado: recountSale ? recountSale.numeroTicket : null
  };
  const prevRecounts = Array.isArray(state.activeShift.reconteos) ? state.activeShift.reconteos : [];
  state.activeShift.reconteos = [entry, ...prevRecounts].slice(0, 100);

  saveShiftState(state);
  return state.activeShift;
}

function endShift(user, { notas = '', recountSummary = null, recountSale = null, dineroActual } = {}) {
  const active = assertCanOperateShift(user);
  const state = getShiftState();

  const extraCount = recountSale ? 1 : 0;
  const extraTotal = recountSale ? Number(recountSale.total || 0) : 0;
  const dineroCierre = validateShiftEndCash(active, user, { dineroActual, extraTotal });

  const closedShift = {
    ...active,
    ventasCount: Number(active.ventasCount || 0) + extraCount,
    totalVendido: roundCurrency(Number(active.totalVendido || 0) + extraTotal),
    ...(dineroCierre !== null ? { dineroCierre } : {}),
    fechaFin: new Date().toISOString(),
    cerradoPor: `${user.nombre} ${user.apellido}`.trim() || user.usuario,
    notas: String(notas || '').trim(),
    ...(recountSummary
      ? {
          reconteoFinal: {
            ...recountSummary,
            ticketGenerado: recountSale ? recountSale.numeroTicket : null
          }
        }
      : {})
  };

  const nextHistory = [closedShift, ...state.history].slice(0, 500);
  saveShiftState({ activeShift: null, history: nextHistory });
  return { closedShift, activeShift: null, history: nextHistory };
}

function recordSaleInActiveShift(saleTotal) {
  const state = getShiftState();
  if (!state.activeShift) return null;
  state.activeShift.ventasCount = Number(state.activeShift.ventasCount || 0) + 1;
  state.activeShift.totalVendido = roundCurrency(
    Number(state.activeShift.totalVendido || 0) + Number(saleTotal || 0)
  );
  saveShiftState(state);
  return state.activeShift;
}

function roundCurrency(num) {
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function formatMoney(amount, config) {
  const val = Number(amount || 0).toFixed(2);
  const sym = config?.currencySymbol || 'CUP';
  if (config?.currencyPosition === 'before') {
    return `${sym} ${val}`;
  }
  return `${val} ${sym}`;
}

module.exports = {
  ROOT_DIR,
  DATA_DIR,
  IMAGES_DIR,
  TICKETS_DIR,
  PRODUCTS_FILE,
  SALES_FILE,
  SALES_CSV_FILE,
  INVENTORY_LOG_FILE,
  INVENTORY_CSV_FILE,
  CATEGORIES_FILE,
  USERS_FILE,
  SHIFTS_FILE,
  CONFIG_FILE,
  ALLOWED_ROLES,
  ensureDirs,
  getConfig,
  saveConfig,
  getProducts,
  saveProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  getUsers,
  hasUsers,
  getUserById,
  authenticateUser,
  createUser,
  updateUser,
  deleteUser,
  getShiftState,
  startShift,
  prepareShiftRecount,
  prepareShiftEndRecount,
  endShift,
  recordRecountInActiveShift,
  recordSaleInActiveShift,
  adjustProductStock,
  validateAndDeductSaleStock,
  reconcileEditedSaleStock,
  getInventoryMovements,
  getSales,
  appendSale,
  updateSaleAndShift,
  roundCurrency,
  formatMoney
};
