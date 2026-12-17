const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('./db');
const elaboration = require('./elaboration');
const { runMigrations } = require('./migrator');
const { migrateJsonToPostgres } = require('./jsonMigrator');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = String(process.env.TPV_DATA_DIR || '').trim()
  ? path.resolve(String(process.env.TPV_DATA_DIR).trim())
  : path.join(ROOT_DIR, 'datos');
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

const ALLOWED_ROLES = ['Administrador', 'Almacenero', 'Cajera', 'Camarero', 'Cocinero', 'Bartender'];

const DEFAULT_CONFIG = {
  businessName: 'La Guajira',
  subtitle: 'Punto de Venta Local',
  businessLogo: '',
  taxId: '',
  address: '',
  phone: '',
  currencySymbol: 'CUP',
  currencyPosition: 'after',
  ticketFormat: 'ticket80',
  ticketFooter: '¡Gracias por su compra!',
  nextTicketNumber: 1,
  allowNegativeStock: false,
  billiardHourlyRate: 0
};

function ensureDirs() {
  for (const dir of [DATA_DIR, IMAGES_DIR, TICKETS_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

async function initDatabase() {
  ensureDirs();
  await db.checkConnection();
  const migrationResult = await runMigrations();
  const jsonMigrationResult = await migrateJsonToPostgres(DATA_DIR);
  return { migrationResult, jsonMigrationResult };
}

function roundQty(num) {
  const n = Number(num);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

function roundCurrency(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function formatMoney(amount, config) {
  const val = Number(amount || 0).toFixed(2);
  const sym = config?.currencySymbol || 'CUP';
  if (config?.currencyPosition === 'before') {
    return `${sym} ${val}`;
  }
  return `${val} ${sym}`;
}

function toIso(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? String(val) : d.toISOString();
}

function mapConfigRow(row) {
  if (!row) return { ...DEFAULT_CONFIG };
  return {
    businessName: row.business_name || DEFAULT_CONFIG.businessName,
    subtitle: row.subtitle ?? DEFAULT_CONFIG.subtitle,
    businessLogo: row.business_logo || '',
    taxId: row.tax_id ?? '',
    address: row.address ?? '',
    phone: row.phone ?? '',
    currencySymbol: row.currency_symbol || DEFAULT_CONFIG.currencySymbol,
    currencyPosition: row.currency_position === 'before' ? 'before' : 'after',
    ticketFormat: row.ticket_format === 'a4' ? 'a4' : 'ticket80',
    ticketFooter: row.ticket_footer ?? DEFAULT_CONFIG.ticketFooter,
    nextTicketNumber: Number(row.next_ticket_number || 1),
    allowNegativeStock: Boolean(row.allow_negative_stock),
    billiardHourlyRate: roundCurrency(row.billiard_hourly_rate || 0)
  };
}

function mapProductRow(row) {
  return {
    id: row.id,
    producto: row.producto,
    precio: roundCurrency(row.precio),
    precioCosto: roundCurrency(row.precio_costo),
    descripcion: row.descripcion || '',
    categoria: row.categoria || '',
    imagen: row.imagen || '',
    activo: Boolean(row.activo),
    controlarStock: Boolean(row.controlar_stock),
    stock: roundQty(row.stock),
    stockMinimo: Math.max(0, roundQty(row.stock_minimo)),
    unidad: row.unidad || 'ud.',
    version: Number(row.version ?? 1),
    creadoEn: toIso(row.creado_en),
    actualizadoEn: toIso(row.actualizado_en)
  };
}

function mapCategoryRow(row) {
  return {
    id: row.id,
    nombre: row.nombre,
    imagen: row.imagen || '',
    creadoEn: toIso(row.creado_en),
    ...(row.actualizado_en ? { actualizadoEn: toIso(row.actualizado_en) } : {})
  };
}

function mapMovementRow(row) {
  return {
    id: row.id,
    fecha: toIso(row.fecha),
    productoId: row.producto_id || null,
    producto: row.producto,
    tipo: row.tipo,
    cantidad: roundQty(row.cantidad),
    stockAnterior: roundQty(row.stock_anterior),
    stockNuevo: roundQty(row.stock_nuevo),
    referencia: row.referencia || '',
    motivo: row.motivo || ''
  };
}

function mapUserRow(row, includeHash = false) {
  if (!row) return null;
  const user = {
    id: row.id,
    nombre: row.nombre,
    apellido: row.apellido,
    correo: row.correo,
    usuario: row.usuario,
    rol: row.rol,
    activo: Boolean(row.activo),
    creadoEn: toIso(row.creado_en),
    actualizadoEn: toIso(row.actualizado_en)
  };
  if (includeHash) {
    user.contrasenaHash = row.contrasena_hash;
  }
  return user;
}

function mapShiftRow(row) {
  if (!row) return null;
  const shift = {
    id: row.id,
    userId: row.user_id,
    usuario: row.usuario,
    nombreCompleto: row.nombre_completo,
    rol: row.rol,
    fechaInicio: toIso(row.fecha_inicio),
    fondoInicial: roundCurrency(row.fondo_inicial),
    ventasCount: Number(row.ventas_count || 0),
    totalVendido: roundCurrency(row.total_vendido)
  };
  if (row.chequeo_inventario) shift.chequeoInventario = row.chequeo_inventario;
  if (Array.isArray(row.reconteos) && row.reconteos.length > 0) shift.reconteos = row.reconteos;
  if (row.fecha_fin) shift.fechaFin = toIso(row.fecha_fin);
  if (row.dinero_cierre !== null && row.dinero_cierre !== undefined) {
    shift.dineroCierre = roundCurrency(row.dinero_cierre);
  }
  if (row.desglose_billetes) shift.desgloseBilletes = row.desglose_billetes;
  if (row.cerrado_por) shift.cerradoPor = row.cerrado_por;
  if (row.notas) shift.notas = row.notas;
  if (row.reconteo_final) shift.reconteoFinal = row.reconteo_final;
  return shift;
}

function mapShiftRequestRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    usuario: row.usuario,
    nombreCompleto: row.nombre_completo,
    rol: row.rol,
    estado: row.estado,
    notasCajero: row.notas_cajero || '',
    notasAdmin: row.notas_admin || '',
    revisadoPorId: row.revisado_por_id || null,
    revisadoPor: row.revisado_por || null,
    turnoId: row.turno_id || null,
    fondoInicial: roundCurrency(row.fondo_inicial || 0),
    inventarioAsignado: row.inventario_asignado || null,
    rechazoCajera: row.rechazo_cajera || null,
    creadoEn: toIso(row.creado_en),
    revisadoEn: row.revisado_en ? toIso(row.revisado_en) : null,
    actualizadoEn: toIso(row.actualizado_en)
  };
}

function mapShiftCloseRequestRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    turnoId: row.turno_id,
    userId: row.user_id,
    usuario: row.usuario,
    nombreCompleto: row.nombre_completo,
    rol: row.rol,
    estado: row.estado,
    dineroContado: roundCurrency(row.dinero_contado || 0),
    totalEsperado: roundCurrency(row.total_esperado || 0),
    diferencia: roundCurrency(row.diferencia || 0),
    desgloseBilletes: row.desglose_billetes || null,
    cuadreCaja: row.cuadre_caja || null,
    notasCajero: row.notas_cajero || '',
    notasAdmin: row.notas_admin || '',
    revisadoPorId: row.revisado_por_id || null,
    revisadoPor: row.revisado_por || null,
    creadoEn: toIso(row.creado_en),
    revisadoEn: row.revisado_en ? toIso(row.revisado_en) : null,
    actualizadoEn: toIso(row.actualizado_en)
  };
}

function mapSaleRow(row, items = []) {
  return {
    id: row.id,
    numeroTicket: row.numero_ticket,
    fecha: toIso(row.fecha),
    items,
    total: roundCurrency(row.total),
    metodoPago: row.metodo_pago,
    efectivoRecibido:
      row.efectivo_recibido !== null && row.efectivo_recibido !== undefined
        ? roundCurrency(row.efectivo_recibido)
        : null,
    cambio:
      row.cambio !== null && row.cambio !== undefined ? roundCurrency(row.cambio) : null,
    notas: row.notas || '',
    vendedor: row.vendedor || '',
    turnoId: row.turno_id || null,
    pdfArchivo: row.pdf_archivo || '',
    pdfUrl: row.pdf_url || '',
    pdfPath: row.pdf_path || '',
    ...(row.es_cierre_reconteo ? { esCierreReconteo: true } : {}),
    ...(row.es_reconteo_inventario ? { esReconteoInventario: true } : {}),
    ...(row.client_request_id ? { clientRequestId: row.client_request_id } : {}),
    ...(row.origen && row.origen !== 'tpv' ? { origen: row.origen } : {}),
    ...(row.table_account_id ? { tableAccountId: row.table_account_id } : {}),
    ...(row.mesa_nombre ? { mesaNombre: row.mesa_nombre } : {}),
    ...(row.area_nombre ? { areaNombre: row.area_nombre } : {}),
    ...(row.editado_en ? { editadoEn: toIso(row.editado_en) } : {}),
    ...(row.editado_por ? { editadoPor: row.editado_por } : {})
  };
}

async function findSaleByClientRequestId(client, clientRequestId) {
  if (!clientRequestId) return null;
  const saleRes = await client.query(
    'SELECT * FROM sales WHERE client_request_id = $1 LIMIT 1',
    [clientRequestId]
  );
  if (saleRes.rowCount === 0) return null;

  const row = saleRes.rows[0];
  const itemsRes = await client.query(
    'SELECT * FROM sale_items WHERE sale_id = $1 ORDER BY item_order ASC',
    [row.id]
  );
  const items = itemsRes.rows.map((r) => ({
    id: r.product_id || null,
    producto: r.producto,
    descripcion: r.descripcion || '',
    precio: roundCurrency(r.precio),
    cantidad: roundQty(r.cantidad),
    subtotal: roundCurrency(r.subtotal)
  }));
  return mapSaleRow(row, items);
}

// ---------- Configuración ----------
async function getConfig(client = null) {
  const runner = client || db;
  await runner.query('INSERT INTO config (id) VALUES (1) ON CONFLICT (id) DO NOTHING');
  const res = await runner.query('SELECT * FROM config WHERE id = 1');
  return mapConfigRow(res.rows[0]);
}

async function saveConfig(patch) {
  return db.withTransaction(async (client) => {
    await client.query('INSERT INTO config (id) VALUES (1) ON CONFLICT (id) DO NOTHING');
    const currentRes = await client.query('SELECT * FROM config WHERE id = 1 FOR UPDATE');
    const current = mapConfigRow(currentRes.rows[0]);

    const updated = {
      businessName:
        typeof patch.businessName === 'string'
          ? patch.businessName.trim() || 'La Guajira'
          : current.businessName,
      subtitle: typeof patch.subtitle === 'string' ? patch.subtitle.trim() : current.subtitle,
      businessLogo:
        typeof patch.businessLogo === 'string' ? patch.businessLogo.trim() : current.businessLogo,
      taxId: typeof patch.taxId === 'string' ? patch.taxId.trim() : current.taxId,
      address: typeof patch.address === 'string' ? patch.address.trim() : current.address,
      phone: typeof patch.phone === 'string' ? patch.phone.trim() : current.phone,
      currencySymbol:
        typeof patch.currencySymbol === 'string'
          ? patch.currencySymbol.trim() || 'CUP'
          : current.currencySymbol,
      currencyPosition:
        patch.currencyPosition === 'before'
          ? 'before'
          : patch.currencyPosition === 'after'
            ? 'after'
            : current.currencyPosition,
      ticketFormat:
        patch.ticketFormat === 'a4'
          ? 'a4'
          : patch.ticketFormat === 'ticket80'
            ? 'ticket80'
            : current.ticketFormat,
      ticketFooter:
        typeof patch.ticketFooter === 'string' ? patch.ticketFooter.trim() : current.ticketFooter,
      nextTicketNumber:
        Number.isInteger(patch.nextTicketNumber) && patch.nextTicketNumber > 0
          ? patch.nextTicketNumber
          : current.nextTicketNumber,
      allowNegativeStock:
        patch.allowNegativeStock !== undefined
          ? Boolean(patch.allowNegativeStock)
          : current.allowNegativeStock,
      billiardHourlyRate:
        patch.billiardHourlyRate !== undefined &&
        patch.billiardHourlyRate !== null &&
        patch.billiardHourlyRate !== '' &&
        Number.isFinite(Number(patch.billiardHourlyRate)) &&
        Number(patch.billiardHourlyRate) >= 0
          ? roundCurrency(Number(patch.billiardHourlyRate))
          : current.billiardHourlyRate
    };

    const res = await client.query(
      `UPDATE config SET
         business_name = $1,
         subtitle = $2,
         tax_id = $3,
         address = $4,
         phone = $5,
         currency_symbol = $6,
         currency_position = $7,
         ticket_format = $8,
         ticket_footer = $9,
         next_ticket_number = $10,
         allow_negative_stock = $11,
         business_logo = $12,
         billiard_hourly_rate = $13,
         updated_at = NOW()
       WHERE id = 1
       RETURNING *`,
      [
        updated.businessName,
        updated.subtitle,
        updated.taxId,
        updated.address,
        updated.phone,
        updated.currencySymbol,
        updated.currencyPosition,
        updated.ticketFormat,
        updated.ticketFooter,
        updated.nextTicketNumber,
        updated.allowNegativeStock,
        updated.businessLogo,
        updated.billiardHourlyRate
      ]
    );
    return mapConfigRow(res.rows[0]);
  });
}

// ---------- Categorías ----------
async function ensureCategoryExists(nombre, client = null) {
  const clean = String(nombre || '').trim();
  if (!clean) return null;
  const runner = client || db;
  const existing = await runner.query(
    'SELECT * FROM categories WHERE LOWER(nombre) = LOWER($1) LIMIT 1',
    [clean]
  );
  if (existing.rowCount > 0) return mapCategoryRow(existing.rows[0]);

  const id = crypto.randomUUID();
  const ins = await runner.query(
    `INSERT INTO categories (id, nombre, creado_en)
     VALUES ($1, $2, NOW())
     ON CONFLICT DO NOTHING
     RETURNING *`,
    [id, clean]
  );
  if (ins.rowCount > 0) return mapCategoryRow(ins.rows[0]);

  const retry = await runner.query(
    'SELECT * FROM categories WHERE LOWER(nombre) = LOWER($1) LIMIT 1',
    [clean]
  );
  return retry.rowCount > 0 ? mapCategoryRow(retry.rows[0]) : null;
}

async function getCategories() {
  const res = await db.query('SELECT * FROM categories ORDER BY LOWER(nombre) ASC');
  return res.rows.map(mapCategoryRow);
}

async function createCategory(nombreOrInput, imagenArg = '') {
  const isObj = nombreOrInput && typeof nombreOrInput === 'object';
  const clean = String(isObj ? nombreOrInput.nombre || '' : nombreOrInput || '').trim();
  const imagen = String(isObj ? nombreOrInput.imagen || '' : imagenArg || '').trim();
  if (!clean) {
    throw new Error('El nombre de la categoría es obligatorio.');
  }
  const existing = await db.query(
    'SELECT 1 FROM categories WHERE LOWER(nombre) = LOWER($1) LIMIT 1',
    [clean]
  );
  if (existing.rowCount > 0) {
    throw new Error(`La categoría "${clean}" ya existe.`);
  }
  const res = await db.query(
    `INSERT INTO categories (id, nombre, imagen, creado_en)
     VALUES ($1, $2, $3, NOW())
     RETURNING *`,
    [crypto.randomUUID(), clean, imagen]
  );
  return mapCategoryRow(res.rows[0]);
}

async function updateCategory(id, nombreOrInput, imagenArg = undefined) {
  const isObj = nombreOrInput && typeof nombreOrInput === 'object';
  const rawName = isObj ? nombreOrInput.nombre : nombreOrInput;
  const rawImg = isObj ? nombreOrInput.imagen : imagenArg;
  const clean = String(rawName || '').trim();
  if (!clean) {
    throw new Error('El nombre de la categoría es obligatorio.');
  }
  return db.withTransaction(async (client) => {
    const curRes = await client.query('SELECT * FROM categories WHERE id = $1 FOR UPDATE', [id]);
    if (curRes.rowCount === 0) return null;
    const oldName = curRes.rows[0].nombre;
    const nextImage =
      rawImg !== undefined ? String(rawImg || '').trim() : String(curRes.rows[0].imagen || '');

    const dupRes = await client.query(
      'SELECT 1 FROM categories WHERE id <> $1 AND LOWER(nombre) = LOWER($2) LIMIT 1',
      [id, clean]
    );
    if (dupRes.rowCount > 0) {
      throw new Error(`Ya existe otra categoría llamada "${clean}".`);
    }

    const updRes = await client.query(
      `UPDATE categories SET nombre = $1, imagen = $2, actualizado_en = NOW()
       WHERE id = $3
       RETURNING *`,
      [clean, nextImage, id]
    );

    if (oldName !== clean) {
      await client.query(
        'UPDATE products SET categoria = $1, actualizado_en = NOW() WHERE LOWER(categoria) = LOWER($2)',
        [clean, oldName]
      );
    }
    return mapCategoryRow(updRes.rows[0]);
  });
}

async function deleteCategory(id) {
  return db.withTransaction(async (client) => {
    const delRes = await client.query('DELETE FROM categories WHERE id = $1 RETURNING *', [id]);
    if (delRes.rowCount === 0) return null;
    const removed = mapCategoryRow(delRes.rows[0]);
    await client.query(
      "UPDATE products SET categoria = '', actualizado_en = NOW() WHERE LOWER(categoria) = LOWER($1)",
      [removed.nombre]
    );
    return removed;
  });
}

// ---------- Inventario y Movimientos ----------
async function insertMovement(client, mov) {
  const res = await client.query(
    `INSERT INTO inventory_movements (
       id, fecha, producto_id, producto, tipo, cantidad, stock_anterior, stock_nuevo, referencia, motivo
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING *`,
    [
      mov.id || crypto.randomUUID(),
      mov.fecha || new Date().toISOString(),
      mov.productoId || null,
      mov.producto,
      mov.tipo,
      roundQty(mov.cantidad),
      roundQty(mov.stockAnterior),
      roundQty(mov.stockNuevo),
      mov.referencia || '',
      mov.motivo || ''
    ]
  );
  return mapMovementRow(res.rows[0]);
}

async function getInventoryMovements() {
  const res = await db.query(
    'SELECT * FROM inventory_movements ORDER BY fecha DESC LIMIT 5000'
  );
  return res.rows.map(mapMovementRow);
}

// ---------- Productos ----------
async function getProducts(client = null) {
  const runner = client || db;
  const res = await runner.query('SELECT * FROM products ORDER BY creado_en ASC, producto ASC');
  return res.rows.map(mapProductRow);
}

async function removeUnusedImageIfOrphaned(imageUrl, excludeId = null) {
  if (!imageUrl || !imageUrl.startsWith('/imagenes/')) return;
  const res = excludeId
    ? await db.query('SELECT 1 FROM products WHERE imagen = $1 AND id <> $2 LIMIT 1', [imageUrl, excludeId])
    : await db.query('SELECT 1 FROM products WHERE imagen = $1 LIMIT 1', [imageUrl]);
  if (res.rowCount > 0) return;

  const fullPath = path.join(IMAGES_DIR, path.basename(imageUrl));
  try {
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch {
    // Ignorar si el archivo está bloqueado
  }
}

async function createProduct(input) {
  return db.withTransaction(async (client) => {
    const now = new Date().toISOString();
    const controlarStock = input.controlarStock !== undefined ? Boolean(input.controlarStock) : true;
    const stock = Math.max(0, roundQty(input.stock ?? 0));
    const stockMinimo = Math.max(0, roundQty(input.stockMinimo ?? 5));
    const id = crypto.randomUUID();
    const categoria = String(input.categoria || '').trim();

    const res = await client.query(
      `INSERT INTO products (
         id, producto, precio, precio_costo, descripcion, categoria, imagen,
         activo, controlar_stock, stock, stock_minimo, unidad, creado_en, actualizado_en
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       RETURNING *`,
      [
        id,
        String(input.producto || '').trim(),
        roundCurrency(Number(input.precio)),
        roundCurrency(Number(input.precioCosto ?? 0)),
        String(input.descripcion || '').trim(),
        categoria,
        input.imagen ? String(input.imagen).trim() : '',
        input.activo !== false,
        controlarStock,
        stock,
        stockMinimo,
        String(input.unidad || 'ud.').trim() || 'ud.',
        now,
        now
      ]
    );
    const product = mapProductRow(res.rows[0]);

    if (categoria) {
      await ensureCategoryExists(categoria, client);
    }

    if (controlarStock && stock > 0) {
      await insertMovement(client, {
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
  });
}

async function updateProduct(id, input) {
  let prevImageToClean = null;
  const expectedVersion = Number(input?.version);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    const err = new Error('La versión del producto es obligatoria y debe ser un número entero válido.');
    err.statusCode = 400;
    err.code = 'PRODUCT_VERSION_REQUIRED';
    throw err;
  }

  const updated = await db.withTransaction(async (client) => {
    const prevRes = await client.query('SELECT * FROM products WHERE id = $1 FOR UPDATE', [id]);
    if (prevRes.rowCount === 0) return null;

    const prev = mapProductRow(prevRes.rows[0]);
    if (prev.version !== expectedVersion) {
      const err = new Error(
        'Este producto fue modificado por otro usuario. Actualiza la información antes de guardar'
      );
      err.statusCode = 409;
      err.code = 'PRODUCT_VERSION_CONFLICT';
      err.currentProduct = prev;
      throw err;
    }

    const now = new Date().toISOString();
    const nextControl = input.controlarStock !== undefined ? Boolean(input.controlarStock) : prev.controlarStock;
    const nextMin = input.stockMinimo !== undefined ? Math.max(0, roundQty(input.stockMinimo)) : prev.stockMinimo;
    const nextCategory = input.categoria !== undefined ? String(input.categoria).trim() : prev.categoria;
    const nextImagen = input.imagen !== undefined ? String(input.imagen).trim() : prev.imagen;

    // Nunca sobrescribir el stock al editar datos del artículo; el stock solo cambia por ventas o ajustes de inventario.
    const res = await client.query(
      `UPDATE products SET
         producto = $1,
         precio = $2,
         precio_costo = $3,
         descripcion = $4,
         categoria = $5,
         imagen = $6,
         activo = $7,
         controlar_stock = $8,
         stock_minimo = $9,
         unidad = $10,
         actualizado_en = $11,
         version = version + 1
       WHERE id = $12 AND version = $13
       RETURNING *`,
      [
        input.producto !== undefined ? String(input.producto).trim() : prev.producto,
        input.precio !== undefined ? roundCurrency(Number(input.precio)) : prev.precio,
        input.precioCosto !== undefined ? roundCurrency(Number(input.precioCosto)) : prev.precioCosto,
        input.descripcion !== undefined ? String(input.descripcion).trim() : prev.descripcion,
        nextCategory,
        nextImagen,
        input.activo !== undefined ? Boolean(input.activo) : prev.activo,
        nextControl,
        nextMin,
        input.unidad !== undefined ? (String(input.unidad || 'ud.').trim() || 'ud.') : prev.unidad,
        now,
        id,
        expectedVersion
      ]
    );
    if (res.rowCount === 0) {
      const latestRes = await client.query('SELECT * FROM products WHERE id = $1', [id]);
      const err = new Error(
        'Este producto fue modificado por otro usuario. Actualiza la información antes de guardar'
      );
      err.statusCode = 409;
      err.code = 'PRODUCT_VERSION_CONFLICT';
      err.currentProduct = latestRes.rowCount > 0 ? mapProductRow(latestRes.rows[0]) : null;
      throw err;
    }

    const nextProd = mapProductRow(res.rows[0]);

    if (prev.imagen && prev.imagen !== nextProd.imagen) {
      prevImageToClean = prev.imagen;
    }

    if (nextProd.categoria) {
      await ensureCategoryExists(nextProd.categoria, client);
    }

    return nextProd;
  });

  if (prevImageToClean) {
    await removeUnusedImageIfOrphaned(prevImageToClean, id);
  }
  return updated;
}

async function deleteProduct(id) {
  const res = await db.query('DELETE FROM products WHERE id = $1 RETURNING *', [id]);
  if (res.rowCount === 0) return null;
  const removed = mapProductRow(res.rows[0]);
  if (removed.imagen) {
    await removeUnusedImageIfOrphaned(removed.imagen, null);
  }
  return removed;
}

async function adjustProductStock(id, { mode, cantidad, motivo = '' }) {
  return db.withTransaction(async (client) => {
    const prevRes = await client.query('SELECT * FROM products WHERE id = $1 FOR UPDATE', [id]);
    if (prevRes.rowCount === 0) return null;
    const prev = mapProductRow(prevRes.rows[0]);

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
        throw new Error(
          `No puedes retirar ${qty} ${prev.unidad} de "${prev.producto}" (disponible: ${prev.stock}).`
        );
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
    const updRes = await client.query(
      `UPDATE products SET controlar_stock = TRUE, stock = $1, actualizado_en = $2
       WHERE id = $3
       RETURNING *`,
      [nextStock, now, id]
    );
    const updated = mapProductRow(updRes.rows[0]);

    const defaultReasons = {
      entrada: 'Reposición de inventario',
      salida: 'Salida manual / merma',
      ajuste: 'Ajuste manual de inventario'
    };

    const movement = await insertMovement(client, {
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
  });
}

// ---------- Usuarios y Autenticación ----------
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

async function hasUsers() {
  const res = await db.query('SELECT 1 FROM users LIMIT 1');
  return res.rowCount > 0;
}

async function getUserById(id) {
  const res = await db.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
  return res.rowCount > 0 ? mapUserRow(res.rows[0], false) : null;
}

async function authenticateUser(usuarioInput, contrasenaInput) {
  const login = String(usuarioInput || '').trim().toLowerCase();
  const pass = String(contrasenaInput || '');
  if (!login || !pass) {
    throw new Error('Debes introducir tu usuario y contraseña.');
  }
  const res = await db.query(
    'SELECT * FROM users WHERE LOWER(usuario) = $1 OR LOWER(correo) = $1 LIMIT 1',
    [login]
  );
  const found = res.rowCount > 0 ? mapUserRow(res.rows[0], true) : null;
  if (!found || !verifyPassword(pass, found.contrasenaHash)) {
    throw new Error('Usuario o contraseña incorrectos.');
  }
  if (found.activo === false) {
    throw new Error('Este usuario está desactivado. Contacta al Administrador.');
  }
  const { contrasenaHash, ...safe } = found;
  return safe;
}

async function getUsers() {
  const res = await db.query('SELECT * FROM users ORDER BY creado_en DESC');
  return res.rows.map((r) => mapUserRow(r, false));
}

async function createUser(input) {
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
    throw new Error('El rol debe ser Administrador, Almacenero, Cajera, Camarero, Cocinero o Bartender.');
  }

  return db.withTransaction(async (client) => {
    const dupUser = await client.query(
      'SELECT 1 FROM users WHERE LOWER(usuario) = LOWER($1) LIMIT 1',
      [usuario]
    );
    if (dupUser.rowCount > 0) {
      throw new Error(`El usuario "${usuario}" ya existe.`);
    }
    const dupMail = await client.query(
      'SELECT 1 FROM users WHERE LOWER(correo) = LOWER($1) LIMIT 1',
      [correo]
    );
    if (dupMail.rowCount > 0) {
      throw new Error(`El correo "${correo}" ya está registrado.`);
    }

    const now = new Date().toISOString();
    const res = await client.query(
      `INSERT INTO users (
         id, nombre, apellido, correo, usuario, rol, activo, contrasena_hash, creado_en, actualizado_en
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING *`,
      [
        crypto.randomUUID(),
        nombre,
        apellido,
        correo,
        usuario,
        rol,
        input.activo !== false,
        hashPassword(contrasena),
        now,
        now
      ]
    );
    return mapUserRow(res.rows[0], false);
  });
}

async function updateUser(id, input) {
  return db.withTransaction(async (client) => {
    const prevRes = await client.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [id]);
    if (prevRes.rowCount === 0) return null;
    const prev = mapUserRow(prevRes.rows[0], true);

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
      throw new Error('El rol debe ser Administrador, Almacenero, Cajera, Camarero, Cocinero o Bartender.');
    }
    if (contrasena && contrasena.length < 4) {
      throw new Error('La nueva contraseña debe tener al menos 4 caracteres.');
    }

    const dupUser = await client.query(
      'SELECT 1 FROM users WHERE id <> $1 AND LOWER(usuario) = LOWER($2) LIMIT 1',
      [id, usuario]
    );
    if (dupUser.rowCount > 0) {
      throw new Error(`El usuario "${usuario}" ya existe.`);
    }
    const dupMail = await client.query(
      'SELECT 1 FROM users WHERE id <> $1 AND LOWER(correo) = LOWER($2) LIMIT 1',
      [id, correo]
    );
    if (dupMail.rowCount > 0) {
      throw new Error(`El correo "${correo}" ya está registrado.`);
    }

    const res = await client.query(
      `UPDATE users SET
         nombre = $1,
         apellido = $2,
         correo = $3,
         usuario = $4,
         rol = $5,
         activo = $6,
         contrasena_hash = $7,
         actualizado_en = NOW()
       WHERE id = $8
       RETURNING *`,
      [
        nombre,
        apellido,
        correo,
        usuario,
        rol,
        input.activo !== undefined ? Boolean(input.activo) : prev.activo,
        contrasena ? hashPassword(contrasena) : prev.contrasenaHash,
        id
      ]
    );
    return mapUserRow(res.rows[0], false);
  });
}

async function deleteUser(id) {
  const res = await db.query('DELETE FROM users WHERE id = $1 RETURNING *', [id]);
  return res.rowCount > 0 ? mapUserRow(res.rows[0], false) : null;
}

// ---------- Turnos y Reconteo ----------
async function getShiftRequests(client = null) {
  const runner = client || db;
  const res = await runner.query(
    'SELECT * FROM shift_requests ORDER BY creado_en DESC LIMIT 200'
  );
  return res.rows.map(mapShiftRequestRow);
}

async function attachMissingVentasPorArea(runner, closeRequests = []) {
  const missing = closeRequests.filter(
    (req) => req && req.turnoId && (!req.cuadreCaja || !req.cuadreCaja.ventasPorArea)
  );
  if (missing.length === 0) return closeRequests;

  const turnoIds = Array.from(new Set(missing.map((r) => String(r.turnoId))));
  try {
    const res = await runner.query(
      `SELECT s.turno_id, si.sale_id, si.item_type, si.product_id, si.elaborated_product_id,
              si.cantidad, si.subtotal, ep.destino_kds
         FROM sales s
         JOIN sale_items si ON si.sale_id = s.id
         LEFT JOIN elaborated_products ep ON ep.id = si.elaborated_product_id
        WHERE s.turno_id = ANY($1::text[])`,
      [turnoIds]
    );

    const byShift = new Map();
    const seenSalesByShift = new Map();
    for (const id of turnoIds) {
      byShift.set(id, {
        bar: { count: 0, unidades: 0, total: 0 },
        cocina: { count: 0, unidades: 0, total: 0 },
        productos: { count: 0, unidades: 0, total: 0 },
        billar: { count: 0, unidades: 0, total: 0 }
      });
      seenSalesByShift.set(id, {
        bar: new Set(),
        cocina: new Set(),
        productos: new Set(),
        billar: new Set()
      });
    }

    for (const row of res.rows) {
      const tid = String(row.turno_id);
      const bucket = byShift.get(tid);
      const seen = seenSalesByShift.get(tid);
      if (!bucket || !seen) continue;
      const itemType =
        row.item_type ||
        (row.elaborated_product_id ? 'elaborated' : row.product_id ? 'physical' : 'service');
      let areaKey = 'productos';
      if (itemType === 'elaborated') {
        areaKey = row.destino_kds === 'bar' ? 'bar' : 'cocina';
      } else if (itemType === 'service') {
        areaKey = 'billar';
      }
      bucket[areaKey].unidades = roundQty(bucket[areaKey].unidades + Number(row.cantidad || 0));
      bucket[areaKey].total = roundCurrency(bucket[areaKey].total + Number(row.subtotal || 0));
      seen[areaKey].add(String(row.sale_id));
    }

    for (const [tid, bucket] of byShift.entries()) {
      const seen = seenSalesByShift.get(tid);
      for (const areaKey of ['bar', 'cocina', 'productos', 'billar']) {
        bucket[areaKey].count = seen[areaKey].size;
      }
    }

    for (const req of missing) {
      const computed = byShift.get(String(req.turnoId));
      if (computed) {
        req.cuadreCaja = { ...(req.cuadreCaja || {}), ventasPorArea: computed };
      }
    }
  } catch {
    // Si falla la consulta auxiliar, se mantiene el cuadre original y el fallback en UI/PDF
  }
  return closeRequests;
}

async function getShiftCloseRequestById(id, client = null) {
  const runner = client || db;
  const res = await runner.query(
    'SELECT * FROM shift_close_requests WHERE id = $1 LIMIT 1',
    [String(id || '').trim()]
  );
  if (res.rowCount === 0) return null;
  const mapped = mapShiftCloseRequestRow(res.rows[0]);
  await attachMissingVentasPorArea(runner, [mapped]);
  return mapped;
}

async function getShiftState(client = null) {
  const runner = client || db;
  const [activeRes, histRes, reqRes, closeReqRes] = await Promise.all([
    runner.query('SELECT * FROM shifts WHERE fecha_fin IS NULL ORDER BY fecha_inicio DESC LIMIT 1'),
    runner.query('SELECT * FROM shifts WHERE fecha_fin IS NOT NULL ORDER BY fecha_fin DESC LIMIT 500'),
    runner.query('SELECT * FROM shift_requests ORDER BY creado_en DESC LIMIT 200'),
    runner.query('SELECT * FROM shift_close_requests ORDER BY creado_en DESC LIMIT 200')
  ]);
  const requests = reqRes.rows.map(mapShiftRequestRow);
  const closeRequests = closeReqRes.rows.map(mapShiftCloseRequestRow);
  await attachMissingVentasPorArea(runner, closeRequests);
  return {
    activeShift: activeRes.rowCount > 0 ? mapShiftRow(activeRes.rows[0]) : null,
    history: histRes.rows.map(mapShiftRow),
    requests,
    pendingRequests: requests.filter((r) => r.estado === 'pending'),
    closeRequests,
    pendingCloseRequests: closeRequests.filter((r) => r.estado === 'pending')
  };
}

async function createShiftRequest(user, { notas = '' } = {}) {
  return db.withTransaction(async (client) => {
    const activeRes = await client.query(
      'SELECT * FROM shifts WHERE fecha_fin IS NULL FOR UPDATE'
    );
    const active = activeRes.rowCount > 0 ? mapShiftRow(activeRes.rows[0]) : null;
    if (active && active.userId !== user.id) {
      const err = new Error(
        `No puedes iniciar turno. ${active.nombreCompleto} está en turno y debe darle al botón Finalizar turno.`
      );
      err.statusCode = 409;
      throw err;
    }
    if (active && active.userId === user.id) {
      const err = new Error('Ya tienes un turno activo en este momento.');
      err.statusCode = 409;
      throw err;
    }

    const existingRes = await client.query(
      `SELECT * FROM shift_requests
       WHERE user_id = $1 AND estado IN ('pending', 'approved')
       ORDER BY creado_en DESC
       LIMIT 1
       FOR UPDATE`,
      [user.id]
    );
    if (existingRes.rowCount > 0) {
      return {
        request: mapShiftRequestRow(existingRes.rows[0]),
        created: false
      };
    }

    const now = new Date().toISOString();
    const nombreCompleto = `${user.nombre} ${user.apellido}`.trim() || user.usuario;
    const insRes = await client.query(
      `INSERT INTO shift_requests (
         id, user_id, usuario, nombre_completo, rol, estado,
         notas_cajero, notas_admin, creado_en, actualizado_en
       ) VALUES ($1,$2,$3,$4,$5,'pending',$6,'',$7,$7)
       RETURNING *`,
      [
        crypto.randomUUID(),
        user.id,
        user.usuario,
        nombreCompleto,
        user.rol,
        String(notas || '').trim().slice(0, 180),
        now
      ]
    );
    return {
      request: mapShiftRequestRow(insRes.rows[0]),
      created: true
    };
  });
}

async function approveShiftRequest(
  requestId,
  adminUser,
  { notas = '', inventarioItems, fondoInicial = 0 } = {}
) {
  if (!adminUser || adminUser.rol !== 'Administrador') {
    const err = new Error('Solo el Administrador puede asignar inventario para iniciar el turno.');
    err.statusCode = 403;
    throw err;
  }

  return db.withTransaction(async (client) => {
    const activeRes = await client.query(
      'SELECT * FROM shifts WHERE fecha_fin IS NULL FOR UPDATE'
    );
    const active = activeRes.rowCount > 0 ? mapShiftRow(activeRes.rows[0]) : null;
    if (active) {
      const err = new Error(
        `No se puede asignar inventario porque ${active.nombreCompleto} ya tiene un turno activo.`
      );
      err.statusCode = 409;
      throw err;
    }

    const reqRes = await client.query(
      'SELECT * FROM shift_requests WHERE id = $1 FOR UPDATE',
      [String(requestId || '').trim()]
    );
    if (reqRes.rowCount === 0) {
      const err = new Error('Solicitud de inicio de turno no encontrada.');
      err.statusCode = 404;
      throw err;
    }
    const target = mapShiftRequestRow(reqRes.rows[0]);
    if (target.estado === 'approved' && inventarioItems === undefined) {
      return target;
    }
    if (target.estado !== 'pending' && target.estado !== 'approved') {
      const err = new Error('Esta solicitud ya fue procesada y no se puede asignar inventario.');
      err.statusCode = 409;
      throw err;
    }

    const otherApprovedRes = await client.query(
      `SELECT * FROM shift_requests
       WHERE estado = 'approved' AND id <> $1
       LIMIT 1
       FOR UPDATE`,
      [target.id]
    );
    if (otherApprovedRes.rowCount > 0) {
      const other = mapShiftRequestRow(otherApprovedRes.rows[0]);
      const err = new Error(
        `Ya existe inventario asignado pendiente de confirmación para ${other.nombreCompleto}. Espera a que abra turno o recházala primero.`
      );
      err.statusCode = 409;
      throw err;
    }

    const parsedFondo =
      fondoInicial === '' || fondoInicial === null || fondoInicial === undefined
        ? 0
        : Number(fondoInicial);
    if (!Number.isFinite(parsedFondo) || parsedFondo < 0) {
      const err = new Error('El fondo inicial de caja debe ser un monto válido mayor o igual a 0.');
      err.statusCode = 400;
      throw err;
    }

    const prodRes = await client.query(
      'SELECT * FROM products WHERE controlar_stock = TRUE ORDER BY creado_en ASC'
    );
    const trackedProducts = prodRes.rows.map(mapProductRow);
    const productsWithStock = trackedProducts.filter((p) => Number(p.stock) > 0);
    const now = new Date().toISOString();
    const adminName = `${adminUser.nombre} ${adminUser.apellido}`.trim() || adminUser.usuario;

    let assignedItems;
    if (inventarioItems !== undefined) {
      const providedMap = parseCountedMap(inventarioItems, 'cantidadAsignada');
      if (providedMap.size === 0 && Array.isArray(inventarioItems)) {
        for (const entry of inventarioItems) {
          if (!entry || !entry.id) continue;
          const rawVal =
            entry.cantidadAsignada !== undefined
              ? entry.cantidadAsignada
              : entry.cantidadContada !== undefined
                ? entry.cantidadContada
                : entry.cantidad;
          if (rawVal === '' || rawVal === null || rawVal === undefined) continue;
          const val = Number(rawVal);
          if (Number.isFinite(val) && val >= 0) {
            providedMap.set(String(entry.id), roundQty(val));
          }
        }
      }

      const missing = productsWithStock.filter((p) => !providedMap.has(p.id));
      if (missing.length > 0) {
        const err = new Error(
          `Debes ingresar la cantidad contada de todos los artículos con stock actual antes de asignar el inventario (faltan ${missing.length}).`
        );
        err.statusCode = 400;
        throw err;
      }

      const includedProducts = trackedProducts.filter(
        (p) => Number(p.stock) > 0 || providedMap.has(p.id)
      );
      assignedItems = includedProducts.map((p) => {
        const stockSistema = roundQty(p.stock);
        const cantidadAsignada = providedMap.has(p.id) ? providedMap.get(p.id) : stockSistema;
        const diferencia = roundQty(cantidadAsignada - stockSistema);
        return {
          id: p.id,
          producto: p.producto,
          categoria: p.categoria || '',
          imagen: p.imagen || '',
          precio: roundCurrency(p.precio),
          unidad: p.unidad || 'ud.',
          stockSistema,
          cantidadAsignada,
          diferencia
        };
      });
    } else {
      assignedItems = productsWithStock.map((p) => {
        const stockSistema = roundQty(p.stock);
        return {
          id: p.id,
          producto: p.producto,
          categoria: p.categoria || '',
          imagen: p.imagen || '',
          precio: roundCurrency(p.precio),
          unidad: p.unidad || 'ud.',
          stockSistema,
          cantidadAsignada: stockSistema,
          diferencia: 0
        };
      });
    }

    const totalUnidades = roundQty(
      assignedItems.reduce((sum, item) => sum + Number(item.cantidadAsignada || 0), 0)
    );
    const conDiferencias = assignedItems.filter((item) => item.diferencia !== 0).length;
    const valorTotal = roundCurrency(
      assignedItems.reduce(
        (sum, item) => sum + Number(item.cantidadAsignada || 0) * Number(item.precio || 0),
        0
      )
    );

    const inventarioAsignado = {
      fecha: now,
      asignadoPor: adminName,
      totalArticulos: assignedItems.length,
      totalUnidades,
      conDiferencias,
      valorTotal,
      items: assignedItems
    };

    const updRes = await client.query(
      `UPDATE shift_requests
       SET estado = 'approved',
           notas_admin = $1,
           revisado_por_id = $2,
           revisado_por = $3,
           revisado_en = $4,
           actualizado_en = $4,
           fondo_inicial = $5,
           inventario_asignado = $6::jsonb,
           rechazo_cajera = NULL
       WHERE id = $7
       RETURNING *`,
      [
        String(notas || '').trim().slice(0, 180),
        adminUser.id,
        adminName,
        now,
        roundCurrency(parsedFondo),
        JSON.stringify(inventarioAsignado),
        target.id
      ]
    );
    return mapShiftRequestRow(updRes.rows[0]);
  });
}

async function acceptShiftRequestInventory(requestId, user) {
  return db.withTransaction(async (client) => {
    const activeRes = await client.query(
      'SELECT * FROM shifts WHERE fecha_fin IS NULL FOR UPDATE'
    );
    const active = activeRes.rowCount > 0 ? mapShiftRow(activeRes.rows[0]) : null;
    if (active && active.userId !== user.id) {
      const err = new Error(
        `No puedes iniciar turno. ${active.nombreCompleto} está en turno y debe darle al botón Finalizar turno.`
      );
      err.statusCode = 409;
      throw err;
    }
    if (active && active.userId === user.id) {
      return { activeShift: active, request: null, stockAdjusted: false };
    }

    const reqRes = await client.query(
      'SELECT * FROM shift_requests WHERE id = $1 FOR UPDATE',
      [String(requestId || '').trim()]
    );
    if (reqRes.rowCount === 0) {
      const err = new Error('Solicitud de inicio de turno no encontrada.');
      err.statusCode = 404;
      throw err;
    }
    const target = mapShiftRequestRow(reqRes.rows[0]);
    if (user.rol !== 'Administrador' && target.userId !== user.id) {
      const err = new Error('No tienes permisos para aceptar esta solicitud.');
      err.statusCode = 403;
      throw err;
    }
    if (target.estado !== 'approved' || !target.inventarioAsignado) {
      const err = new Error('Esta solicitud aún no tiene inventario asignado por el Administrador.');
      err.statusCode = 409;
      throw err;
    }

    const now = new Date().toISOString();
    const nombreCompleto = `${user.nombre} ${user.apellido}`.trim() || user.usuario;
    const assignedItems = Array.isArray(target.inventarioAsignado.items)
      ? target.inventarioAsignado.items
      : [];

    let stockAdjusted = false;
    const productIds = assignedItems.map((i) => i.id).filter(Boolean);
    if (productIds.length > 0) {
      const prodRes = await client.query(
        'SELECT * FROM products WHERE id = ANY($1::text[]) FOR UPDATE',
        [productIds]
      );
      const prodById = new Map(prodRes.rows.map((r) => [r.id, mapProductRow(r)]));

      for (const item of assignedItems) {
        const product = prodById.get(item.id);
        if (!product || !product.controlarStock) continue;
        const stockAnterior = roundQty(product.stock);
        const stockNuevo = roundQty(item.cantidadAsignada);
        if (stockNuevo === stockAnterior) continue;

        stockAdjusted = true;
        await client.query(
          'UPDATE products SET stock = $1, version = version + 1, actualizado_en = $2 WHERE id = $3',
          [stockNuevo, now, product.id]
        );
        await insertMovement(client, {
          id: crypto.randomUUID(),
          fecha: now,
          productoId: product.id,
          producto: product.producto,
          tipo: 'ajuste',
          cantidad: roundQty(stockNuevo - stockAnterior),
          stockAnterior,
          stockNuevo,
          referencia: 'ASIGNACION-TURNO',
          motivo: `Reconteo de inventario asignado por ${target.revisadoPor || 'Administrador'} y aceptado por ${nombreCompleto}`
        });
      }
    }

    const checkItems = assignedItems.map((item) => ({
      id: item.id,
      producto: item.producto,
      stockSistema: roundQty(item.stockSistema),
      stockContado: roundQty(item.cantidadAsignada),
      diferencia: roundQty(item.diferencia),
      unidad: item.unidad || 'ud.'
    }));

    const chequeoInventario = {
      fecha: now,
      asignadoPor: target.revisadoPor || target.inventarioAsignado.asignadoPor || 'Administrador',
      aceptadoPor: nombreCompleto,
      totalArticulos: checkItems.length,
      conDiferencias: checkItems.filter((i) => i.diferencia !== 0).length,
      notas: target.notasAdmin || '',
      items: checkItems
    };

    const insRes = await client.query(
      `INSERT INTO shifts (
         id, user_id, usuario, nombre_completo, rol, fecha_inicio, fecha_fin,
         fondo_inicial, ventas_count, total_vendido, chequeo_inventario, reconteos
       ) VALUES ($1,$2,$3,$4,$5,$6,NULL,$7,0,0,$8::jsonb,'[]'::jsonb)
       RETURNING *`,
      [
        crypto.randomUUID(),
        user.id,
        user.usuario,
        nombreCompleto,
        user.rol,
        now,
        roundCurrency(target.fondoInicial || 0),
        JSON.stringify(chequeoInventario)
      ]
    );
    const shift = mapShiftRow(insRes.rows[0]);

    const updReqRes = await client.query(
      `UPDATE shift_requests
       SET estado = 'completed',
           turno_id = $1,
           actualizado_en = $2
       WHERE id = $3
       RETURNING *`,
      [shift.id, now, target.id]
    );

    return {
      activeShift: shift,
      request: mapShiftRequestRow(updReqRes.rows[0]),
      stockAdjusted
    };
  });
}

async function rejectShiftRequestInventory(requestId, user, { motivo = '' } = {}) {
  return db.withTransaction(async (client) => {
    const reqRes = await client.query(
      'SELECT * FROM shift_requests WHERE id = $1 FOR UPDATE',
      [String(requestId || '').trim()]
    );
    if (reqRes.rowCount === 0) {
      const err = new Error('Solicitud de inicio de turno no encontrada.');
      err.statusCode = 404;
      throw err;
    }
    const target = mapShiftRequestRow(reqRes.rows[0]);
    if (user.rol !== 'Administrador' && target.userId !== user.id) {
      const err = new Error('No tienes permisos para rechazar este inventario.');
      err.statusCode = 403;
      throw err;
    }
    if (target.estado !== 'approved') {
      const err = new Error('No hay un inventario asignado pendiente de confirmación.');
      err.statusCode = 409;
      throw err;
    }

    const now = new Date().toISOString();
    const nombreCompleto = `${user.nombre} ${user.apellido}`.trim() || user.usuario;
    const rechazo = {
      fecha: now,
      rechazadoPor: nombreCompleto,
      motivo: String(motivo || '').trim().slice(0, 180)
    };

    const updRes = await client.query(
      `UPDATE shift_requests
       SET estado = 'pending',
           rechazo_cajera = $1::jsonb,
           actualizado_en = $2
       WHERE id = $3
       RETURNING *`,
      [JSON.stringify(rechazo), now, target.id]
    );
    return mapShiftRequestRow(updRes.rows[0]);
  });
}

async function rejectShiftRequest(requestId, adminUser, { notas = '' } = {}) {
  if (!adminUser || adminUser.rol !== 'Administrador') {
    const err = new Error('Solo el Administrador puede rechazar solicitudes de inicio de turno.');
    err.statusCode = 403;
    throw err;
  }

  return db.withTransaction(async (client) => {
    const reqRes = await client.query(
      'SELECT * FROM shift_requests WHERE id = $1 FOR UPDATE',
      [String(requestId || '').trim()]
    );
    if (reqRes.rowCount === 0) {
      const err = new Error('Solicitud de inicio de turno no encontrada.');
      err.statusCode = 404;
      throw err;
    }
    const target = mapShiftRequestRow(reqRes.rows[0]);
    if (target.estado !== 'pending' && target.estado !== 'approved') {
      const err = new Error('Esta solicitud ya no se puede rechazar.');
      err.statusCode = 409;
      throw err;
    }

    const now = new Date().toISOString();
    const adminName = `${adminUser.nombre} ${adminUser.apellido}`.trim() || adminUser.usuario;
    const updRes = await client.query(
      `UPDATE shift_requests
       SET estado = 'rejected',
           notas_admin = $1,
           revisado_por_id = $2,
           revisado_por = $3,
           revisado_en = $4,
           actualizado_en = $4
       WHERE id = $5
       RETURNING *`,
      [String(notas || '').trim().slice(0, 180), adminUser.id, adminName, now, target.id]
    );
    return mapShiftRequestRow(updRes.rows[0]);
  });
}

async function cancelShiftRequest(requestId, user) {
  return db.withTransaction(async (client) => {
    const reqRes = await client.query(
      'SELECT * FROM shift_requests WHERE id = $1 FOR UPDATE',
      [String(requestId || '').trim()]
    );
    if (reqRes.rowCount === 0) {
      const err = new Error('Solicitud de inicio de turno no encontrada.');
      err.statusCode = 404;
      throw err;
    }
    const target = mapShiftRequestRow(reqRes.rows[0]);
    if (user.rol !== 'Administrador' && target.userId !== user.id) {
      const err = new Error('No tienes permisos para cancelar esta solicitud.');
      err.statusCode = 403;
      throw err;
    }
    if (target.estado !== 'pending' && target.estado !== 'approved') {
      const err = new Error('Esta solicitud ya no se puede cancelar.');
      err.statusCode = 409;
      throw err;
    }

    const now = new Date().toISOString();
    const updRes = await client.query(
      `UPDATE shift_requests
       SET estado = 'cancelled',
           actualizado_en = $1
       WHERE id = $2
       RETURNING *`,
      [now, target.id]
    );
    return mapShiftRequestRow(updRes.rows[0]);
  });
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

async function startShift(user, { countedItems = [], fondoInicial = 0, chequeoNotas = '' } = {}) {
  return db.withTransaction(async (client) => {
    const activeRes = await client.query(
      'SELECT * FROM shifts WHERE fecha_fin IS NULL FOR UPDATE'
    );
    const active = activeRes.rowCount > 0 ? mapShiftRow(activeRes.rows[0]) : null;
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

    let approvedRequestId = null;
    if (user.rol === 'Cajera') {
      const reqRes = await client.query(
        `SELECT * FROM shift_requests
         WHERE user_id = $1 AND estado IN ('approved', 'pending')
         ORDER BY CASE WHEN estado = 'approved' THEN 0 ELSE 1 END, creado_en DESC
         LIMIT 1
         FOR UPDATE`,
        [user.id]
      );
      const latestOpen = reqRes.rowCount > 0 ? mapShiftRequestRow(reqRes.rows[0]) : null;
      if (!latestOpen || latestOpen.estado !== 'approved') {
        const err = new Error(
          latestOpen?.estado === 'pending'
            ? 'Tu solicitud de inicio de turno aún está pendiente de aprobación por el Administrador.'
            : 'Debes solicitar el inicio de turno y esperar la aprobación del Administrador antes de comenzar.'
        );
        err.statusCode = 403;
        throw err;
      }
      approvedRequestId = latestOpen.id;
    }

    const cfg = await getConfig(client);
    const parsedFondo =
      fondoInicial === '' || fondoInicial === null || fondoInicial === undefined ? 0 : Number(fondoInicial);
    if (!Number.isFinite(parsedFondo) || parsedFondo < 0) {
      const err = new Error(
        `Para iniciar el turno debe haber al menos 0 ${cfg.currencySymbol || 'CUP'} en el inicio de caja.`
      );
      err.statusCode = 400;
      throw err;
    }

    const prodRes = await client.query(
      'SELECT * FROM products WHERE controlar_stock = TRUE AND stock > 0 ORDER BY creado_en ASC'
    );
    const itemsWithStock = prodRes.rows.map(mapProductRow);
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

    const now = new Date().toISOString();
    const nombreCompleto = `${user.nombre} ${user.apellido}`.trim() || user.usuario;
    const chequeoInventario = {
      fecha: now,
      totalArticulos: checkItems.length,
      conDiferencias: 0,
      notas: String(chequeoNotas || '').trim(),
      items: checkItems
    };

    const insRes = await client.query(
      `INSERT INTO shifts (
         id, user_id, usuario, nombre_completo, rol, fecha_inicio, fecha_fin,
         fondo_inicial, ventas_count, total_vendido, chequeo_inventario, reconteos
       ) VALUES ($1,$2,$3,$4,$5,$6,NULL,$7,0,0,$8::jsonb,'[]'::jsonb)
       RETURNING *`,
      [
        crypto.randomUUID(),
        user.id,
        user.usuario,
        nombreCompleto,
        user.rol,
        now,
        roundCurrency(parsedFondo),
        JSON.stringify(chequeoInventario)
      ]
    );
    const shift = mapShiftRow(insRes.rows[0]);
    if (approvedRequestId) {
      await client.query(
        `UPDATE shift_requests
         SET estado = 'completed',
             turno_id = $1,
             actualizado_en = $2
         WHERE id = $3`,
        [shift.id, now, approvedRequestId]
      );
    }
    return shift;
  });
}

async function lockActiveShiftForUser(client, user) {
  const res = await client.query('SELECT * FROM shifts WHERE fecha_fin IS NULL FOR UPDATE');
  const active = res.rowCount > 0 ? mapShiftRow(res.rows[0]) : null;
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

async function computeInventoryRecountFromDb(client, reconteoItems) {
  const prodRes = await client.query(
    'SELECT * FROM products WHERE controlar_stock = TRUE AND stock > 0 ORDER BY creado_en ASC FOR UPDATE'
  );
  const itemsWithStock = prodRes.rows.map(mapProductRow);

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

const CASH_DENOMINATIONS = Object.freeze([
  20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 3, 1
]);
const CASH_DENOMINATION_SET = new Set(CASH_DENOMINATIONS);

function parseCashCount(rawQty, denomination) {
  if (rawQty === undefined || rawQty === null) return 0;
  const trimmed = String(rawQty).trim();
  if (trimmed === '') return 0;
  if (!/^\d+$/.test(trimmed)) {
    const err = new Error(
      `La cantidad de billetes de ${denomination} debe ser un número entero mayor o igual a 0.`
    );
    err.statusCode = 400;
    throw err;
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    const err = new Error(
      `La cantidad de billetes de ${denomination} debe ser un número entero mayor o igual a 0.`
    );
    err.statusCode = 400;
    throw err;
  }
  return parsed;
}

function parseCashBreakdown(rawBreakdown) {
  if (rawBreakdown === undefined || rawBreakdown === null) {
    return null;
  }

  const counts = new Map(CASH_DENOMINATIONS.map((denom) => [denom, 0]));

  if (Array.isArray(rawBreakdown)) {
    const seen = new Set();
    for (const item of rawBreakdown) {
      if (!item || typeof item !== 'object') {
        const err = new Error('El desglose de billetes tiene un formato inválido.');
        err.statusCode = 400;
        throw err;
      }
      const denom = Number(item.denominacion);
      if (!CASH_DENOMINATION_SET.has(denom)) {
        const err = new Error(`Denominación de billete no permitida: ${item.denominacion}.`);
        err.statusCode = 400;
        throw err;
      }
      if (seen.has(denom)) {
        const err = new Error(`Denominación de billete duplicada: ${denom}.`);
        err.statusCode = 400;
        throw err;
      }
      seen.add(denom);
      counts.set(denom, parseCashCount(item.cantidad, denom));
    }
  } else if (typeof rawBreakdown === 'object') {
    for (const [key, rawQty] of Object.entries(rawBreakdown)) {
      const trimmedKey = String(key).trim();
      const denom = Number(trimmedKey);
      if (!/^\d+$/.test(trimmedKey) || !CASH_DENOMINATION_SET.has(denom)) {
        const err = new Error(`Denominación de billete no permitida: ${key}.`);
        err.statusCode = 400;
        throw err;
      }
      counts.set(denom, parseCashCount(rawQty, denom));
    }
  } else {
    const err = new Error('El desglose de billetes tiene un formato inválido.');
    err.statusCode = 400;
    throw err;
  }

  const cantidades = {};
  const billetes = [];
  let totalBilletes = 0;
  let total = 0;

  for (const denom of CASH_DENOMINATIONS) {
    const cantidad = counts.get(denom) || 0;
    cantidades[String(denom)] = cantidad;
    if (cantidad > 0) {
      const subtotal = roundCurrency(denom * cantidad);
      billetes.push({ denominacion: denom, cantidad, subtotal });
      totalBilletes += cantidad;
      total = roundCurrency(total + subtotal);
    }
  }

  return {
    total,
    totalBilletes,
    billetes,
    cantidades
  };
}

function validateShiftEndCash(
  active,
  user,
  config,
  { dineroActual, desgloseBilletes, extraTotal = 0 } = {}
) {
  const breakdown = parseCashBreakdown(desgloseBilletes);

  if (breakdown === null && dineroActual === undefined && user.rol === 'Administrador') {
    return { dineroCierre: null, desgloseBilletes: null };
  }

  let actualRounded;
  if (breakdown !== null) {
    if (dineroActual !== undefined && dineroActual !== null && String(dineroActual).trim() !== '') {
      const parsedCash = Number(String(dineroActual).trim());
      if (!Number.isFinite(parsedCash) || parsedCash < 0) {
        const err = new Error(
          'El dinero actual en caja debe ser un monto válido mayor o igual a 0.'
        );
        err.statusCode = 400;
        throw err;
      }
      if (roundCurrency(parsedCash) !== breakdown.total) {
        const err = new Error(
          'El dinero actual en caja no coincide con el total calculado del desglose de billetes.'
        );
        err.statusCode = 400;
        throw err;
      }
    }
    actualRounded = breakdown.total;
  } else {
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
    actualRounded = roundCurrency(parsedCash);
  }

  const expectedTotal = roundCurrency(Number(active.totalVendido || 0) + Number(extraTotal || 0));
  if (actualRounded !== expectedTotal) {
    const err = new Error(
      `No puedes finalizar el turno. El dinero actual en caja (${formatMoney(actualRounded, config)}) debe coincidir exactamente con el total de ventas en el sistema (${formatMoney(expectedTotal, config)}).`
    );
    err.statusCode = 400;
    throw err;
  }
  return { dineroCierre: actualRounded, desgloseBilletes: breakdown };
}

// ---------- Ventas e Inventario Transaccionales ----------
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

async function deductStockInTransaction(client, items, numeroTicket, config, currentUser = null) {
  const physicalItems = items.filter(
    (i) =>
      !i.stockAlreadyConsumed &&
      i.id &&
      i.itemType !== 'elaborated' &&
      i.itemType !== 'service'
  );
  const elaboratedItems = items.filter(
    (i) => !i.stockAlreadyConsumed && i.itemType === 'elaborated' && i.elaboratedProductId
  );

  const movements = [];
  const productIds = [...new Set(physicalItems.map((i) => String(i.id)))];

  if (productIds.length > 0) {
    const prodRes = await client.query(
      'SELECT * FROM products WHERE id = ANY($1::text[]) FOR UPDATE',
      [productIds]
    );
    const byId = new Map(prodRes.rows.map((r) => [r.id, mapProductRow(r)]));
    const requestedById = new Map();

    for (const item of physicalItems) {
      const prevReq = requestedById.get(item.id) || 0;
      requestedById.set(item.id, roundQty(prevReq + item.cantidad));
      const matched = byId.get(item.id);
      if (matched && (item.precioCosto === undefined || item.precioCosto === null)) {
        item.precioCosto = matched.precioCosto;
      }
    }

    if (!config?.allowNegativeStock) {
      for (const [prodId, reqQty] of requestedById.entries()) {
        const product = byId.get(prodId);
        if (!product || !product.controlarStock) continue;
        if (product.stock < reqQty) {
          const err = new Error(
            `Stock insuficiente de "${product.producto}". Disponible: ${product.stock} ${product.unidad}, solicitado: ${reqQty} ${product.unidad}.`
          );
          err.statusCode = 409;
          throw err;
        }
      }
    }

    const now = new Date().toISOString();
    for (const [prodId, reqQty] of requestedById.entries()) {
      const product = byId.get(prodId);
      if (!product || !product.controlarStock) continue;

      const stockAnterior = product.stock;
      const stockNuevo = config?.allowNegativeStock
        ? roundQty(stockAnterior - reqQty)
        : Math.max(0, roundQty(stockAnterior - reqQty));

      await client.query(
        'UPDATE products SET stock = $1, actualizado_en = $2 WHERE id = $3',
        [stockNuevo, now, product.id]
      );

      movements.push(
        await insertMovement(client, {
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
  }

  for (const item of elaboratedItems) {
    const consumed = await elaboration.consumeElaboratedItemInTx(client, {
      elaboratedProductId: item.elaboratedProductId,
      cantidad: item.cantidad,
      reference: numeroTicket,
      reason: `Venta ${numeroTicket}`,
      user: currentUser,
      config
    });
    if (consumed && consumed.costeUnitario !== undefined) {
      item.precioCosto = consumed.costeUnitario;
    }
  }

  return movements;
}

function safeUnlinkFile(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Ignorar errores al limpiar PDF huérfano
  }
}

async function ensureSalePdfExists(sale, runner, generateSalePdfFn) {
  if (!sale || typeof generateSalePdfFn !== 'function') return sale;
  const targetPath =
    sale.pdfPath || (sale.pdfArchivo ? path.join(TICKETS_DIR, sale.pdfArchivo) : '');
  if (!targetPath || fs.existsSync(targetPath)) return sale;

  ensureDirs();
  const config = await getConfig(runner);
  await generateSalePdfFn(sale, config, targetPath);
  return sale;
}

async function findKitchenOrdersBySaleId(runner, saleId) {
  if (!saleId) return [];
  const res = await runner.query(
    `SELECT id, numero_comanda, account_id, table_id, sale_id, origen,
            destino_kds, estado, mesa_nombre, area_nombre, enviado_en
     FROM kitchen_orders
     WHERE sale_id = $1
     ORDER BY enviado_en ASC`,
    [saleId]
  );
  if (!res || !Array.isArray(res.rows) || res.rows.length === 0) return [];
  return res.rows.map((r) => ({
    id: r.id,
    numeroComanda: r.numero_comanda,
    accountId: r.account_id || null,
    tableId: r.table_id || null,
    saleId: r.sale_id || saleId,
    origen: r.origen || 'tpv',
    destinoKds: r.destino_kds === 'bar' ? 'bar' : 'cocina',
    estado: r.estado || 'pendiente',
    mesaNombre: r.mesa_nombre || '',
    areaNombre: r.area_nombre || '',
    enviadoEn: r.enviado_en ? toIso(r.enviado_en) : null
  }));
}

async function verifyCommittedSaleAfterDisconnect(clientRequestId, generateSalePdfFn) {
  const existingSale = await findSaleByClientRequestId(db, clientRequestId);
  if (!existingSale) {
    return { confirmed: false, saleResult: null };
  }
  await ensureSalePdfExists(existingSale, db, generateSalePdfFn);
  const shiftRes = await db.query(
    'SELECT * FROM shifts WHERE fecha_fin IS NULL ORDER BY fecha_inicio DESC LIMIT 1'
  );
  const kitchenOrders = await findKitchenOrdersBySaleId(db, existingSale.id);
  return {
    confirmed: true,
    saleResult: {
      sale: existingSale,
      pdfUrl: existingSale.pdfUrl,
      pdfPath: existingSale.pdfPath,
      activeShift: shiftRes.rowCount > 0 ? mapShiftRow(shiftRes.rows[0]) : null,
      kitchenOrders,
      recoveredFromCommitError: true
    }
  };
}

async function createDirectKdsOrdersForSaleInTx(client, { sale, items, currentUser, cfgRow }) {
  const elaboratedItems = (Array.isArray(items) ? items : []).filter(
    (it) => it && it.itemType === 'elaborated' && it.elaboratedProductId
  );
  if (elaboratedItems.length === 0) return [];

  const elabIds = [...new Set(elaboratedItems.map((it) => String(it.elaboratedProductId)))];
  const elabRes = await client.query(
    'SELECT id, destino_kds FROM elaborated_products WHERE id = ANY($1::text[])',
    [elabIds]
  );
  const destinoMap = new Map();
  for (const row of elabRes?.rows || []) {
    destinoMap.set(row.id, row.destino_kds === 'bar' ? 'bar' : 'cocina');
  }

  const grouped = { cocina: [], bar: [] };
  for (const it of elaboratedItems) {
    const dest =
      destinoMap.get(it.elaboratedProductId) || (it.destinoKds === 'bar' ? 'bar' : 'cocina');
    grouped[dest].push(it);
  }

  let nextCmdSeq = Math.max(1, Number(cfgRow?.next_kitchen_order_number || 1));
  const createdOrders = [];
  const enviadoPor =
    `${currentUser?.nombre || ''} ${currentUser?.apellido || ''}`.trim() ||
    currentUser?.usuario ||
    '';

  for (const destino of ['cocina', 'bar']) {
    const destItems = grouped[destino];
    if (!destItems || destItems.length === 0) continue;

    const prefix = destino === 'bar' ? 'BAR' : 'CMD';
    const numeroComanda = `${prefix}-${String(nextCmdSeq).padStart(4, '0')}`;
    nextCmdSeq += 1;
    const orderId = crypto.randomUUID();
    const mesaNombre = destino === 'bar' ? 'Barra / Caja' : 'Caja / Para elaborar';
    const areaNombre = `Ticket ${sale.numeroTicket}`;

    await client.query(
      `INSERT INTO kitchen_orders (
         id, numero_comanda, account_id, table_id, sale_id, origen,
         mesa_nombre, area_nombre, destino_kds, estado,
         enviado_por_id, enviado_por, notas, enviado_en, actualizado_en
       ) VALUES ($1,$2,NULL,NULL,$3,'tpv',$4,$5,$6,'pendiente',$7,$8,$9,NOW(),NOW())`,
      [
        orderId,
        numeroComanda,
        sale.id,
        mesaNombre,
        areaNombre,
        destino,
        currentUser?.id || null,
        enviadoPor,
        String(sale.notas || '').trim()
      ]
    );

    const mappedItems = [];
    for (const item of destItems) {
      const kItemId = crypto.randomUUID();
      const qty = roundQty(item.cantidad);
      const obs = String(item.observaciones || '').trim();
      await client.query(
        `INSERT INTO kitchen_order_items (
           id, kitchen_order_id, account_item_id, producto_nombre, cantidad, observaciones, estado, actualizado_en
         ) VALUES ($1,$2,NULL,$3,$4,$5,'pendiente',NOW())`,
        [kItemId, orderId, item.producto, qty, obs]
      );
      mappedItems.push({
        id: kItemId,
        kitchenOrderId: orderId,
        accountItemId: null,
        productoNombre: item.producto,
        cantidad: qty,
        observaciones: obs,
        estado: 'pendiente'
      });
    }

    createdOrders.push({
      id: orderId,
      numeroComanda,
      accountId: null,
      tableId: null,
      saleId: sale.id,
      origen: 'tpv',
      mesaNombre,
      areaNombre,
      destinoKds: destino,
      estado: 'pendiente',
      enviadoPorId: currentUser?.id || '',
      enviadoPor,
      notas: String(sale.notas || '').trim(),
      enviadoEn: new Date().toISOString(),
      items: mappedItems
    });
  }

  if (createdOrders.length > 0) {
    await client.query(
      'UPDATE config SET next_kitchen_order_number = $1, updated_at = NOW() WHERE id = 1',
      [nextCmdSeq]
    );
  }
  return createdOrders;
}

function buildRecoverableDbSaleError(cause, commitUncertain = false) {
  const message = commitUncertain
    ? 'Se perdió la conexión con PostgreSQL durante la confirmación de la venta. Reintenta cuando vuelva la conexión.'
    : 'Se perdió la conexión con PostgreSQL y la venta no quedó confirmada. Puedes reintentar de forma segura.';
  const err = new Error(message);
  err.statusCode = 503;
  err.code = 'DB_UNAVAILABLE';
  err.retryable = true;
  err.commitUncertain = Boolean(commitUncertain);
  err.cause = cause;
  return err;
}

async function insertSaleAndTicketInTx(
  client,
  {
    items,
    metodoPago,
    efectivoRecibido,
    cambio,
    notas,
    currentUser,
    activeShift,
    clientRequestId = null,
    enviarAElaborar = false,
    extraFields = {},
    onPdfCreated = null
  },
  generateSalePdfFn
) {
  ensureDirs();
  await client.query('INSERT INTO config (id) VALUES (1) ON CONFLICT (id) DO NOTHING');
  const cfgRes = await client.query('SELECT * FROM config WHERE id = 1 FOR UPDATE');
  const config = mapConfigRow(cfgRes.rows[0]);

  const total = items.reduce(
    (sum, item) => roundCurrency(sum + Number(item.subtotal || 0)),
    0
  );
  const ticketSeq = config.nextTicketNumber || 1;
  const paddedSeq = String(ticketSeq).padStart(4, '0');
  const numeroTicket = `T-${paddedSeq}`;

  await deductStockInTransaction(client, items, numeroTicket, config, currentUser);

  const now = new Date();
  const pdfFilename = `ticket-${paddedSeq}-${formatTicketStamp(now)}.pdf`;
  const pdfPath = path.join(TICKETS_DIR, pdfFilename);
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
    clientRequestId: clientRequestId || null,
    pdfArchivo: pdfFilename,
    pdfUrl,
    pdfPath,
    ...extraFields
  };

  if (typeof onPdfCreated === 'function') {
    onPdfCreated(pdfPath);
  }
  await generateSalePdfFn(sale, config, pdfPath);

  try {
    await client.query(
      `INSERT INTO sales (
         id, numero_ticket, fecha, total, metodo_pago, efectivo_recibido, cambio,
         notas, vendedor, turno_id, client_request_id, pdf_archivo, pdf_url, pdf_path,
         es_cierre_reconteo, es_reconteo_inventario, origen, table_account_id, mesa_nombre, area_nombre
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
      [
        sale.id,
        sale.numeroTicket,
        sale.fecha,
        sale.total,
        sale.metodoPago,
        sale.efectivoRecibido,
        sale.cambio,
        sale.notas,
        sale.vendedor,
        sale.turnoId,
        sale.clientRequestId,
        sale.pdfArchivo,
        sale.pdfUrl,
        sale.pdfPath,
        Boolean(sale.esCierreReconteo),
        Boolean(sale.esReconteoInventario),
        sale.origen || 'tpv',
        sale.tableAccountId || null,
        sale.mesaNombre || '',
        sale.areaNombre || ''
      ]
    );

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const itemType =
        it.itemType === 'elaborated'
          ? 'elaborated'
          : it.itemType === 'service' || (!it.id && !it.elaboratedProductId)
            ? 'service'
            : 'physical';
      await client.query(
        `INSERT INTO sale_items (
           sale_id, item_order, product_id, producto, descripcion, precio, cantidad, subtotal,
           item_type, elaborated_product_id, precio_costo, observaciones
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          sale.id,
          i,
          itemType === 'physical' ? it.id || null : null,
          it.producto,
          it.descripcion || '',
          roundCurrency(it.precio),
          roundQty(it.cantidad),
          roundCurrency(it.subtotal),
          itemType,
          itemType === 'elaborated' ? it.elaboratedProductId || null : null,
          roundCurrency(it.precioCosto ?? 0),
          String(it.observaciones || '')
        ]
      );
    }

    await client.query(
      'UPDATE config SET next_ticket_number = $1, updated_at = NOW() WHERE id = 1',
      [ticketSeq + 1]
    );

    const kitchenOrders = enviarAElaborar
      ? await createDirectKdsOrdersForSaleInTx(client, {
          sale,
          items,
          currentUser,
          cfgRow: cfgRes.rows[0]
        })
      : [];

    return { sale, pdfUrl, pdfPath, kitchenOrders };
  } catch (err) {
    safeUnlinkFile(pdfPath);
    throw err;
  }
}

async function executeSaleTransaction(
  {
    items,
    metodoPago,
    efectivoRecibido,
    cambio,
    notas,
    currentUser,
    clientRequestId = null,
    enviarAElaborar = false
  },
  generateSalePdfFn
) {
  const normalizedReqId =
    clientRequestId !== undefined && clientRequestId !== null
      ? String(clientRequestId).trim().slice(0, 128) || null
      : null;

  let generatedPdfPath = null;

  try {
    return await db.withTransaction(async (client) => {
      generatedPdfPath = null;

      if (normalizedReqId) {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
          `sale_req:${normalizedReqId}`
        ]);
        const existingSale = await findSaleByClientRequestId(client, normalizedReqId);
        if (existingSale) {
          await ensureSalePdfExists(existingSale, client, generateSalePdfFn);
          const shiftRes = await client.query(
            'SELECT * FROM shifts WHERE fecha_fin IS NULL ORDER BY fecha_inicio DESC LIMIT 1'
          );
          const kitchenOrders = await findKitchenOrdersBySaleId(client, existingSale.id);
          return {
            sale: existingSale,
            pdfUrl: existingSale.pdfUrl,
            pdfPath: existingSale.pdfPath,
            activeShift: shiftRes.rowCount > 0 ? mapShiftRow(shiftRes.rows[0]) : null,
            kitchenOrders,
            idempotentReplay: true
          };
        }
      }

      const activeRes = await client.query(
        'SELECT * FROM shifts WHERE fecha_fin IS NULL FOR UPDATE'
      );
      const activeShift = activeRes.rowCount > 0 ? mapShiftRow(activeRes.rows[0]) : null;

      if (currentUser.rol === 'Cajera') {
        if (!activeShift) {
          const err = new Error('Debes aceptar el inicio de turno antes de registrar una venta.');
          err.statusCode = 409;
          throw err;
        }
        if (activeShift.userId !== currentUser.id) {
          const err = new Error(
            `No puedes vender. ${activeShift.nombreCompleto} está en turno y debe darle al botón Finalizar turno.`
          );
          err.statusCode = 409;
          throw err;
        }
      }

      const created = await insertSaleAndTicketInTx(
        client,
        {
          items,
          metodoPago,
          efectivoRecibido,
          cambio,
          notas,
          currentUser,
          activeShift,
          clientRequestId: normalizedReqId,
          enviarAElaborar: Boolean(enviarAElaborar),
          onPdfCreated: (pdfPath) => {
            generatedPdfPath = pdfPath;
          }
        },
        generateSalePdfFn
      );

      let updatedShift = null;
      if (activeShift) {
        const nextCount = Number(activeShift.ventasCount || 0) + 1;
        const nextTotal = roundCurrency(
          Number(activeShift.totalVendido || 0) + Number(created.sale.total || 0)
        );
        const upd = await client.query(
          'UPDATE shifts SET ventas_count = $1, total_vendido = $2 WHERE id = $3 RETURNING *',
          [nextCount, nextTotal, activeShift.id]
        );
        updatedShift = mapShiftRow(upd.rows[0]);
      }

      return {
        ...created,
        activeShift: updatedShift
      };
    });
  } catch (err) {
    // Error ambiguo durante COMMIT: verificar por clientRequestId si PostgreSQL alcanzó a confirmar
    if (err?.commitUncertain) {
      if (normalizedReqId) {
        try {
          const verification = await verifyCommittedSaleAfterDisconnect(
            normalizedReqId,
            generateSalePdfFn
          );
          if (verification.confirmed) {
            return verification.saleResult;
          }
          safeUnlinkFile(generatedPdfPath);
          throw buildRecoverableDbSaleError(err, false);
        } catch (verifyErr) {
          if (verifyErr?.code === 'DB_UNAVAILABLE') {
            throw verifyErr;
          }
          safeUnlinkFile(generatedPdfPath);
          throw buildRecoverableDbSaleError(verifyErr, true);
        }
      }
      safeUnlinkFile(generatedPdfPath);
      throw buildRecoverableDbSaleError(err, true);
    }

    // Cualquier otro fallo antes de confirmar limpiará cualquier PDF huérfano
    safeUnlinkFile(generatedPdfPath);

    const classified = db.classifyPgError(err);
    if (!classified.isBusinessError && (classified.isConnectionError || classified.isRetryableSafe)) {
      throw buildRecoverableDbSaleError(err, false);
    }
    throw err;
  }
}

async function editSaleTransaction(saleId, parsed, editorName, generateSalePdfFn) {
  return db.withTransaction(async (client) => {
    const saleRes = await client.query('SELECT * FROM sales WHERE id = $1 FOR UPDATE', [saleId]);
    if (saleRes.rowCount === 0) return null;

    const oldItemsRes = await client.query(
      'SELECT * FROM sale_items WHERE sale_id = $1 ORDER BY item_order ASC',
      [saleId]
    );
    const oldItems = oldItemsRes.rows.map((r) => ({
      id: r.product_id || null,
      producto: r.producto,
      descripcion: r.descripcion || '',
      precio: roundCurrency(r.precio),
      cantidad: roundQty(r.cantidad),
      subtotal: roundCurrency(r.subtotal)
    }));
    const existing = mapSaleRow(saleRes.rows[0], oldItems);
    const config = await getConfig(client);

    const sumById = (list) => {
      const map = new Map();
      for (const item of list) {
        if (!item?.id) continue;
        map.set(String(item.id), roundQty((map.get(String(item.id)) || 0) + Number(item.cantidad || 0)));
      }
      return map;
    };
    const oldMap = sumById(existing.items);
    const newMap = sumById(parsed.items);
    const allIds = [...new Set([...oldMap.keys(), ...newMap.keys()])];

    if (allIds.length > 0) {
      const prodRes = await client.query(
        'SELECT * FROM products WHERE id = ANY($1::text[]) FOR UPDATE',
        [allIds]
      );
      const byId = new Map(prodRes.rows.map((r) => [r.id, mapProductRow(r)]));

      if (!config.allowNegativeStock) {
        for (const prodId of allIds) {
          const product = byId.get(prodId);
          if (!product || !product.controlarStock) continue;
          const deltaReq = roundQty((newMap.get(prodId) || 0) - (oldMap.get(prodId) || 0));
          if (deltaReq > 0 && product.stock < deltaReq) {
            const err = new Error(
              `Stock insuficiente de "${product.producto}". Disponible adicional: ${product.stock} ${product.unidad}, necesario: ${deltaReq} ${product.unidad}.`
            );
            err.statusCode = 409;
            throw err;
          }
        }
      }

      const nowIso = new Date().toISOString();
      for (const prodId of allIds) {
        const product = byId.get(prodId);
        if (!product || !product.controlarStock) continue;
        const deltaReq = roundQty((newMap.get(prodId) || 0) - (oldMap.get(prodId) || 0));
        if (deltaReq === 0) continue;

        const stockAnterior = product.stock;
        const stockNuevo = config.allowNegativeStock
          ? roundQty(stockAnterior - deltaReq)
          : Math.max(0, roundQty(stockAnterior - deltaReq));

        await client.query(
          'UPDATE products SET stock = $1, actualizado_en = $2 WHERE id = $3',
          [stockNuevo, nowIso, product.id]
        );
        await insertMovement(client, {
          id: crypto.randomUUID(),
          fecha: nowIso,
          productoId: product.id,
          producto: product.producto,
          tipo: deltaReq > 0 ? 'venta' : 'ajuste',
          cantidad: roundQty(-deltaReq),
          stockAnterior,
          stockNuevo,
          referencia: existing.numeroTicket,
          motivo: `Edición de venta ${existing.numeroTicket}`
        });
      }
    }

    const editadoEn = new Date().toISOString();
    const pdfPath = existing.pdfArchivo
      ? path.join(TICKETS_DIR, path.basename(existing.pdfArchivo))
      : existing.pdfPath || null;

    const updatedSale = {
      ...existing,
      items: parsed.items,
      total: parsed.total,
      metodoPago: parsed.metodoPago,
      efectivoRecibido: parsed.efectivoRecibido,
      cambio: parsed.cambio,
      notas: parsed.notas,
      editadoEn,
      editadoPor: editorName
    };

    if (pdfPath) {
      ensureDirs();
      await generateSalePdfFn(updatedSale, config, pdfPath);
    }

    await client.query(
      `UPDATE sales SET
         total = $1,
         metodo_pago = $2,
         efectivo_recibido = $3,
         cambio = $4,
         notas = $5,
         editado_en = $6,
         editado_por = $7
       WHERE id = $8`,
      [
        updatedSale.total,
        updatedSale.metodoPago,
        updatedSale.efectivoRecibido,
        updatedSale.cambio,
        updatedSale.notas,
        updatedSale.editadoEn,
        updatedSale.editadoPor,
        saleId
      ]
    );

    await client.query('DELETE FROM sale_items WHERE sale_id = $1', [saleId]);
    for (let i = 0; i < parsed.items.length; i++) {
      const it = parsed.items[i];
      await client.query(
        `INSERT INTO sale_items (
           sale_id, item_order, product_id, producto, descripcion, precio, cantidad, subtotal
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          saleId,
          i,
          it.id || null,
          it.producto,
          it.descripcion || '',
          roundCurrency(it.precio),
          roundQty(it.cantidad),
          roundCurrency(it.subtotal)
        ]
      );
    }

    const deltaTotal = roundCurrency(updatedSale.total) - roundCurrency(existing.total);
    if (updatedSale.turnoId && deltaTotal !== 0) {
      await client.query(
        `UPDATE shifts
         SET total_vendido = GREATEST(0, ROUND((total_vendido + $1)::numeric, 2))
         WHERE id = $2`,
        [deltaTotal, updatedSale.turnoId]
      );
    }

    const shiftState = await getShiftState(client);
    return {
      sale: updatedSale,
      activeShift: shiftState.activeShift
    };
  });
}

async function recountShiftTransaction(
  user,
  { reconteoItems, metodoPago, notas },
  generateSalePdfFn
) {
  return db.withTransaction(async (client) => {
    const active = await lockActiveShiftForUser(client, user);
    const { saleItems, recountSummary } = await computeInventoryRecountFromDb(
      client,
      reconteoItems
    );

    let saleCreated = null;
    if (saleItems.length > 0) {
      const metodo = ['efectivo', 'tarjeta', 'transferencia', 'otro'].includes(metodoPago)
        ? metodoPago
        : 'efectivo';
      const totalRecount = saleItems.reduce(
        (sum, item) => roundCurrency(sum + item.subtotal),
        0
      );
      const notaExtra = String(notas || '').trim();
      const notaFinal = notaExtra
        ? `Venta generada por reconteo de inventario — ${notaExtra}`
        : 'Venta generada por reconteo de inventario';

      saleCreated = await insertSaleAndTicketInTx(
        client,
        {
          items: saleItems,
          metodoPago: metodo,
          efectivoRecibido: metodo === 'efectivo' ? totalRecount : null,
          cambio: metodo === 'efectivo' ? 0 : null,
          notas: notaFinal,
          currentUser: user,
          activeShift: active,
          extraFields: { esReconteoInventario: true }
        },
        generateSalePdfFn
      );
    }

    const nextCount = Number(active.ventasCount || 0) + (saleCreated ? 1 : 0);
    const nextTotal = roundCurrency(
      Number(active.totalVendido || 0) + (saleCreated ? Number(saleCreated.sale.total || 0) : 0)
    );
    const entry = {
      ...recountSummary,
      ticketGenerado: saleCreated ? saleCreated.sale.numeroTicket : null
    };
    const nextRecounts = [entry, ...(Array.isArray(active.reconteos) ? active.reconteos : [])].slice(0, 100);

    const updRes = await client.query(
      `UPDATE shifts
       SET ventas_count = $1, total_vendido = $2, reconteos = $3::jsonb
       WHERE id = $4
       RETURNING *`,
      [nextCount, nextTotal, JSON.stringify(nextRecounts), active.id]
    );

    return {
      activeShift: mapShiftRow(updRes.rows[0]),
      recountSummary,
      recountSale: saleCreated ? saleCreated.sale : null,
      pdfUrl: saleCreated ? saleCreated.pdfUrl : null
    };
  });
}

async function assertNoOccupiedRestaurantTablesInTx(client) {
  let res;
  try {
    res = await client.query(
      `SELECT acc.numero_cuenta, t.nombre AS mesa_nombre, a.nombre AS area_nombre
       FROM table_accounts acc
       JOIN restaurant_tables t ON t.id = acc.table_id
       LEFT JOIN restaurant_areas a ON a.id = t.area_id
       WHERE acc.estado IN ('abierta', 'pendiente_cobro')
       ORDER BY t.nombre ASC, acc.abierta_en ASC`
    );
  } catch (err) {
    if (err?.code === '42P01') return;
    throw err;
  }
  if (!res || res.rowCount === 0) return;

  const list = res.rows.map((r) =>
    r.mesa_nombre
      ? `${r.mesa_nombre}${r.numero_cuenta ? ` (${r.numero_cuenta})` : ''}`
      : r.numero_cuenta || 'Mesa ocupada'
  );
  const msg =
    list.length === 1
      ? `No se puede cerrar el turno porque la mesa ${list[0]} está ocupada. Primero debes cobrar el ticket de esa mesa.`
      : `No se puede cerrar el turno porque hay mesas ocupadas (${list.join(', ')}). Primero debes cobrar el ticket de esas mesas.`;
  const err = new Error(msg);
  err.statusCode = 409;
  err.code = 'OCCUPIED_TABLES_OPEN';
  throw err;
}

async function endShiftTransaction(
  user,
  { notas = '', reconteoItems, metodoPagoCierre, dineroActual, desgloseBilletes },
  generateSalePdfFn
) {
  return db.withTransaction(async (client) => {
    const active = await lockActiveShiftForUser(client, user);
    await assertNoOccupiedRestaurantTablesInTx(client);
    const config = await getConfig(client);

    let saleItems = [];
    let recountSummary = null;
    if (reconteoItems !== undefined) {
      const recountRes = await computeInventoryRecountFromDb(client, reconteoItems);
      saleItems = recountRes.saleItems;
      recountSummary = recountRes.recountSummary;
    }

    const extraTotal = recountSummary ? Number(recountSummary.totalVendidoReconteo || 0) : 0;
    const { dineroCierre, desgloseBilletes: parsedBreakdown } = validateShiftEndCash(
      active,
      user,
      config,
      {
        dineroActual,
        desgloseBilletes,
        extraTotal
      }
    );

    let saleCreated = null;
    if (saleItems.length > 0) {
      const metodo = ['efectivo', 'tarjeta', 'transferencia', 'otro'].includes(metodoPagoCierre)
        ? metodoPagoCierre
        : 'efectivo';
      const totalRecount = saleItems.reduce(
        (sum, item) => roundCurrency(sum + item.subtotal),
        0
      );
      const notaExtra = String(notas || '').trim();
      const notaFinal = notaExtra
        ? `Venta generada por reconteo al finalizar turno — ${notaExtra}`
        : 'Venta generada por reconteo al finalizar turno';

      saleCreated = await insertSaleAndTicketInTx(
        client,
        {
          items: saleItems,
          metodoPago: metodo,
          efectivoRecibido: metodo === 'efectivo' ? totalRecount : null,
          cambio: metodo === 'efectivo' ? 0 : null,
          notas: notaFinal,
          currentUser: user,
          activeShift: active,
          extraFields: { esCierreReconteo: true }
        },
        generateSalePdfFn
      );
    }

    const extraCount = saleCreated ? 1 : 0;
    const saleTotal = saleCreated ? Number(saleCreated.sale.total || 0) : 0;
    const finalCount = Number(active.ventasCount || 0) + extraCount;
    const finalTotal = roundCurrency(Number(active.totalVendido || 0) + saleTotal);
    const fechaFin = new Date().toISOString();
    const cerradoPor = `${user.nombre} ${user.apellido}`.trim() || user.usuario;
    const reconteoFinal = recountSummary
      ? {
          ...recountSummary,
          ticketGenerado: saleCreated ? saleCreated.sale.numeroTicket : null
        }
      : null;

    const updRes = await client.query(
      `UPDATE shifts SET
         ventas_count = $1,
         total_vendido = $2,
         dinero_cierre = $3,
         desglose_billetes = $4::jsonb,
         fecha_fin = $5,
         cerrado_por = $6,
         notas = $7,
         reconteo_final = $8::jsonb
       WHERE id = $9
       RETURNING *`,
      [
        finalCount,
        finalTotal,
        dineroCierre,
        parsedBreakdown ? JSON.stringify(parsedBreakdown) : null,
        fechaFin,
        cerradoPor,
        String(notas || '').trim(),
        reconteoFinal ? JSON.stringify(reconteoFinal) : null,
        active.id
      ]
    );

    const closedShift = mapShiftRow(updRes.rows[0]);
    const shiftState = await getShiftState(client);

    return {
      closedShift,
      activeShift: null,
      history: shiftState.history,
      requests: shiftState.requests,
      pendingRequests: shiftState.pendingRequests,
      closeRequests: shiftState.closeRequests,
      pendingCloseRequests: shiftState.pendingCloseRequests,
      recountSale: saleCreated ? saleCreated.sale : null,
      pdfUrl: saleCreated ? saleCreated.pdfUrl : null
    };
  });
}

async function createShiftCloseRequest(
  user,
  { dineroActual, desgloseBilletes, notas = '' } = {}
) {
  return db.withTransaction(async (client) => {
    const active = await lockActiveShiftForUser(client, user);
    await assertNoOccupiedRestaurantTablesInTx(client);
    const config = await getConfig(client);

    const existingRes = await client.query(
      `SELECT * FROM shift_close_requests
       WHERE turno_id = $1 AND estado = 'pending'
       LIMIT 1
       FOR UPDATE`,
      [active.id]
    );
    if (existingRes.rowCount > 0) {
      const err = new Error('Ya enviaste una solicitud de cierre pendiente de aprobación por el Administrador.');
      err.statusCode = 409;
      throw err;
    }

    const { dineroCierre, desgloseBilletes: parsedBreakdown } = validateShiftEndCash(
      active,
      user,
      config,
      {
        dineroActual,
        desgloseBilletes,
        extraTotal: 0
      }
    );

    const breakdownToStore = parsedBreakdown || {
      total: roundCurrency(dineroCierre || 0),
      totalBilletes: 0,
      billetes: [],
      cantidades: Object.fromEntries(CASH_DENOMINATIONS.map((d) => [String(d), 0]))
    };

    const salesRes = await client.query(
      'SELECT * FROM sales WHERE turno_id = $1 ORDER BY fecha ASC',
      [active.id]
    );
    const shiftSales = salesRes.rows;
    const saleIds = shiftSales.map((s) => s.id);
    const itemsBySale = new Map();
    if (saleIds.length > 0) {
      const itemsRes = await client.query(
        'SELECT * FROM sale_items WHERE sale_id = ANY($1::text[]) ORDER BY item_order ASC',
        [saleIds]
      );
      for (const row of itemsRes.rows) {
        const list = itemsBySale.get(row.sale_id) || [];
        list.push(row);
        itemsBySale.set(row.sale_id, list);
      }
    }

    const elabDestinoById = new Map();
    const elabIds = Array.from(
      new Set(
        Array.from(itemsBySale.values())
          .flat()
          .map((row) => row.elaborated_product_id)
          .filter(Boolean)
      )
    );
    if (elabIds.length > 0) {
      const elabRes = await client.query(
        'SELECT id, destino_kds FROM elaborated_products WHERE id = ANY($1::text[])',
        [elabIds]
      );
      for (const row of elabRes.rows) {
        elabDestinoById.set(String(row.id), row.destino_kds === 'bar' ? 'bar' : 'cocina');
      }
    }

    const porMetodoPago = {
      efectivo: { count: 0, total: 0 },
      tarjeta: { count: 0, total: 0 },
      transferencia: { count: 0, total: 0 },
      otro: { count: 0, total: 0 }
    };
    const ventasPorArea = {
      bar: { count: 0, unidades: 0, total: 0 },
      cocina: { count: 0, unidades: 0, total: 0 },
      productos: { count: 0, unidades: 0, total: 0 },
      billar: { count: 0, unidades: 0, total: 0 }
    };
    const productsMap = new Map();
    const soldByProductId = new Map();
    const soldByNameLower = new Map();
    let totalVentasReal = 0;
    let reconteosVentasCount = 0;
    let totalVentasReconteo = 0;

    for (const s of shiftSales) {
      const totalVenta = roundCurrency(s.total);
      totalVentasReal = roundCurrency(totalVentasReal + totalVenta);
      const methodKey = porMetodoPago[s.metodo_pago] ? s.metodo_pago : 'otro';
      porMetodoPago[methodKey].count += 1;
      porMetodoPago[methodKey].total = roundCurrency(porMetodoPago[methodKey].total + totalVenta);

      if (s.es_reconteo_inventario || s.es_cierre_reconteo) {
        reconteosVentasCount += 1;
        totalVentasReconteo = roundCurrency(totalVentasReconteo + totalVenta);
      }

      const saleAreasSeen = new Set();
      const saleItems = itemsBySale.get(s.id) || [];
      for (const it of saleItems) {
        const resolvedItemType =
          it.item_type ||
          (it.elaborated_product_id
            ? 'elaborated'
            : it.product_id
              ? 'physical'
              : 'service');
        let areaKey = 'productos';
        if (resolvedItemType === 'elaborated') {
          const destino =
            it.destino_kds === 'bar' ||
            (it.elaborated_product_id &&
              elabDestinoById.get(String(it.elaborated_product_id)) === 'bar')
              ? 'bar'
              : 'cocina';
          areaKey = destino;
        } else if (resolvedItemType === 'service') {
          areaKey = 'billar';
        } else {
          areaKey = 'productos';
        }
        ventasPorArea[areaKey].unidades = roundQty(
          ventasPorArea[areaKey].unidades + Number(it.cantidad || 0)
        );
        ventasPorArea[areaKey].total = roundCurrency(
          ventasPorArea[areaKey].total + Number(it.subtotal || 0)
        );
        saleAreasSeen.add(areaKey);

        const key = String(it.producto || 'Artículo');
        const prev = productsMap.get(key) || {
          id: it.product_id || null,
          producto: key,
          precio: roundCurrency(it.precio || 0),
          cantidad: 0,
          total: 0
        };
        prev.cantidad = roundQty(prev.cantidad + Number(it.cantidad || 0));
        prev.total = roundCurrency(prev.total + Number(it.subtotal || 0));
        if (!prev.id && it.product_id) prev.id = it.product_id;
        if (!prev.precio && it.precio) prev.precio = roundCurrency(it.precio);
        productsMap.set(key, prev);

        if (it.product_id) {
          const pid = String(it.product_id);
          const sPrev = soldByProductId.get(pid) || {
            id: pid,
            producto: key,
            precio: roundCurrency(it.precio || 0),
            cantidad: 0,
            total: 0
          };
          sPrev.cantidad = roundQty(sPrev.cantidad + Number(it.cantidad || 0));
          sPrev.total = roundCurrency(sPrev.total + Number(it.subtotal || 0));
          soldByProductId.set(pid, sPrev);
        } else {
          const lower = key.toLowerCase();
          const sPrev = soldByNameLower.get(lower) || {
            id: null,
            producto: key,
            precio: roundCurrency(it.precio || 0),
            cantidad: 0,
            total: 0,
            costeTotal: 0,
            itemType: it.item_type || 'service'
          };
          const qtyItem = Number(it.cantidad || 0);
          sPrev.cantidad = roundQty(sPrev.cantidad + qtyItem);
          sPrev.total = roundCurrency(sPrev.total + Number(it.subtotal || 0));
          sPrev.costeTotal = roundCurrency(
            sPrev.costeTotal + Number(it.precio_costo || 0) * qtyItem
          );
          if (it.item_type === 'elaborated') sPrev.itemType = 'elaborated';
          soldByNameLower.set(lower, sPrev);
        }
      }
      for (const areaKey of saleAreasSeen) {
        ventasPorArea[areaKey].count += 1;
      }
    }

    const productosVendidos = Array.from(productsMap.values()).sort(
      (a, b) => b.total - a.total || a.producto.localeCompare(b.producto, 'es')
    );

    const prodsRes = await client.query('SELECT * FROM products ORDER BY producto ASC');
    const allProducts = prodsRes.rows.map(mapProductRow);
    const initialById = new Map();
    const initialByNameLower = new Map();
    if (Array.isArray(active.chequeoInventario?.items)) {
      for (const it of active.chequeoInventario.items) {
        const qty = roundQty(
          it.stockContado !== undefined ? it.stockContado : it.cantidadAsignada
        );
        if (it?.id) {
          initialById.set(String(it.id), qty);
        }
        if (it?.producto) {
          initialByNameLower.set(String(it.producto).toLowerCase(), qty);
        }
      }
    }

    const latestRecount =
      Array.isArray(active.reconteos) && active.reconteos.length > 0
        ? active.reconteos[0]
        : null;

    const origenArticulosEntregados = 'restante';
    const articulosEntregados = allProducts
      .filter((p) => Number(p.stock) > 0)
      .map((p) => {
        const cantidadEntregada = roundQty(p.stock);
        const cantidadRecibida = initialById.has(p.id) ? initialById.get(p.id) : null;
        return {
          id: p.id,
          producto: p.producto,
          categoria: p.categoria || '',
          unidad: p.unidad || 'ud.',
          precio: roundCurrency(p.precio),
          precioCosto: roundCurrency(p.precioCosto),
          cantidadRecibida,
          cantidadEntregada,
          valorEntregado: roundCurrency(cantidadEntregada * Number(p.precio || 0))
        };
      })
      .sort((a, b) => a.producto.localeCompare(b.producto, 'es'));

    const totalUnidadesEntregadas = roundQty(
      articulosEntregados.reduce((sum, item) => sum + Number(item.cantidadEntregada || 0), 0)
    );

    const matchedSoldIds = new Set();
    const matchedSoldNames = new Set();
    const resumenArticulos = [];

    for (const p of allProducts) {
      const lower = String(p.producto || '').toLowerCase();
      const soldById = soldByProductId.get(p.id);
      const soldByName = soldByNameLower.get(lower);
      if (soldById) matchedSoldIds.add(p.id);
      if (soldByName) matchedSoldNames.add(lower);

      const ventasUnidades = roundQty(
        (soldById ? soldById.cantidad : 0) + (soldByName ? soldByName.cantidad : 0)
      );
      const total = roundCurrency(
        (soldById ? soldById.total : 0) + (soldByName ? soldByName.total : 0)
      );
      const quedan = roundQty(p.stock);
      const hasInitial = initialById.has(p.id) || initialByNameLower.has(lower);
      const inicioUnidades = initialById.has(p.id)
        ? initialById.get(p.id)
        : initialByNameLower.has(lower)
          ? initialByNameLower.get(lower)
          : roundQty(quedan + ventasUnidades);

      if (inicioUnidades <= 0 && ventasUnidades <= 0 && quedan <= 0 && !hasInitial) {
        continue;
      }

      const precio = roundCurrency(p.precio);
      const precioCosto = roundCurrency(p.precioCosto);
      const utilidad = roundCurrency((precio - precioCosto) * ventasUnidades);

      resumenArticulos.push({
        id: p.id,
        producto: p.producto,
        categoria: p.categoria || '',
        unidad: p.unidad || 'ud.',
        precio,
        precioCosto,
        inicioUnidades,
        ventasUnidades,
        quedan,
        utilidad,
        total
      });
    }

    for (const [pid, sold] of soldByProductId.entries()) {
      if (matchedSoldIds.has(pid)) continue;
      resumenArticulos.push({
        id: pid,
        producto: sold.producto,
        categoria: '',
        unidad: 'ud.',
        precio: roundCurrency(sold.precio),
        precioCosto: 0,
        inicioUnidades: roundQty(sold.cantidad),
        ventasUnidades: roundQty(sold.cantidad),
        quedan: 0,
        utilidad: roundCurrency(sold.total),
        total: roundCurrency(sold.total)
      });
    }

    for (const [lower, sold] of soldByNameLower.entries()) {
      if (matchedSoldNames.has(lower)) continue;
      const avgUnitPrice =
        sold.cantidad > 0 ? roundCurrency(sold.total / sold.cantidad) : roundCurrency(sold.precio);
      const avgUnitCost =
        sold.cantidad > 0 ? roundCurrency((sold.costeTotal || 0) / sold.cantidad) : 0;
      const isElab = sold.itemType === 'elaborated';
      resumenArticulos.push({
        id: null,
        producto: sold.producto,
        categoria: isElab ? 'Elaboración' : 'Servicio',
        unidad: isElab ? 'ud.' : 'serv.',
        precio: avgUnitPrice,
        precioCosto: avgUnitCost,
        inicioUnidades: 0,
        ventasUnidades: roundQty(sold.cantidad),
        quedan: 0,
        utilidad: roundCurrency(sold.total - (sold.costeTotal || 0)),
        total: roundCurrency(sold.total)
      });
    }

    resumenArticulos.sort(
      (a, b) =>
        b.total - a.total ||
        b.ventasUnidades - a.ventasUnidades ||
        a.producto.localeCompare(b.producto, 'es')
    );

    const totalUtilidad = roundCurrency(
      resumenArticulos.reduce((sum, item) => sum + Number(item.utilidad || 0), 0)
    );

    const now = new Date().toISOString();
    const startMs = new Date(active.fechaInicio).getTime();
    const duracionSegundos = Number.isFinite(startMs)
      ? Math.max(0, Math.floor((Date.now() - startMs) / 1000))
      : 0;

    const totalEsperado = roundCurrency(Number(active.totalVendido || 0));
    const dineroContado = roundCurrency(dineroCierre ?? breakdownToStore.total ?? 0);
    const diferencia = roundCurrency(dineroContado - totalEsperado);
    const nombreCompleto = `${user.nombre} ${user.apellido}`.trim() || user.usuario;
    const notasCajero = String(notas || '').trim().slice(0, 180);

    const cuadreCaja = {
      turnoId: active.id,
      cajera: active.nombreCompleto || nombreCompleto,
      usuario: active.usuario || user.usuario,
      fechaInicio: active.fechaInicio,
      fechaSolicitud: now,
      duracionSegundos,
      fondoInicial: roundCurrency(active.fondoInicial || 0),
      ventasCount: Number(active.ventasCount || shiftSales.length),
      totalVendido: totalEsperado,
      totalVentasCalculado: totalVentasReal,
      dineroContado,
      totalEsperado,
      diferencia,
      porMetodoPago,
      ventasPorArea,
      reconteosCount: Array.isArray(active.reconteos) ? active.reconteos.length : 0,
      reconteosVentasCount,
      totalVentasReconteo,
      ultimoReconteo: latestRecount
        ? {
            fecha: latestRecount.fecha,
            totalArticulos: latestRecount.totalArticulos,
            unidadesVendidas: latestRecount.unidadesVendidas,
            totalVendidoReconteo: latestRecount.totalVendidoReconteo,
            ticketGenerado: latestRecount.ticketGenerado || null
          }
        : null,
      desgloseBilletes: breakdownToStore,
      productosVendidos,
      resumenArticulos,
      totalUtilidad,
      origenArticulosEntregados,
      articulosEntregados,
      totalUnidadesEntregadas,
      notasCajero
    };

    const insRes = await client.query(
      `INSERT INTO shift_close_requests (
         id, turno_id, user_id, usuario, nombre_completo, rol, estado,
         dinero_contado, total_esperado, diferencia, desglose_billetes, cuadre_caja,
         notas_cajero, notas_admin, creado_en, actualizado_en
       ) VALUES ($1,$2,$3,$4,$5,$6,'pending',$7,$8,$9,$10::jsonb,$11::jsonb,$12,'',$13,$13)
       RETURNING *`,
      [
        crypto.randomUUID(),
        active.id,
        user.id,
        user.usuario,
        nombreCompleto,
        user.rol,
        dineroContado,
        totalEsperado,
        diferencia,
        JSON.stringify(breakdownToStore),
        JSON.stringify(cuadreCaja),
        notasCajero,
        now
      ]
    );
    return mapShiftCloseRequestRow(insRes.rows[0]);
  });
}

async function approveShiftCloseRequest(requestId, adminUser, { notas = '' } = {}) {
  if (!adminUser || adminUser.rol !== 'Administrador') {
    const err = new Error('Solo el Administrador puede aprobar el cierre de turno.');
    err.statusCode = 403;
    throw err;
  }

  return db.withTransaction(async (client) => {
    const reqRes = await client.query(
      'SELECT * FROM shift_close_requests WHERE id = $1 FOR UPDATE',
      [String(requestId || '').trim()]
    );
    if (reqRes.rowCount === 0) {
      const err = new Error('Solicitud de cierre de turno no encontrada.');
      err.statusCode = 404;
      throw err;
    }
    const target = mapShiftCloseRequestRow(reqRes.rows[0]);
    if (target.estado !== 'pending') {
      const err = new Error('Esta solicitud de cierre ya fue procesada.');
      err.statusCode = 409;
      throw err;
    }

    const shiftRes = await client.query(
      'SELECT * FROM shifts WHERE id = $1 AND fecha_fin IS NULL FOR UPDATE',
      [target.turnoId]
    );
    if (shiftRes.rowCount === 0) {
      const err = new Error('El turno asociado a esta solicitud ya fue cerrado.');
      err.statusCode = 409;
      throw err;
    }
    const active = mapShiftRow(shiftRes.rows[0]);
    await assertNoOccupiedRestaurantTablesInTx(client);

    const now = new Date().toISOString();
    const adminName = `${adminUser.nombre} ${adminUser.apellido}`.trim() || adminUser.usuario;
    const notasAdmin = String(notas || '').trim().slice(0, 180);
    const notaCombinada = [target.notasCajero, notasAdmin ? `Admin: ${notasAdmin}` : '']
      .filter(Boolean)
      .join(' · ');

    const updShiftRes = await client.query(
      `UPDATE shifts SET
         dinero_cierre = $1,
         desglose_billetes = $2::jsonb,
         fecha_fin = $3,
         cerrado_por = $4,
         notas = $5
       WHERE id = $6
       RETURNING *`,
      [
        target.dineroContado,
        target.desgloseBilletes ? JSON.stringify(target.desgloseBilletes) : null,
        now,
        `${target.nombreCompleto} (Aprobado por ${adminName})`,
        notaCombinada,
        active.id
      ]
    );

    let updatedCuadreCaja = target.cuadreCaja || {};
    if (
      !Array.isArray(updatedCuadreCaja.articulosEntregados) ||
      updatedCuadreCaja.articulosEntregados.length === 0
    ) {
      const prodsRes = await client.query(
        'SELECT * FROM products WHERE stock > 0 ORDER BY producto ASC'
      );
      const remaining = prodsRes.rows
        .map(mapProductRow)
        .filter((p) => Number(p.stock) > 0)
        .map((p) => {
          const cantidadEntregada = roundQty(p.stock);
          return {
            id: p.id,
            producto: p.producto,
            categoria: p.categoria || '',
            unidad: p.unidad || 'ud.',
            precio: roundCurrency(p.precio),
            cantidadRecibida: null,
            cantidadEntregada,
            valorEntregado: roundCurrency(cantidadEntregada * Number(p.precio || 0))
          };
        })
        .sort((a, b) => a.producto.localeCompare(b.producto, 'es'));

      updatedCuadreCaja = {
        ...updatedCuadreCaja,
        origenArticulosEntregados: 'restante',
        articulosEntregados: remaining,
        totalUnidadesEntregadas: roundQty(
          remaining.reduce((sum, item) => sum + Number(item.cantidadEntregada || 0), 0)
        )
      };
    }

    const updReqRes = await client.query(
      `UPDATE shift_close_requests
       SET estado = 'approved',
           notas_admin = $1,
           revisado_por_id = $2,
           revisado_por = $3,
           revisado_en = $4,
           actualizado_en = $4,
           cuadre_caja = $5::jsonb
       WHERE id = $6
       RETURNING *`,
      [notasAdmin, adminUser.id, adminName, now, JSON.stringify(updatedCuadreCaja), target.id]
    );

    const closedShift = mapShiftRow(updShiftRes.rows[0]);
    const closeRequest = mapShiftCloseRequestRow(updReqRes.rows[0]);
    const shiftState = await getShiftState(client);

    return {
      closedShift,
      closeRequest,
      ...shiftState
    };
  });
}

async function rejectShiftCloseRequest(requestId, adminUser, { notas = '' } = {}) {
  if (!adminUser || adminUser.rol !== 'Administrador') {
    const err = new Error('Solo el Administrador puede rechazar el cierre de turno.');
    err.statusCode = 403;
    throw err;
  }

  return db.withTransaction(async (client) => {
    const reqRes = await client.query(
      'SELECT * FROM shift_close_requests WHERE id = $1 FOR UPDATE',
      [String(requestId || '').trim()]
    );
    if (reqRes.rowCount === 0) {
      const err = new Error('Solicitud de cierre de turno no encontrada.');
      err.statusCode = 404;
      throw err;
    }
    const target = mapShiftCloseRequestRow(reqRes.rows[0]);
    if (target.estado !== 'pending') {
      const err = new Error('Esta solicitud de cierre ya fue procesada.');
      err.statusCode = 409;
      throw err;
    }

    const now = new Date().toISOString();
    const adminName = `${adminUser.nombre} ${adminUser.apellido}`.trim() || adminUser.usuario;
    const updRes = await client.query(
      `UPDATE shift_close_requests
       SET estado = 'rejected',
           notas_admin = $1,
           revisado_por_id = $2,
           revisado_por = $3,
           revisado_en = $4,
           actualizado_en = $4
       WHERE id = $5
       RETURNING *`,
      [String(notas || '').trim().slice(0, 180), adminUser.id, adminName, now, target.id]
    );
    return mapShiftCloseRequestRow(updRes.rows[0]);
  });
}

async function cancelShiftCloseRequest(requestId, user) {
  return db.withTransaction(async (client) => {
    const reqRes = await client.query(
      'SELECT * FROM shift_close_requests WHERE id = $1 FOR UPDATE',
      [String(requestId || '').trim()]
    );
    if (reqRes.rowCount === 0) {
      const err = new Error('Solicitud de cierre de turno no encontrada.');
      err.statusCode = 404;
      throw err;
    }
    const target = mapShiftCloseRequestRow(reqRes.rows[0]);
    if (user.rol !== 'Administrador' && target.userId !== user.id) {
      const err = new Error('No tienes permisos para cancelar esta solicitud de cierre.');
      err.statusCode = 403;
      throw err;
    }
    if (target.estado !== 'pending') {
      const err = new Error('Esta solicitud de cierre ya no se puede cancelar.');
      err.statusCode = 409;
      throw err;
    }

    const now = new Date().toISOString();
    const updRes = await client.query(
      `UPDATE shift_close_requests
       SET estado = 'cancelled',
           actualizado_en = $1
       WHERE id = $2
       RETURNING *`,
      [now, target.id]
    );
    return mapShiftCloseRequestRow(updRes.rows[0]);
  });
}

// ---------- Consultas de Ventas y Exportaciones CSV ----------
async function getSales(turnoId = null) {
  const salesRes = turnoId
    ? await db.query('SELECT * FROM sales WHERE turno_id = $1 ORDER BY fecha DESC', [turnoId])
    : await db.query('SELECT * FROM sales ORDER BY fecha DESC');

  if (salesRes.rowCount === 0) return [];

  const saleIds = salesRes.rows.map((r) => r.id);
  const itemsRes = await db.query(
    'SELECT * FROM sale_items WHERE sale_id = ANY($1::text[]) ORDER BY sale_id, item_order ASC',
    [saleIds]
  );

  const itemsBySale = new Map();
  for (const r of itemsRes.rows) {
    if (!itemsBySale.has(r.sale_id)) {
      itemsBySale.set(r.sale_id, []);
    }
    itemsBySale.get(r.sale_id).push({
      id: r.product_id || null,
      producto: r.producto,
      descripcion: r.descripcion || '',
      precio: roundCurrency(r.precio),
      cantidad: roundQty(r.cantidad),
      subtotal: roundCurrency(r.subtotal)
    });
  }

  return salesRes.rows.map((r) => mapSaleRow(r, itemsBySale.get(r.id) || []));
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
  return (
    [
      sale.numeroTicket,
      sale.fecha,
      sale.metodoPago,
      itemsText,
      Number(sale.total).toFixed(2),
      sale.efectivoRecibido !== null && sale.efectivoRecibido !== undefined
        ? Number(sale.efectivoRecibido).toFixed(2)
        : '',
      sale.cambio !== null && sale.cambio !== undefined ? Number(sale.cambio).toFixed(2) : '',
      sale.notas || '',
      sale.pdfArchivo || ''
    ]
      .map(csvEscape)
      .join(';') + '\r\n'
  );
}

async function buildSalesCsv() {
  const sales = await getSales();
  const header =
    '\uFEFFNumeroTicket;Fecha;MetodoPago;Articulos;Total;EfectivoRecibido;Cambio;Notas;FicheroPDF\r\n';
  const rows = [...sales].reverse().map(formatSaleCsvRow).join('');
  return header + rows;
}

async function buildInventoryMovementsCsv() {
  const movements = await getInventoryMovements();
  const header =
    '\uFEFFFecha;Producto;Tipo;Cantidad;StockAnterior;StockNuevo;Referencia;Motivo\r\n';
  const rows = [...movements]
    .reverse()
    .map(
      (mov) =>
        [
          mov.fecha,
          mov.producto,
          mov.tipo,
          mov.cantidad,
          mov.stockAnterior,
          mov.stockNuevo,
          mov.referencia || '',
          mov.motivo || ''
        ]
          .map(csvEscape)
          .join(';') + '\r\n'
    )
    .join('');
  return header + rows;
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
  initDatabase,
  getConfig,
  saveConfig,
  getProducts,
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
  getShiftRequests,
  getShiftCloseRequestById,
  createShiftRequest,
  approveShiftRequest,
  acceptShiftRequestInventory,
  rejectShiftRequestInventory,
  rejectShiftRequest,
  cancelShiftRequest,
  startShift,
  recountShiftTransaction,
  endShiftTransaction,
  createShiftCloseRequest,
  approveShiftCloseRequest,
  rejectShiftCloseRequest,
  cancelShiftCloseRequest,
  adjustProductStock,
  getInventoryMovements,
  getSales,
  insertSaleAndTicketInTx,
  deductStockInTransaction,
  executeSaleTransaction,
  editSaleTransaction,
  buildSalesCsv,
  buildInventoryMovementsCsv,
  CASH_DENOMINATIONS,
  parseCashBreakdown,
  validateShiftEndCash,
  roundQty,
  roundCurrency,
  formatMoney
};
