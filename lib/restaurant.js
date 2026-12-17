const crypto = require('node:crypto');
const db = require('./db');
const storage = require('./storage');
const elaboration = require('./elaboration');

const KDS_STATUSES = ['pendiente', 'en_preparacion', 'listo', 'entregado'];
const KDS_STATIONS = ['cocina', 'bar'];

function normalizeKdsStation(raw, fallback = 'cocina') {
  const s = String(raw || '').trim().toLowerCase();
  if (KDS_STATIONS.includes(s)) return s;
  return fallback;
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

function toIso(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? String(val) : d.toISOString();
}

function makeError(statusCode, message, code = null) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (code) err.code = code;
  return err;
}

function userDisplayName(user) {
  if (!user) return 'Sistema';
  return `${user.nombre || ''} ${user.apellido || ''}`.trim() || user.usuario || 'Sistema';
}

function mapAreaRow(row) {
  return {
    id: row.id,
    nombre: row.nombre,
    descripcion: row.descripcion || '',
    orden: Number(row.orden || 0),
    activo: Boolean(row.activo),
    creadoEn: toIso(row.creado_en),
    actualizadoEn: toIso(row.actualizado_en)
  };
}

function mapTableRow(row) {
  return {
    id: row.id,
    areaId: row.area_id,
    areaNombre: row.area_nombre || '',
    numero: row.numero,
    nombre: row.nombre,
    capacidad: Number(row.capacidad || 4),
    estado: row.estado || 'libre',
    orden: Number(row.orden || 0),
    activo: Boolean(row.activo),
    creadoEn: toIso(row.creado_en),
    actualizadoEn: toIso(row.actualizado_en)
  };
}

function mapAccountRow(row) {
  return {
    id: row.id,
    numeroCuenta: row.numero_cuenta,
    tableId: row.table_id,
    mesaNombre: row.mesa_nombre || '',
    areaNombre: row.area_nombre || '',
    parentAccountId: row.parent_account_id || null,
    etiqueta: row.etiqueta || 'Principal',
    estado: row.estado || 'abierta',
    camareroId: row.camarero_id || '',
    camareroNombre: row.camarero_nombre || '',
    comensales: Number(row.comensales || 1),
    notas: row.notas || '',
    total: roundCurrency(row.total),
    saleId: row.sale_id || null,
    turnoId: row.turno_id || null,
    version: Number(row.version ?? 1),
    abiertaEn: toIso(row.abierta_en),
    cerradaEn: toIso(row.cerrada_en),
    actualizadoEn: toIso(row.actualizado_en)
  };
}

function mapAccountItemRow(row) {
  return {
    id: row.id,
    accountId: row.account_id,
    itemType: row.item_type || 'physical',
    productId: row.product_id || null,
    elaboratedProductId: row.elaborated_product_id || null,
    productoNombre: row.producto_nombre,
    precioUnitario: roundCurrency(row.precio_unitario),
    precioCosto: roundCurrency(row.precio_costo),
    cantidad: roundQty(row.cantidad),
    subtotal: roundCurrency(row.subtotal),
    observaciones: row.observaciones || '',
    requiereCocina: Boolean(row.requiere_cocina),
    destinoKds: row.destino_kds === 'bar' ? 'bar' : 'cocina',
    estadoEnvio: row.estado_envio || 'borrador',
    stockConsumido: Boolean(row.stock_consumido),
    agregadoPorId: row.agregado_por_id || '',
    agregadoPor: row.agregado_por || '',
    creadoEn: toIso(row.creado_en),
    actualizadoEn: toIso(row.actualizado_en)
  };
}

function mapKitchenOrderRow(row, items = []) {
  return {
    id: row.id,
    numeroComanda: row.numero_comanda,
    accountId: row.account_id || null,
    tableId: row.table_id || null,
    saleId: row.sale_id || null,
    origen: row.origen || 'mesa',
    mesaNombre: row.mesa_nombre,
    areaNombre: row.area_nombre || '',
    destinoKds: row.destino_kds === 'bar' ? 'bar' : 'cocina',
    estado: row.estado || 'pendiente',
    enviadoPorId: row.enviado_por_id || '',
    enviadoPor: row.enviado_por || '',
    notas: row.notas || '',
    enviadoEn: toIso(row.enviado_en),
    iniciadoEn: toIso(row.iniciado_en),
    listoEn: toIso(row.listo_en),
    entregadoEn: toIso(row.entregado_en),
    entregadoMesera: Boolean(row.entregado_mesera),
    entregadoMeseraEn: row.entregado_mesera_en ? toIso(row.entregado_mesera_en) : null,
    entregadoMeseraPorId: row.entregado_mesera_por_id || '',
    entregadoMeseraPor: row.entregado_mesera_por || '',
    actualizadoEn: toIso(row.actualizado_en),
    items
  };
}

function mapKitchenOrderItemRow(row) {
  return {
    id: row.id,
    kitchenOrderId: row.kitchen_order_id,
    accountItemId: row.account_item_id,
    productoNombre: row.producto_nombre,
    cantidad: roundQty(row.cantidad),
    observaciones: row.observaciones || '',
    estado: row.estado || 'pendiente',
    actualizadoEn: toIso(row.actualizado_en)
  };
}

async function logAccountEventInTx(client, accountId, tipo, detalle, user) {
  await client.query(
    `INSERT INTO table_account_events (id, account_id, tipo, detalle, usuario_id, usuario_nombre, creado_en)
     VALUES ($1,$2,$3,$4::jsonb,$5,$6,NOW())`,
    [
      crypto.randomUUID(),
      accountId,
      tipo,
      JSON.stringify(detalle || {}),
      user?.id || '',
      userDisplayName(user)
    ]
  );
}

async function recalculateAccountTotalInTx(client, accountId) {
  const sumRes = await client.query(
    `SELECT COALESCE(SUM(subtotal), 0) AS total
     FROM table_account_items
     WHERE account_id = $1 AND estado_envio <> 'cancelado'`,
    [accountId]
  );
  const total = roundCurrency(sumRes.rows[0]?.total || 0);
  await client.query(
    'UPDATE table_accounts SET total = $1, version = version + 1, actualizado_en = NOW() WHERE id = $2',
    [total, accountId]
  );
  return total;
}

async function syncTableStatusInTx(client, tableId) {
  const res = await client.query(
    `SELECT estado FROM table_accounts
     WHERE table_id = $1 AND estado IN ('abierta', 'pendiente_cobro')`,
    [tableId]
  );
  let nextStatus = 'libre';
  if (res.rowCount > 0) {
    const anyPending = res.rows.some((r) => r.estado === 'pendiente_cobro');
    nextStatus = anyPending ? 'pendiente' : 'ocupada';
  }
  await client.query(
    'UPDATE restaurant_tables SET estado = $1, actualizado_en = NOW() WHERE id = $2',
    [nextStatus, tableId]
  );
  return nextStatus;
}

// --- Áreas y Mesas -----------------------------------------------------------

async function getRestaurantOverview(runner = db) {
  const [areasRes, tablesRes, openAccountsRes, kdsRes, shiftRes] = await Promise.all([
    runner.query('SELECT * FROM restaurant_areas ORDER BY orden ASC, nombre ASC'),
    runner.query(
      `SELECT t.*, a.nombre AS area_nombre
       FROM restaurant_tables t
       JOIN restaurant_areas a ON a.id = t.area_id
       ORDER BY a.orden ASC, t.orden ASC, t.numero ASC`
    ),
    runner.query(
      `SELECT acc.*, t.nombre AS mesa_nombre, a.nombre AS area_nombre,
              (SELECT COUNT(*)::int FROM table_account_items i
               WHERE i.account_id = acc.id AND i.estado_envio = 'borrador') AS draft_count,
              (SELECT COUNT(*)::int FROM table_account_items i
               WHERE i.account_id = acc.id AND i.estado_envio <> 'cancelado') AS active_items_count
       FROM table_accounts acc
       JOIN restaurant_tables t ON t.id = acc.table_id
       JOIN restaurant_areas a ON a.id = t.area_id
       WHERE acc.estado IN ('abierta', 'pendiente_cobro')
       ORDER BY acc.abierta_en ASC`
    ),
    runner.query(
      `SELECT account_id, estado, COUNT(*)::int AS cnt
       FROM kitchen_orders
       WHERE account_id IS NOT NULL
         AND estado IN ('pendiente', 'en_preparacion', 'listo')
       GROUP BY account_id, estado`
    ),
    runner.query(
      `SELECT id, nombre_completo, fecha_inicio
       FROM shifts
       WHERE fecha_fin IS NULL
       ORDER BY fecha_inicio DESC
       LIMIT 1`
    )
  ]);

  const kdsByAccount = new Map();
  for (const r of kdsRes.rows) {
    if (!r.account_id) continue;
    const cur = kdsByAccount.get(r.account_id) || {
      pendiente: 0,
      en_preparacion: 0,
      listo: 0
    };
    cur[r.estado] = Number(r.cnt || 0);
    kdsByAccount.set(r.account_id, cur);
  }

  const accountsByTable = new Map();
  for (const row of openAccountsRes.rows) {
    const mapped = {
      ...mapAccountRow(row),
      draftCount: Number(row.draft_count || 0),
      activeItemsCount: Number(row.active_items_count || 0),
      kitchenSummary: kdsByAccount.get(row.id) || { pendiente: 0, en_preparacion: 0, listo: 0 }
    };
    const list = accountsByTable.get(mapped.tableId) || [];
    list.push(mapped);
    accountsByTable.set(mapped.tableId, list);
  }

  const tables = tablesRes.rows.map((r) => {
    const mapped = mapTableRow(r);
    const openAccounts = accountsByTable.get(mapped.id) || [];
    const totalAcumulado = roundCurrency(
      openAccounts.reduce((sum, acc) => sum + Number(acc.total || 0), 0)
    );
    return {
      ...mapped,
      openAccounts,
      totalAcumulado
    };
  });

  const activeShiftRow = shiftRes.rows[0] || null;

  return {
    areas: areasRes.rows.map(mapAreaRow),
    tables,
    activeShift: activeShiftRow
      ? {
          id: activeShiftRow.id,
          nombreCompleto: activeShiftRow.nombre_completo || '',
          fechaInicio: toIso(activeShiftRow.fecha_inicio)
        }
      : null
  };
}

async function createArea(input) {
  const nombre = String(input?.nombre || '').trim();
  if (!nombre) throw makeError(400, 'El nombre del salón o área es obligatorio.');
  const descripcion = String(input?.descripcion || '').trim().slice(0, 180);
  const orden = Number.isFinite(Number(input?.orden)) ? Math.floor(Number(input.orden)) : 0;

  return db.withTransaction(async (client) => {
    const dup = await client.query(
      'SELECT id FROM restaurant_areas WHERE LOWER(nombre) = LOWER($1)',
      [nombre]
    );
    if (dup.rowCount > 0) {
      throw makeError(409, `Ya existe un área llamada "${nombre}".`);
    }
    const id = crypto.randomUUID();
    const res = await client.query(
      `INSERT INTO restaurant_areas (id, nombre, descripcion, orden, activo, creado_en, actualizado_en)
       VALUES ($1,$2,$3,$4,TRUE,NOW(),NOW())
       RETURNING *`,
      [id, nombre, descripcion, orden]
    );
    return mapAreaRow(res.rows[0]);
  });
}

async function updateArea(id, input) {
  return db.withTransaction(async (client) => {
    const curRes = await client.query('SELECT * FROM restaurant_areas WHERE id = $1 FOR UPDATE', [id]);
    if (curRes.rowCount === 0) return null;
    const prev = mapAreaRow(curRes.rows[0]);

    const nombre = input?.nombre !== undefined ? String(input.nombre).trim() : prev.nombre;
    if (!nombre) throw makeError(400, 'El nombre del área no puede quedar vacío.');
    if (nombre.toLowerCase() !== prev.nombre.toLowerCase()) {
      const dup = await client.query(
        'SELECT id FROM restaurant_areas WHERE LOWER(nombre) = LOWER($1) AND id <> $2',
        [nombre, id]
      );
      if (dup.rowCount > 0) throw makeError(409, `Ya existe un área llamada "${nombre}".`);
    }

    const res = await client.query(
      `UPDATE restaurant_areas
       SET nombre = $1, descripcion = $2, orden = $3, activo = $4, actualizado_en = NOW()
       WHERE id = $5
       RETURNING *`,
      [
        nombre,
        input?.descripcion !== undefined ? String(input.descripcion).trim().slice(0, 180) : prev.descripcion,
        input?.orden !== undefined && Number.isFinite(Number(input.orden))
          ? Math.floor(Number(input.orden))
          : prev.orden,
        input?.activo !== undefined ? Boolean(input.activo) : prev.activo,
        id
      ]
    );
    return mapAreaRow(res.rows[0]);
  });
}

async function deleteArea(id) {
  return db.withTransaction(async (client) => {
    const curRes = await client.query('SELECT * FROM restaurant_areas WHERE id = $1 FOR UPDATE', [id]);
    if (curRes.rowCount === 0) return null;
    const tablesCount = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM restaurant_tables WHERE area_id = $1',
      [id]
    );
    if (tablesCount.rows[0].cnt > 0) {
      throw makeError(409, 'No puedes eliminar un área que todavía tiene mesas asignadas.');
    }
    await client.query('DELETE FROM restaurant_areas WHERE id = $1', [id]);
    return mapAreaRow(curRes.rows[0]);
  });
}

async function createTable(input) {
  const areaId = String(input?.areaId || '').trim();
  const numero = String(input?.numero || '').trim();
  const nombre = String(input?.nombre || (numero ? `Mesa ${numero}` : '')).trim();
  const capacidad = Number(input?.capacidad ?? 4);
  const orden = Number.isFinite(Number(input?.orden)) ? Math.floor(Number(input.orden)) : 0;

  if (!areaId) throw makeError(400, 'Debes seleccionar el área o salón de la mesa.');
  if (!numero) throw makeError(400, 'El número o código de mesa es obligatorio.');
  if (!nombre) throw makeError(400, 'El nombre de la mesa es obligatorio.');
  if (!Number.isInteger(capacidad) || capacidad <= 0) {
    throw makeError(400, 'La capacidad de la mesa debe ser un número entero mayor que 0.');
  }

  return db.withTransaction(async (client) => {
    const areaRes = await client.query('SELECT id, nombre FROM restaurant_areas WHERE id = $1', [areaId]);
    if (areaRes.rowCount === 0) throw makeError(404, 'Área o salón no encontrado.');

    const dup = await client.query(
      'SELECT id FROM restaurant_tables WHERE area_id = $1 AND LOWER(numero) = LOWER($2)',
      [areaId, numero]
    );
    if (dup.rowCount > 0) {
      throw makeError(409, `Ya existe la mesa "${numero}" en ${areaRes.rows[0].nombre}.`);
    }

    const id = crypto.randomUUID();
    const res = await client.query(
      `INSERT INTO restaurant_tables (
         id, area_id, numero, nombre, capacidad, estado, orden, activo, creado_en, actualizado_en
       ) VALUES ($1,$2,$3,$4,$5,'libre',$6,TRUE,NOW(),NOW())
       RETURNING *`,
      [id, areaId, numero, nombre, capacidad, orden]
    );
    return mapTableRow({ ...res.rows[0], area_nombre: areaRes.rows[0].nombre });
  });
}

async function updateTable(id, input) {
  return db.withTransaction(async (client) => {
    const curRes = await client.query('SELECT * FROM restaurant_tables WHERE id = $1 FOR UPDATE', [id]);
    if (curRes.rowCount === 0) return null;
    const prev = mapTableRow(curRes.rows[0]);

    const areaId = input?.areaId !== undefined ? String(input.areaId).trim() : prev.areaId;
    const numero = input?.numero !== undefined ? String(input.numero).trim() : prev.numero;
    const nombre = input?.nombre !== undefined ? String(input.nombre).trim() : prev.nombre;
    const capacidad = input?.capacidad !== undefined ? Number(input.capacidad) : prev.capacidad;

    if (!areaId || !numero || !nombre) {
      throw makeError(400, 'Área, número y nombre de mesa son obligatorios.');
    }
    if (!Number.isInteger(capacidad) || capacidad <= 0) {
      throw makeError(400, 'La capacidad debe ser un entero mayor que 0.');
    }

    const areaRes = await client.query('SELECT id, nombre FROM restaurant_areas WHERE id = $1', [areaId]);
    if (areaRes.rowCount === 0) throw makeError(404, 'Área no encontrada.');

    const dup = await client.query(
      'SELECT id FROM restaurant_tables WHERE area_id = $1 AND LOWER(numero) = LOWER($2) AND id <> $3',
      [areaId, numero, id]
    );
    if (dup.rowCount > 0) {
      throw makeError(409, `Ya existe otra mesa "${numero}" en esa área.`);
    }

    const res = await client.query(
      `UPDATE restaurant_tables
       SET area_id = $1, numero = $2, nombre = $3, capacidad = $4, orden = $5, activo = $6, actualizado_en = NOW()
       WHERE id = $7
       RETURNING *`,
      [
        areaId,
        numero,
        nombre,
        capacidad,
        input?.orden !== undefined && Number.isFinite(Number(input.orden))
          ? Math.floor(Number(input.orden))
          : prev.orden,
        input?.activo !== undefined ? Boolean(input.activo) : prev.activo,
        id
      ]
    );
    return mapTableRow({ ...res.rows[0], area_nombre: areaRes.rows[0].nombre });
  });
}

async function deleteTable(id) {
  return db.withTransaction(async (client) => {
    const curRes = await client.query('SELECT * FROM restaurant_tables WHERE id = $1 FOR UPDATE', [id]);
    if (curRes.rowCount === 0) return null;

    const accRes = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM table_accounts WHERE table_id = $1',
      [id]
    );
    if (accRes.rows[0].cnt > 0) {
      throw makeError(
        409,
        'Esta mesa tiene historial de cuentas registradas. Desactívala en lugar de eliminarla.'
      );
    }

    await client.query('DELETE FROM restaurant_tables WHERE id = $1', [id]);
    return mapTableRow(curRes.rows[0]);
  });
}

// --- Cuentas de Mesa ---------------------------------------------------------

async function getAccountDetails(accountId, runner = db) {
  const accRes = await runner.query(
    `SELECT acc.*, t.nombre AS mesa_nombre, a.nombre AS area_nombre
     FROM table_accounts acc
     JOIN restaurant_tables t ON t.id = acc.table_id
     JOIN restaurant_areas a ON a.id = t.area_id
     WHERE acc.id = $1`,
    [accountId]
  );
  if (accRes.rowCount === 0) return null;

  const [itemsRes, kdsRes, eventsRes] = await Promise.all([
    runner.query(
      'SELECT * FROM table_account_items WHERE account_id = $1 ORDER BY creado_en ASC',
      [accountId]
    ),
    runner.query(
      'SELECT * FROM kitchen_orders WHERE account_id = $1 ORDER BY enviado_en DESC',
      [accountId]
    ),
    runner.query(
      'SELECT * FROM table_account_events WHERE account_id = $1 ORDER BY creado_en DESC LIMIT 50',
      [accountId]
    )
  ]);

  const kdsIds = kdsRes.rows.map((k) => k.id);
  const kdsItemsByOrder = new Map();
  if (kdsIds.length > 0) {
    const kiRes = await runner.query(
      'SELECT * FROM kitchen_order_items WHERE kitchen_order_id = ANY($1::text[]) ORDER BY id ASC',
      [kdsIds]
    );
    for (const r of kiRes.rows) {
      const list = kdsItemsByOrder.get(r.kitchen_order_id) || [];
      list.push(mapKitchenOrderItemRow(r));
      kdsItemsByOrder.set(r.kitchen_order_id, list);
    }
  }

  return {
    ...mapAccountRow(accRes.rows[0]),
    items: itemsRes.rows.map(mapAccountItemRow),
    kitchenOrders: kdsRes.rows.map((k) => mapKitchenOrderRow(k, kdsItemsByOrder.get(k.id) || [])),
    events: eventsRes.rows.map((e) => ({
      id: e.id,
      tipo: e.tipo,
      detalle: e.detalle || {},
      usuarioNombre: e.usuario_nombre || '',
      creadoEn: toIso(e.creado_en)
    }))
  };
}

async function openTableAccount(tableId, input = {}, user) {
  const comensales = Math.max(1, Math.floor(Number(input?.comensales || 1)));
  const etiqueta = String(input?.etiqueta || 'Principal').trim().slice(0, 60) || 'Principal';
  const notas = String(input?.notas || '').trim().slice(0, 240);

  return db.withTransaction(async (client) => {
    const activeShiftRes = await client.query(
      'SELECT id FROM shifts WHERE fecha_fin IS NULL LIMIT 1'
    );
    if (activeShiftRes.rowCount === 0) {
      throw makeError(
        409,
        'No puedes abrir una mesa porque no hay un turno abierto en caja. Espera a que la cajera abra el turno.',
        'SHIFT_REQUIRED'
      );
    }

    const tableRes = await client.query(
      `SELECT t.*, a.nombre AS area_nombre
       FROM restaurant_tables t
       JOIN restaurant_areas a ON a.id = t.area_id
       WHERE t.id = $1
       FOR UPDATE OF t`,
      [tableId]
    );
    if (tableRes.rowCount === 0) throw makeError(404, 'Mesa no encontrada.');
    const table = mapTableRow(tableRes.rows[0]);
    if (!table.activo) throw makeError(400, 'Esta mesa está desactivada.');

    await client.query('INSERT INTO config (id) VALUES (1) ON CONFLICT (id) DO NOTHING');
    const cfgRes = await client.query('SELECT next_account_number FROM config WHERE id = 1 FOR UPDATE');
    const nextNum = Math.max(1, Number(cfgRes.rows[0]?.next_account_number || 1));
    const numeroCuenta = `CTA-${String(nextNum).padStart(4, '0')}`;

    const accountId = crypto.randomUUID();
    await client.query(
      `INSERT INTO table_accounts (
         id, numero_cuenta, table_id, etiqueta, estado, camarero_id, camarero_nombre,
         comensales, notas, total, version, abierta_en, actualizado_en
       ) VALUES ($1,$2,$3,$4,'abierta',$5,$6,$7,$8,0,1,NOW(),NOW())`,
      [accountId, numeroCuenta, table.id, etiqueta, user?.id || '', userDisplayName(user), comensales, notas]
    );

    await client.query(
      'UPDATE config SET next_account_number = $1, updated_at = NOW() WHERE id = 1',
      [nextNum + 1]
    );
    await syncTableStatusInTx(client, table.id);
    await logAccountEventInTx(
      client,
      accountId,
      'apertura',
      { mesa: table.nombre, area: table.areaNombre, comensales, etiqueta },
      user
    );

    return getAccountDetails(accountId, client);
  });
}

async function addItemToAccount(accountId, input, user) {
  const itemType = input?.itemType === 'elaborated' ? 'elaborated' : 'physical';
  const cantidad = roundQty(Number(input?.cantidad ?? 1));
  const observaciones = String(input?.observaciones || '').trim().slice(0, 180);

  if (!Number.isFinite(cantidad) || cantidad <= 0) {
    throw makeError(400, 'La cantidad debe ser mayor que 0.');
  }

  return db.withTransaction(async (client) => {
    const accRes = await client.query(
      'SELECT * FROM table_accounts WHERE id = $1 FOR UPDATE',
      [accountId]
    );
    if (accRes.rowCount === 0) throw makeError(404, 'Cuenta de mesa no encontrada.');
    const acc = mapAccountRow(accRes.rows[0]);
    if (!['abierta', 'pendiente_cobro'].includes(acc.estado)) {
      throw makeError(409, 'Esta cuenta ya fue cerrada y no admite nuevos consumos.');
    }

    let productId = null;
    let elaboratedProductId = null;
    let productoNombre = '';
    let precioUnitario = 0;
    let precioCosto = 0;
    let requiereCocina = false;
    let destinoKds = 'cocina';

    if (itemType === 'elaborated') {
      const elabId = String(input?.elaboratedProductId || '').trim();
      if (!elabId) throw makeError(400, 'Debes indicar el producto elaborado.');
      const elab = await elaboration.getElaboratedProductById(elabId, client);
      if (!elab || !elab.activo) {
        throw makeError(404, 'Producto elaborado no encontrado o inactivo.');
      }
      elaboratedProductId = elab.id;
      productoNombre = elab.nombre;
      precioUnitario = elab.precioVenta;
      precioCosto = elab.costeProduccion;
      requiereCocina = Boolean(elab.requiereCocina);
      destinoKds = elab.destinoKds === 'bar' ? 'bar' : 'cocina';
    } else {
      const prodId = String(input?.productId || '').trim();
      if (!prodId) throw makeError(400, 'Debes indicar el producto físico.');
      const prodRes = await client.query('SELECT * FROM products WHERE id = $1', [prodId]);
      if (prodRes.rowCount === 0 || prodRes.rows[0].activo === false) {
        throw makeError(404, 'Artículo no encontrado o inactivo.');
      }
      const p = prodRes.rows[0];
      productId = p.id;
      productoNombre = p.producto;
      precioUnitario = roundCurrency(p.precio);
      precioCosto = roundCurrency(p.precio_costo ?? 0);
      requiereCocina = Boolean(input?.requiereCocina);
      destinoKds = normalizeKdsStation(input?.destinoKds, 'bar');
    }

    // Si el mismo producto aún está en borrador (sin entregar ni enviar a elaboración) con la misma observación,
    // sumamos la cantidad a esa línea en lugar de crear una fila duplicada abajo.
    const existingDraftRes = await client.query(
      `SELECT * FROM table_account_items
       WHERE account_id = $1
         AND estado_envio = 'borrador'
         AND item_type = $2
         AND (
           ($2 = 'elaborated' AND elaborated_product_id = $3)
           OR ($2 = 'physical' AND product_id = $4)
         )
         AND COALESCE(observaciones, '') = $5
       ORDER BY creado_en DESC
       LIMIT 1
       FOR UPDATE`,
      [accountId, itemType, elaboratedProductId, productId, observaciones]
    );

    if (existingDraftRes.rowCount > 0) {
      const existing = mapAccountItemRow(existingDraftRes.rows[0]);
      const nextQty = roundQty(existing.cantidad + cantidad);
      const nextSubtotal = roundCurrency(existing.precioUnitario * nextQty);
      await client.query(
        `UPDATE table_account_items
         SET cantidad = $1, subtotal = $2, actualizado_en = NOW()
         WHERE id = $3`,
        [nextQty, nextSubtotal, existing.id]
      );
    } else {
      const subtotal = roundCurrency(precioUnitario * cantidad);
      const itemId = crypto.randomUUID();
      await client.query(
        `INSERT INTO table_account_items (
           id, account_id, item_type, product_id, elaborated_product_id, producto_nombre,
           precio_unitario, precio_costo, cantidad, subtotal, observaciones, requiere_cocina,
           destino_kds, estado_envio, stock_consumido, agregado_por_id, agregado_por, creado_en, actualizado_en
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'borrador',FALSE,$14,$15,NOW(),NOW())`,
        [
          itemId,
          accountId,
          itemType,
          productId,
          elaboratedProductId,
          productoNombre,
          precioUnitario,
          precioCosto,
          cantidad,
          subtotal,
          observaciones,
          requiereCocina,
          destinoKds,
          user?.id || '',
          userDisplayName(user)
        ]
      );
    }

    if (acc.estado === 'pendiente_cobro') {
      await client.query(
        "UPDATE table_accounts SET estado = 'abierta', actualizado_en = NOW() WHERE id = $1",
        [accountId]
      );
      await syncTableStatusInTx(client, acc.tableId);
    }

    await recalculateAccountTotalInTx(client, accountId);
    return getAccountDetails(accountId, client);
  });
}

async function updateAccountItem(accountId, itemId, input, user) {
  return db.withTransaction(async (client) => {
    const accRes = await client.query(
      'SELECT * FROM table_accounts WHERE id = $1 FOR UPDATE',
      [accountId]
    );
    if (accRes.rowCount === 0) throw makeError(404, 'Cuenta de mesa no encontrada.');
    const acc = mapAccountRow(accRes.rows[0]);
    if (!['abierta', 'pendiente_cobro'].includes(acc.estado)) {
      throw makeError(409, 'La cuenta ya está cerrada.');
    }

    const itemRes = await client.query(
      'SELECT * FROM table_account_items WHERE id = $1 AND account_id = $2 FOR UPDATE',
      [itemId, accountId]
    );
    if (itemRes.rowCount === 0) throw makeError(404, 'Consumo no encontrado en esta cuenta.');
    const item = mapAccountItemRow(itemRes.rows[0]);

    if (item.estadoEnvio === 'cancelado') {
      throw makeError(400, 'Este consumo ya fue anulado.');
    }
    if (item.estadoEnvio === 'enviado') {
      throw makeError(
        409,
        'No se puede editar un producto ya enviado o entregado. Agrega nuevas unidades o solicita a un Administrador anular la línea.'
      );
    }

    const nextQty =
      input?.cantidad !== undefined ? roundQty(Number(input.cantidad)) : item.cantidad;
    if (!Number.isFinite(nextQty) || nextQty <= 0) {
      throw makeError(400, 'La cantidad debe ser mayor que 0.');
    }
    const nextObs =
      input?.observaciones !== undefined
        ? String(input.observaciones).trim().slice(0, 180)
        : item.observaciones;
    const nextSubtotal = roundCurrency(item.precioUnitario * nextQty);

    await client.query(
      `UPDATE table_account_items
       SET cantidad = $1, subtotal = $2, observaciones = $3, actualizado_en = NOW()
       WHERE id = $4`,
      [nextQty, nextSubtotal, nextObs, item.id]
    );

    await recalculateAccountTotalInTx(client, accountId);
    return getAccountDetails(accountId, client);
  });
}

async function removeAccountItem(accountId, itemId, { motivo = '' } = {}, user) {
  return db.withTransaction(async (client) => {
    const accRes = await client.query(
      'SELECT * FROM table_accounts WHERE id = $1 FOR UPDATE',
      [accountId]
    );
    if (accRes.rowCount === 0) throw makeError(404, 'Cuenta de mesa no encontrada.');
    const acc = mapAccountRow(accRes.rows[0]);
    if (!['abierta', 'pendiente_cobro'].includes(acc.estado)) {
      throw makeError(409, 'La cuenta ya está cerrada.');
    }

    const itemRes = await client.query(
      'SELECT * FROM table_account_items WHERE id = $1 AND account_id = $2 FOR UPDATE',
      [itemId, accountId]
    );
    if (itemRes.rowCount === 0) throw makeError(404, 'Consumo no encontrado.');
    const item = mapAccountItemRow(itemRes.rows[0]);

    if (item.estadoEnvio === 'borrador') {
      await client.query('DELETE FROM table_account_items WHERE id = $1', [item.id]);
      await recalculateAccountTotalInTx(client, accountId);
      return getAccountDetails(accountId, client);
    }

    if (item.estadoEnvio === 'cancelado') {
      return getAccountDetails(accountId, client);
    }

    // Ítem ya enviado o entregado -> protección: solo Administrador puede anular y revertir stock
    if (user?.rol !== 'Administrador') {
      throw makeError(
        403,
        'Solo un Administrador puede anular un ítem que ya fue enviado o entregado.'
      );
    }

    const cleanReason = String(motivo || '').trim() || `Anulación en ${acc.numeroCuenta}`;
    if (item.stockConsumido) {
      await elaboration.revertConsumedItemInTx(client, {
        itemType: item.itemType,
        productId: item.productId,
        elaboratedProductId: item.elaboratedProductId,
        cantidad: item.cantidad,
        reference: acc.numeroCuenta,
        reason: cleanReason,
        user
      });
    }

    await client.query(
      "UPDATE table_account_items SET estado_envio = 'cancelado', stock_consumido = FALSE, actualizado_en = NOW() WHERE id = $1",
      [item.id]
    );

    await logAccountEventInTx(
      client,
      accountId,
      'cancelacion_item',
      {
        itemId: item.id,
        producto: item.productoNombre,
        cantidad: item.cantidad,
        motivo: cleanReason,
        stockRevertido: item.stockConsumido
      },
      user
    );

    await recalculateAccountTotalInTx(client, accountId);
    return getAccountDetails(accountId, client);
  });
}

async function markAccountItemDelivered(accountId, itemId, user) {
  if (!user || !['Camarero', 'Administrador'].includes(user.rol)) {
    throw makeError(403, 'Tu rol no tiene permiso para marcar consumos como entregados.');
  }

  return db.withTransaction(async (client) => {
    const accRes = await client.query(
      `SELECT acc.*, t.nombre AS mesa_nombre, a.nombre AS area_nombre
       FROM table_accounts acc
       JOIN restaurant_tables t ON t.id = acc.table_id
       JOIN restaurant_areas a ON a.id = t.area_id
       WHERE acc.id = $1
       FOR UPDATE OF acc`,
      [accountId]
    );
    if (accRes.rowCount === 0) throw makeError(404, 'Cuenta de mesa no encontrada.');
    const acc = mapAccountRow(accRes.rows[0]);
    if (!['abierta', 'pendiente_cobro'].includes(acc.estado)) {
      throw makeError(409, 'La cuenta ya está cerrada.');
    }

    const itemRes = await client.query(
      'SELECT * FROM table_account_items WHERE id = $1 AND account_id = $2 FOR UPDATE',
      [itemId, accountId]
    );
    if (itemRes.rowCount === 0) throw makeError(404, 'Consumo no encontrado en esta cuenta.');
    const item = mapAccountItemRow(itemRes.rows[0]);

    if (item.estadoEnvio === 'cancelado') {
      throw makeError(400, 'Este consumo ya fue anulado.');
    }
    if (item.estadoEnvio === 'enviado') {
      return getAccountDetails(accountId, client);
    }
    if (item.itemType === 'elaborated' && item.requiereCocina) {
      throw makeError(
        409,
        'Este producto requiere elaboración. Usa "Enviar a Elaboración" para enviarlo a Cocina o Bar.'
      );
    }

    await client.query('INSERT INTO config (id) VALUES (1) ON CONFLICT (id) DO NOTHING');
    const cfgRes = await client.query('SELECT * FROM config WHERE id = 1');
    const configObj = { allowNegativeStock: Boolean(cfgRes.rows[0]?.allow_negative_stock) };

    let nextUnitCost = item.precioCosto;
    if (!item.stockConsumido) {
      if (item.itemType === 'physical' && item.productId) {
        await storage.deductStockInTransaction(
          client,
          [
            {
              id: item.productId,
              itemType: 'physical',
              producto: item.productoNombre,
              cantidad: item.cantidad
            }
          ],
          acc.numeroCuenta,
          configObj,
          user
        );
      } else if (item.itemType === 'elaborated' && item.elaboratedProductId) {
        const consumed = await elaboration.consumeElaboratedItemInTx(client, {
          elaboratedProductId: item.elaboratedProductId,
          cantidad: item.cantidad,
          reference: acc.numeroCuenta,
          reason: `Entrega directa ${acc.numeroCuenta} · ${acc.mesaNombre}`,
          user,
          config: configObj
        });
        nextUnitCost = roundCurrency(consumed.costeUnitario ?? item.precioCosto);
      }
    }

    await client.query(
      `UPDATE table_account_items
       SET estado_envio = 'enviado',
           stock_consumido = TRUE,
           precio_costo = $1,
           actualizado_en = NOW()
       WHERE id = $2`,
      [nextUnitCost, item.id]
    );

    await logAccountEventInTx(
      client,
      accountId,
      'entrega_item',
      {
        itemId: item.id,
        producto: item.productoNombre,
        cantidad: item.cantidad
      },
      user
    );

    return getAccountDetails(accountId, client);
  });
}

// --- Enviar Comanda a Cocina y/o Bar (Descuenta inventario de ítems enviados) -

async function sendAccountToKitchen(
  accountId,
  { notas = '', includeAllDrafts = false, station = 'auto' } = {},
  user
) {
  const cleanStation = String(station || 'auto').trim().toLowerCase();
  const isAuto = !KDS_STATIONS.includes(cleanStation);

  return db.withTransaction(async (client) => {
    const accRes = await client.query(
      `SELECT acc.*, t.nombre AS mesa_nombre, a.nombre AS area_nombre
       FROM table_accounts acc
       JOIN restaurant_tables t ON t.id = acc.table_id
       JOIN restaurant_areas a ON a.id = t.area_id
       WHERE acc.id = $1
       FOR UPDATE OF acc`,
      [accountId]
    );
    if (accRes.rowCount === 0) throw makeError(404, 'Cuenta de mesa no encontrada.');
    const acc = mapAccountRow(accRes.rows[0]);
    if (!['abierta', 'pendiente_cobro'].includes(acc.estado)) {
      throw makeError(409, 'La cuenta no está abierta.');
    }

    const draftRes = await client.query(
      `SELECT * FROM table_account_items
       WHERE account_id = $1 AND estado_envio = 'borrador'
       ORDER BY creado_en ASC
       FOR UPDATE`,
      [accountId]
    );
    const allDrafts = draftRes.rows.map(mapAccountItemRow);
    // Solo los productos elaborados que requieren KDS (Cocina o Bar) pueden enviarse a elaboración.
    // Los artículos físicos del inventario nunca se envían a Cocina/Bar KDS; se cobran directamente en la cuenta.
    const kdsEligibleDrafts = allDrafts.filter(
      (it) => it.itemType === 'elaborated' && Boolean(it.requiereCocina)
    );

    const groups = [];
    if (isAuto) {
      const cocinaItems = kdsEligibleDrafts.filter((it) => (it.destinoKds || 'cocina') !== 'bar');
      const barItems = kdsEligibleDrafts.filter((it) => it.destinoKds === 'bar');
      if (cocinaItems.length > 0) groups.push({ station: 'cocina', items: cocinaItems });
      if (barItems.length > 0) groups.push({ station: 'bar', items: barItems });
    } else {
      const toSend = kdsEligibleDrafts.filter(
        (it) => (it.destinoKds || 'cocina') === cleanStation
      );
      if (toSend.length > 0) groups.push({ station: cleanStation, items: toSend });
    }

    if (groups.length === 0) {
      const targetLabel = isAuto
        ? 'Cocina o Bar'
        : cleanStation === 'bar'
          ? 'Bar'
          : 'Cocina';
      throw makeError(
        400,
        allDrafts.length > 0
          ? `No hay productos elaborados pendientes de enviar a ${targetLabel}. Los artículos físicos del inventario no se envían a elaboración.`
          : `No hay productos pendientes de enviar a ${targetLabel}.`
      );
    }

    await client.query('INSERT INTO config (id) VALUES (1) ON CONFLICT (id) DO NOTHING');
    const cfgRes = await client.query('SELECT * FROM config WHERE id = 1 FOR UPDATE');
    const cfgRow = cfgRes.rows[0] || {};
    const configObj = { allowNegativeStock: Boolean(cfgRow.allow_negative_stock) };
    let nextKdsNum = Math.max(1, Number(cfgRow.next_kitchen_order_number || 1));
    const cleanNotes = String(notas || '').trim().slice(0, 240);
    const createdOrders = [];

    for (const group of groups) {
      const targetStation = group.station;
      const toSend = group.items;
      const prefix = targetStation === 'bar' ? 'BAR' : 'CMD';
      const numeroComanda = `${prefix}-${String(nextKdsNum).padStart(4, '0')}`;
      nextKdsNum += 1;

      // Descuento transaccional al enviar comanda (con protección stock_consumido anti-duplicado)
      for (const item of toSend) {
        if (item.stockConsumido) continue;
        if (item.itemType === 'elaborated' && item.elaboratedProductId) {
          const consumed = await elaboration.consumeElaboratedItemInTx(client, {
            elaboratedProductId: item.elaboratedProductId,
            cantidad: item.cantidad,
            reference: numeroComanda,
            reason: `Comanda ${numeroComanda} · ${acc.mesaNombre}`,
            user,
            config: configObj
          });
          await client.query(
            `UPDATE table_account_items
             SET estado_envio = 'enviado',
                 stock_consumido = TRUE,
                 precio_costo = $1,
                 actualizado_en = NOW()
             WHERE id = $2`,
            [roundCurrency(consumed.costeUnitario ?? item.precioCosto), item.id]
          );
        } else if (item.itemType === 'physical' && item.productId) {
          await storage.deductStockInTransaction(
            client,
            [
              {
                id: item.productId,
                itemType: 'physical',
                producto: item.productoNombre,
                cantidad: item.cantidad
              }
            ],
            numeroComanda,
            configObj,
            user
          );
          await client.query(
            `UPDATE table_account_items
             SET estado_envio = 'enviado', stock_consumido = TRUE, actualizado_en = NOW()
             WHERE id = $1`,
            [item.id]
          );
        } else {
          await client.query(
            `UPDATE table_account_items
             SET estado_envio = 'enviado', stock_consumido = TRUE, actualizado_en = NOW()
             WHERE id = $1`,
            [item.id]
          );
        }
      }

      const orderId = crypto.randomUUID();
      const kdsRes = await client.query(
        `INSERT INTO kitchen_orders (
           id, numero_comanda, account_id, table_id, mesa_nombre, area_nombre,
           destino_kds, estado, enviado_por_id, enviado_por, notas, enviado_en, actualizado_en
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,'pendiente',$8,$9,$10,NOW(),NOW())
         RETURNING *`,
        [
          orderId,
          numeroComanda,
          acc.id,
          acc.tableId,
          acc.mesaNombre,
          acc.areaNombre,
          targetStation,
          user?.id || '',
          userDisplayName(user),
          cleanNotes
        ]
      );

      const kdsItems = [];
      for (const item of toSend) {
        const kiRes = await client.query(
          `INSERT INTO kitchen_order_items (
             id, kitchen_order_id, account_item_id, producto_nombre, cantidad, observaciones, estado, actualizado_en
           ) VALUES ($1,$2,$3,$4,$5,$6,'pendiente',NOW())
           RETURNING *`,
          [
            crypto.randomUUID(),
            orderId,
            item.id,
            item.productoNombre,
            item.cantidad,
            item.observaciones
          ]
        );
        kdsItems.push(mapKitchenOrderItemRow(kiRes.rows[0]));
      }

      await logAccountEventInTx(
        client,
        acc.id,
        'comanda',
        { numeroComanda, destinoKds: targetStation, itemsCount: toSend.length },
        user
      );

      createdOrders.push(mapKitchenOrderRow(kdsRes.rows[0], kdsItems));
    }

    await client.query(
      'UPDATE config SET next_kitchen_order_number = $1, updated_at = NOW() WHERE id = 1',
      [nextKdsNum]
    );

    return {
      kitchenOrder: createdOrders[0],
      kitchenOrders: createdOrders,
      account: await getAccountDetails(acc.id, client)
    };
  });
}

// --- Marcar Pendiente de Cobro, Trasladar y Dividir Cuenta -------------------

async function requestAccountBill(accountId, user) {
  return db.withTransaction(async (client) => {
    const accRes = await client.query(
      'SELECT * FROM table_accounts WHERE id = $1 FOR UPDATE',
      [accountId]
    );
    if (accRes.rowCount === 0) throw makeError(404, 'Cuenta de mesa no encontrada.');
    const acc = mapAccountRow(accRes.rows[0]);
    if (!['abierta', 'pendiente_cobro'].includes(acc.estado)) {
      throw makeError(409, 'Esta cuenta ya está cerrada.');
    }

    await client.query(
      "UPDATE table_accounts SET estado = 'pendiente_cobro', version = version + 1, actualizado_en = NOW() WHERE id = $1",
      [accountId]
    );
    await syncTableStatusInTx(client, acc.tableId);
    await logAccountEventInTx(client, accountId, 'pendiente_cobro', {}, user);
    return getAccountDetails(accountId, client);
  });
}

async function reopenTableAccount(accountId, user) {
  if (!user || (user.rol !== 'Cajera' && user.rol !== 'Administrador')) {
    throw makeError(403, 'Tu rol no tiene permiso para reabrir cuentas de mesa.');
  }

  return db.withTransaction(async (client) => {
    const accRes = await client.query(
      'SELECT * FROM table_accounts WHERE id = $1 FOR UPDATE',
      [accountId]
    );
    if (accRes.rowCount === 0) throw makeError(404, 'Cuenta de mesa no encontrada.');
    const acc = mapAccountRow(accRes.rows[0]);
    if (acc.estado !== 'pendiente_cobro') {
      throw makeError(
        409,
        acc.estado === 'abierta'
          ? 'La mesa ya se encuentra abierta.'
          : 'Esta cuenta ya está cerrada y no puede reabrirse.'
      );
    }

    await client.query(
      "UPDATE table_accounts SET estado = 'abierta', version = version + 1, actualizado_en = NOW() WHERE id = $1",
      [accountId]
    );
    await syncTableStatusInTx(client, acc.tableId);
    await logAccountEventInTx(client, accountId, 'reabierta', { porRol: user.rol }, user);
    return getAccountDetails(accountId, client);
  });
}

async function transferAccount(accountId, { targetTableId }, user) {
  const destId = String(targetTableId || '').trim();
  if (!destId) throw makeError(400, 'Debes seleccionar la mesa de destino.');

  return db.withTransaction(async (client) => {
    const accRes = await client.query(
      'SELECT * FROM table_accounts WHERE id = $1 FOR UPDATE',
      [accountId]
    );
    if (accRes.rowCount === 0) throw makeError(404, 'Cuenta de mesa no encontrada.');
    const acc = mapAccountRow(accRes.rows[0]);
    if (!['abierta', 'pendiente_cobro'].includes(acc.estado)) {
      throw makeError(409, 'Solo se pueden trasladar cuentas abiertas.');
    }
    if (acc.tableId === destId) {
      throw makeError(400, 'La cuenta ya se encuentra en esa mesa.');
    }

    const tableIds = [acc.tableId, destId].sort();
    const tablesRes = await client.query(
      `SELECT t.*, a.nombre AS area_nombre
       FROM restaurant_tables t
       JOIN restaurant_areas a ON a.id = t.area_id
       WHERE t.id = ANY($1::text[])
       ORDER BY t.id ASC
       FOR UPDATE OF t`,
      [tableIds]
    );
    const byId = new Map(tablesRes.rows.map((r) => [r.id, mapTableRow(r)]));
    const srcTable = byId.get(acc.tableId);
    const dstTable = byId.get(destId);
    if (!dstTable || !dstTable.activo) {
      throw makeError(404, 'Mesa de destino no encontrada o inactiva.');
    }

    await client.query(
      'UPDATE table_accounts SET table_id = $1, version = version + 1, actualizado_en = NOW() WHERE id = $2',
      [dstTable.id, acc.id]
    );
    await client.query(
      `UPDATE kitchen_orders
       SET table_id = $1, mesa_nombre = $2, area_nombre = $3, actualizado_en = NOW()
       WHERE account_id = $4 AND estado IN ('pendiente', 'en_preparacion', 'listo')`,
      [dstTable.id, dstTable.nombre, dstTable.areaNombre, acc.id]
    );

    await syncTableStatusInTx(client, acc.tableId);
    await syncTableStatusInTx(client, dstTable.id);

    await logAccountEventInTx(
      client,
      acc.id,
      'traslado',
      {
        desdeMesa: srcTable?.nombre || acc.tableId,
        haciaMesa: dstTable.nombre,
        haciaArea: dstTable.areaNombre
      },
      user
    );

    return getAccountDetails(acc.id, client);
  });
}

async function splitAccount(accountId, { itemSplits = [], etiqueta = '' }, user) {
  if (!Array.isArray(itemSplits) || itemSplits.length === 0) {
    throw makeError(400, 'Selecciona al menos un producto para dividir la cuenta.');
  }

  return db.withTransaction(async (client) => {
    const accRes = await client.query(
      'SELECT * FROM table_accounts WHERE id = $1 FOR UPDATE',
      [accountId]
    );
    if (accRes.rowCount === 0) throw makeError(404, 'Cuenta de mesa no encontrada.');
    const acc = mapAccountRow(accRes.rows[0]);
    if (!['abierta', 'pendiente_cobro'].includes(acc.estado)) {
      throw makeError(409, 'Solo se pueden dividir cuentas abiertas.');
    }

    const itemsRes = await client.query(
      `SELECT * FROM table_account_items
       WHERE account_id = $1 AND estado_envio <> 'cancelado'
       FOR UPDATE`,
      [accountId]
    );
    const currentItems = itemsRes.rows.map(mapAccountItemRow);
    const byId = new Map(currentItems.map((i) => [i.id, i]));

    const validatedSplits = [];
    for (const sp of itemSplits) {
      const target = byId.get(String(sp?.itemId || ''));
      if (!target) {
        throw makeError(400, 'Uno de los productos seleccionados no pertenece a esta cuenta.');
      }
      const splitQty = roundQty(Number(sp?.cantidad ?? target.cantidad));
      if (!Number.isFinite(splitQty) || splitQty <= 0 || splitQty > target.cantidad) {
        throw makeError(400, `Cantidad inválida al dividir "${target.productoNombre}".`);
      }
      validatedSplits.push({ target, splitQty });
    }

    // Verificar que quede al menos algo en la cuenta original
    const remainingCount = currentItems.reduce((cnt, it) => {
      const matched = validatedSplits.find((s) => s.target.id === it.id);
      if (!matched) return cnt + 1;
      return matched.splitQty < it.cantidad ? cnt + 1 : cnt;
    }, 0);
    if (remainingCount === 0) {
      throw makeError(
        400,
        'No puedes mover todos los productos a la nueva subcuenta; deja al menos un producto en la cuenta original.'
      );
    }

    await client.query('INSERT INTO config (id) VALUES (1) ON CONFLICT (id) DO NOTHING');
    const cfgRes = await client.query('SELECT next_account_number FROM config WHERE id = 1 FOR UPDATE');
    const nextNum = Math.max(1, Number(cfgRes.rows[0]?.next_account_number || 1));
    const numeroCuenta = `CTA-${String(nextNum).padStart(4, '0')}`;
    const newAccountId = crypto.randomUUID();
    const cleanLabel = String(etiqueta || '').trim().slice(0, 60) || `Subcuenta ${numeroCuenta}`;

    await client.query(
      `INSERT INTO table_accounts (
         id, numero_cuenta, table_id, parent_account_id, etiqueta, estado,
         camarero_id, camarero_nombre, comensales, notas, total, version, abierta_en, actualizado_en
       ) VALUES ($1,$2,$3,$4,$5,'abierta',$6,$7,1,$8,0,1,NOW(),NOW())`,
      [
        newAccountId,
        numeroCuenta,
        acc.tableId,
        acc.id,
        cleanLabel,
        user?.id || acc.camareroId,
        userDisplayName(user),
        `Dividida desde ${acc.numeroCuenta}`
      ]
    );

    for (const { target, splitQty } of validatedSplits) {
      if (splitQty === target.cantidad) {
        await client.query(
          'UPDATE table_account_items SET account_id = $1, actualizado_en = NOW() WHERE id = $2',
          [newAccountId, target.id]
        );
      } else {
        const remainQty = roundQty(target.cantidad - splitQty);
        await client.query(
          'UPDATE table_account_items SET cantidad = $1, subtotal = $2, actualizado_en = NOW() WHERE id = $3',
          [remainQty, roundCurrency(target.precioUnitario * remainQty), target.id]
        );
        // Se conserva exactamente estado_envio y stock_consumido para evitar doble descuento
        await client.query(
          `INSERT INTO table_account_items (
             id, account_id, item_type, product_id, elaborated_product_id, producto_nombre,
             precio_unitario, precio_costo, cantidad, subtotal, observaciones, requiere_cocina,
             estado_envio, stock_consumido, agregado_por_id, agregado_por, creado_en, actualizado_en
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW(),NOW())`,
          [
            crypto.randomUUID(),
            newAccountId,
            target.itemType,
            target.productId,
            target.elaboratedProductId,
            target.productoNombre,
            target.precioUnitario,
            target.precioCosto,
            splitQty,
            roundCurrency(target.precioUnitario * splitQty),
            target.observaciones,
            target.requiereCocina,
            target.estadoEnvio,
            target.stockConsumido,
            target.agregadoPorId,
            target.agregadoPor
          ]
        );
      }
    }

    await client.query(
      'UPDATE config SET next_account_number = $1, updated_at = NOW() WHERE id = 1',
      [nextNum + 1]
    );

    await recalculateAccountTotalInTx(client, acc.id);
    await recalculateAccountTotalInTx(client, newAccountId);
    await syncTableStatusInTx(client, acc.tableId);

    await logAccountEventInTx(
      client,
      acc.id,
      'division',
      { nuevaCuenta: numeroCuenta, nuevaCuentaId: newAccountId, itemsMovidos: validatedSplits.length },
      user
    );
    await logAccountEventInTx(
      client,
      newAccountId,
      'division',
      { desdeCuenta: acc.numeroCuenta, desdeCuentaId: acc.id, itemsMovidos: validatedSplits.length },
      user
    );

    return {
      originalAccount: await getAccountDetails(acc.id, client),
      newAccount: await getAccountDetails(newAccountId, client)
    };
  });
}

// --- Cobro y Cierre de Cuenta (Integrado con Caja / Sales / Shifts) ----------

async function checkoutTableAccount(accountId, input, user, generateSalePdfFn) {
  if (!user || user.rol !== 'Cajera') {
    throw makeError(
      403,
      'Solo la Cajera en turno activo puede cobrar y cerrar una cuenta de mesa.'
    );
  }

  const metodoPago = ['efectivo', 'tarjeta', 'transferencia', 'bizum', 'otro'].includes(
    input?.metodoPago
  )
    ? input.metodoPago
    : 'efectivo';
  const notas = String(input?.notas || '').trim();
  const clientRequestId = input?.clientRequestId
    ? String(input.clientRequestId).trim().slice(0, 128)
    : `table-acc:${accountId}`;

  return db.withTransaction(async (client) => {
    const accRes = await client.query(
      `SELECT acc.*, t.nombre AS mesa_nombre, a.nombre AS area_nombre
       FROM table_accounts acc
       JOIN restaurant_tables t ON t.id = acc.table_id
       JOIN restaurant_areas a ON a.id = t.area_id
       WHERE acc.id = $1
       FOR UPDATE OF acc`,
      [accountId]
    );
    if (accRes.rowCount === 0) throw makeError(404, 'Cuenta de mesa no encontrada.');
    const acc = mapAccountRow(accRes.rows[0]);

    if (acc.estado === 'cobrada' || acc.saleId) {
      throw makeError(409, 'Esta cuenta ya fue cobrada anteriormente.');
    }
    if (acc.estado === 'cancelada') {
      throw makeError(409, 'No se puede cobrar una cuenta cancelada.');
    }

    const activeShiftRes = await client.query(
      'SELECT * FROM shifts WHERE fecha_fin IS NULL FOR UPDATE'
    );
    const activeShiftRow = activeShiftRes.rows[0] || null;
    if (user.rol === 'Cajera') {
      if (acc.estado !== 'pendiente_cobro') {
        throw makeError(
          409,
          'Solo puedes cobrar esta mesa cuando el camarero haya enviado la solicitud de cobro ("Pedir cuenta").',
          'BILL_REQUEST_REQUIRED'
        );
      }
      if (!activeShiftRow) {
        throw makeError(
          409,
          'Debes iniciar tu turno en caja antes de cobrar una cuenta de mesa.',
          'SHIFT_REQUIRED'
        );
      }
      if (activeShiftRow.user_id !== user.id) {
        throw makeError(
          403,
          `El turno activo pertenece a ${activeShiftRow.nombre_completo}. No puedes cobrar en caja sin tu turno activo.`
        );
      }
    }

    const itemsRes = await client.query(
      `SELECT * FROM table_account_items
       WHERE account_id = $1 AND estado_envio <> 'cancelado'
       ORDER BY creado_en ASC
       FOR UPDATE`,
      [accountId]
    );
    const accountItems = itemsRes.rows.map(mapAccountItemRow);
    if (accountItems.length === 0) {
      throw makeError(400, 'La cuenta no tiene productos para cobrar.');
    }

    const total = accountItems.reduce((sum, it) => roundCurrency(sum + it.subtotal), 0);

    let efectivoRecibido = null;
    let cambio = null;
    if (metodoPago === 'efectivo') {
      if (
        input?.efectivoRecibido === null ||
        input?.efectivoRecibido === undefined ||
        String(input.efectivoRecibido).trim() === ''
      ) {
        throw makeError(400, 'Debes indicar el dinero entregado para cobrar en efectivo.');
      }
      const recibido = roundCurrency(Number(input.efectivoRecibido));
      if (!Number.isFinite(recibido) || recibido < total) {
        throw makeError(400, 'El dinero entregado no puede ser menor que el total de la cuenta.');
      }
      efectivoRecibido = recibido;
      cambio = roundCurrency(recibido - total);
    }

    // Construir ítems de venta preservando `stockAlreadyConsumed` para evitar doble descuento
    const saleItems = accountItems.map((it) => ({
      id: it.itemType === 'physical' ? it.productId : null,
      itemType: it.itemType,
      elaboratedProductId: it.itemType === 'elaborated' ? it.elaboratedProductId : null,
      producto: it.productoNombre,
      descripcion: it.observaciones || '',
      observaciones: it.observaciones || '',
      precio: it.precioUnitario,
      precioCosto: it.precioCosto,
      cantidad: it.cantidad,
      subtotal: it.subtotal,
      stockAlreadyConsumed: Boolean(it.stockConsumido)
    }));

    const activeShiftObj = activeShiftRow
      ? {
          id: activeShiftRow.id,
          userId: activeShiftRow.user_id,
          ventasCount: Number(activeShiftRow.ventas_count || 0),
          totalVendido: roundCurrency(activeShiftRow.total_vendido || 0)
        }
      : null;

    const saleNotes = [
      `${acc.mesaNombre}${acc.areaNombre ? ` (${acc.areaNombre})` : ''} · ${acc.numeroCuenta}`,
      notas
    ]
      .filter(Boolean)
      .join(' — ');

    const { sale, pdfUrl, pdfPath } = await storage.insertSaleAndTicketInTx(
      client,
      {
        items: saleItems,
        metodoPago,
        efectivoRecibido,
        cambio,
        notas: saleNotes,
        currentUser: user,
        activeShift: activeShiftObj,
        clientRequestId,
        extraFields: {
          origen: 'restaurante',
          tableAccountId: acc.id,
          mesaNombre: acc.mesaNombre,
          areaNombre: acc.areaNombre
        }
      },
      generateSalePdfFn
    );

    if (activeShiftRow) {
      await client.query(
        'UPDATE shifts SET ventas_count = ventas_count + 1, total_vendido = total_vendido + $1 WHERE id = $2',
        [sale.total, activeShiftRow.id]
      );
    }

    await client.query(
      `UPDATE table_account_items
       SET stock_consumido = TRUE, actualizado_en = NOW()
       WHERE account_id = $1 AND estado_envio <> 'cancelado'`,
      [acc.id]
    );

    await client.query(
      `UPDATE table_accounts
       SET estado = 'cobrada',
           total = $1,
           sale_id = $2,
           turno_id = $3,
           cerrada_en = NOW(),
           version = version + 1,
           actualizado_en = NOW()
       WHERE id = $4`,
      [sale.total, sale.id, activeShiftRow ? activeShiftRow.id : null, acc.id]
    );

    await syncTableStatusInTx(client, acc.tableId);
    await logAccountEventInTx(
      client,
      acc.id,
      'cobro',
      {
        saleId: sale.id,
        numeroTicket: sale.numeroTicket,
        total: sale.total,
        metodoPago
      },
      user
    );

    return {
      sale,
      pdfUrl,
      pdfPath,
      account: await getAccountDetails(acc.id, client)
    };
  });
}

async function cancelEmptyAccount(accountId, user) {
  return db.withTransaction(async (client) => {
    const accRes = await client.query(
      'SELECT * FROM table_accounts WHERE id = $1 FOR UPDATE',
      [accountId]
    );
    if (accRes.rowCount === 0) throw makeError(404, 'Cuenta no encontrada.');
    const acc = mapAccountRow(accRes.rows[0]);
    if (!['abierta', 'pendiente_cobro'].includes(acc.estado)) {
      throw makeError(409, 'Esta cuenta ya está cerrada.');
    }

    const activeItemsRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM table_account_items
       WHERE account_id = $1 AND estado_envio <> 'cancelado'`,
      [accountId]
    );
    if (activeItemsRes.rows[0].cnt > 0) {
      throw makeError(
        409,
        'Solo se puede cancelar una cuenta sin consumos activos. Anula o cobra los productos primero.'
      );
    }

    await client.query(
      "UPDATE table_accounts SET estado = 'cancelada', cerrada_en = NOW(), version = version + 1, actualizado_en = NOW() WHERE id = $1",
      [accountId]
    );
    await syncTableStatusInTx(client, acc.tableId);
    await logAccountEventInTx(client, accountId, 'cierre', { motivo: 'Cancelación sin consumos' }, user);
    return getAccountDetails(accountId, client);
  });
}

// --- Pantalla de Cocina (KDS) ------------------------------------------------

async function getKitchenOrders(
  { includeDelivered = true, limit = 200, station = null } = {},
  runner = db
) {
  const safeLimit = Math.min(300, Math.max(1, Number(limit) || 200));
  const conditions = [
    includeDelivered
      ? "estado IN ('pendiente', 'en_preparacion', 'listo', 'entregado')"
      : "estado IN ('pendiente', 'en_preparacion', 'listo')"
  ];
  const params = [];
  const cleanStation = station ? String(station).trim().toLowerCase() : '';
  if (KDS_STATIONS.includes(cleanStation)) {
    params.push(cleanStation);
    conditions.push(`destino_kds = $${params.length}`);
  }
  params.push(safeLimit);

  const res = await runner.query(
    `SELECT * FROM kitchen_orders
     WHERE ${conditions.join(' AND ')}
     ORDER BY
       CASE
         WHEN estado = 'pendiente' THEN 1
         WHEN estado = 'en_preparacion' THEN 2
         WHEN estado = 'listo' THEN 3
         WHEN estado = 'entregado' AND NOT COALESCE(entregado_mesera, FALSE) THEN 4
         ELSE 5
       END ASC,
       enviado_en ASC
     LIMIT $${params.length}`,
    params
  );

  const ids = res.rows.map((r) => r.id);
  const byOrder = new Map();
  if (ids.length > 0) {
    const itemsRes = await runner.query(
      'SELECT * FROM kitchen_order_items WHERE kitchen_order_id = ANY($1::text[]) ORDER BY id ASC',
      [ids]
    );
    for (const r of itemsRes.rows) {
      const list = byOrder.get(r.kitchen_order_id) || [];
      list.push(mapKitchenOrderItemRow(r));
      byOrder.set(r.kitchen_order_id, list);
    }
  }

  return res.rows.map((r) => mapKitchenOrderRow(r, byOrder.get(r.id) || []));
}

function assertKdsStationPermission(orderRow, user) {
  if (!user || user.rol === 'Administrador') return;
  const station = orderRow?.destino_kds === 'bar' ? 'bar' : 'cocina';
  if (user.rol === 'Cocinero' && station !== 'cocina') {
    throw makeError(
      403,
      'Solo el Bartender o un Administrador puede gestionar comandas del Bar (KDS).'
    );
  }
  if (user.rol === 'Bartender' && station !== 'bar') {
    throw makeError(
      403,
      'Solo el Cocinero o un Administrador puede gestionar comandas de Cocina (KDS).'
    );
  }
}

async function updateKitchenOrderStatus(orderId, estado, user = null) {
  const nextStatus = String(estado || '').trim().toLowerCase();
  if (!KDS_STATUSES.includes(nextStatus)) {
    throw makeError(
      400,
      'Estado de comanda inválido. Usa pendiente, en_preparacion, listo o entregado.'
    );
  }

  return db.withTransaction(async (client) => {
    const curRes = await client.query(
      'SELECT * FROM kitchen_orders WHERE id = $1 FOR UPDATE',
      [orderId]
    );
    if (curRes.rowCount === 0) return null;
    assertKdsStationPermission(curRes.rows[0], user);

    const tsField =
      nextStatus === 'pendiente'
        ? ", entregado_mesera = FALSE, entregado_mesera_en = NULL, entregado_mesera_por_id = '', entregado_mesera_por = ''"
        : nextStatus === 'en_preparacion'
          ? ", iniciado_en = COALESCE(iniciado_en, NOW()), entregado_mesera = FALSE, entregado_mesera_en = NULL, entregado_mesera_por_id = '', entregado_mesera_por = ''"
          : nextStatus === 'listo'
            ? ', iniciado_en = COALESCE(iniciado_en, NOW()), listo_en = COALESCE(listo_en, NOW())'
            : nextStatus === 'entregado'
              ? ', iniciado_en = COALESCE(iniciado_en, NOW()), listo_en = COALESCE(listo_en, NOW()), entregado_en = COALESCE(entregado_en, NOW())'
              : '';

    const updRes = await client.query(
      `UPDATE kitchen_orders
       SET estado = $1, actualizado_en = NOW() ${tsField}
       WHERE id = $2
       RETURNING *`,
      [nextStatus, orderId]
    );

    await client.query(
      'UPDATE kitchen_order_items SET estado = $1, actualizado_en = NOW() WHERE kitchen_order_id = $2',
      [nextStatus, orderId]
    );

    const itemsRes = await client.query(
      'SELECT * FROM kitchen_order_items WHERE kitchen_order_id = $1 ORDER BY id ASC',
      [orderId]
    );
    return mapKitchenOrderRow(updRes.rows[0], itemsRes.rows.map(mapKitchenOrderItemRow));
  });
}

async function updateKitchenOrderItemStatus(itemId, estado, user = null) {
  const nextStatus = String(estado || '').trim().toLowerCase();
  if (!KDS_STATUSES.includes(nextStatus)) {
    throw makeError(
      400,
      'Estado inválido. Usa pendiente, en_preparacion, listo o entregado.'
    );
  }

  return db.withTransaction(async (client) => {
    const itemRes = await client.query(
      'SELECT * FROM kitchen_order_items WHERE id = $1 FOR UPDATE',
      [itemId]
    );
    if (itemRes.rowCount === 0) return null;
    const orderId = itemRes.rows[0].kitchen_order_id;

    const orderRes = await client.query(
      'SELECT id, destino_kds FROM kitchen_orders WHERE id = $1 FOR UPDATE',
      [orderId]
    );
    if (orderRes.rowCount > 0) {
      assertKdsStationPermission(orderRes.rows[0], user);
    }
    await client.query(
      'UPDATE kitchen_order_items SET estado = $1, actualizado_en = NOW() WHERE id = $2',
      [nextStatus, itemId]
    );

    const allItemsRes = await client.query(
      'SELECT * FROM kitchen_order_items WHERE kitchen_order_id = $1 ORDER BY id ASC',
      [orderId]
    );
    const statuses = allItemsRes.rows.map((r) => r.estado);
    let derivedOrderStatus = 'pendiente';
    if (statuses.every((s) => s === 'entregado')) {
      derivedOrderStatus = 'entregado';
    } else if (statuses.every((s) => s === 'listo' || s === 'entregado')) {
      derivedOrderStatus = 'listo';
    } else if (statuses.some((s) => s !== 'pendiente')) {
      derivedOrderStatus = 'en_preparacion';
    }

    const tsField =
      derivedOrderStatus === 'en_preparacion'
        ? ', iniciado_en = COALESCE(iniciado_en, NOW())'
        : derivedOrderStatus === 'listo'
          ? ', iniciado_en = COALESCE(iniciado_en, NOW()), listo_en = COALESCE(listo_en, NOW())'
          : derivedOrderStatus === 'entregado'
            ? ', iniciado_en = COALESCE(iniciado_en, NOW()), listo_en = COALESCE(listo_en, NOW()), entregado_en = COALESCE(entregado_en, NOW())'
            : '';

    const updOrder = await client.query(
      `UPDATE kitchen_orders
       SET estado = $1, actualizado_en = NOW() ${tsField}
       WHERE id = $2
       RETURNING *`,
      [derivedOrderStatus, orderId]
    );

    return mapKitchenOrderRow(updOrder.rows[0], allItemsRes.rows.map(mapKitchenOrderItemRow));
  });
}

async function confirmKitchenOrderWaiterDelivery(orderId, user = null) {
  if (!user || !['Camarero', 'Administrador'].includes(user.rol)) {
    throw makeError(403, 'Solo la Mesera o un Administrador puede confirmar la entrega del pedido.');
  }

  return db.withTransaction(async (client) => {
    const curRes = await client.query(
      'SELECT * FROM kitchen_orders WHERE id = $1 FOR UPDATE',
      [orderId]
    );
    if (curRes.rowCount === 0) return null;
    const cur = curRes.rows[0];

    if (!['listo', 'entregado'].includes(cur.estado)) {
      throw makeError(
        409,
        'La comanda aún está en preparación. Cocina o Bar deben marcarla primero como Lista o Entregada.'
      );
    }

    const waiterName = userDisplayName(user);
    const updRes = await client.query(
      `UPDATE kitchen_orders
       SET entregado_mesera = TRUE,
           entregado_mesera_en = COALESCE(entregado_mesera_en, NOW()),
           entregado_mesera_por_id = CASE
             WHEN COALESCE(entregado_mesera_por_id, '') = '' THEN $2
             ELSE entregado_mesera_por_id
           END,
           entregado_mesera_por = CASE
             WHEN COALESCE(entregado_mesera_por, '') = '' THEN $3
             ELSE entregado_mesera_por
           END,
           estado = CASE WHEN estado = 'listo' THEN 'entregado' ELSE estado END,
           iniciado_en = CASE WHEN estado = 'listo' THEN COALESCE(iniciado_en, NOW()) ELSE iniciado_en END,
           listo_en = CASE WHEN estado = 'listo' THEN COALESCE(listo_en, NOW()) ELSE listo_en END,
           entregado_en = CASE WHEN estado = 'listo' THEN COALESCE(entregado_en, NOW()) ELSE entregado_en END,
           actualizado_en = NOW()
       WHERE id = $1
       RETURNING *`,
      [orderId, user.id || '', waiterName]
    );

    if (cur.estado === 'listo') {
      await client.query(
        "UPDATE kitchen_order_items SET estado = 'entregado', actualizado_en = NOW() WHERE kitchen_order_id = $1 AND estado <> 'entregado'",
        [orderId]
      );
    }

    const itemsRes = await client.query(
      'SELECT * FROM kitchen_order_items WHERE kitchen_order_id = $1 ORDER BY id ASC',
      [orderId]
    );
    return mapKitchenOrderRow(updRes.rows[0], itemsRes.rows.map(mapKitchenOrderItemRow));
  });
}

module.exports = {
  KDS_STATUSES,
  getRestaurantOverview,
  createArea,
  updateArea,
  deleteArea,
  createTable,
  updateTable,
  deleteTable,
  getAccountDetails,
  openTableAccount,
  addItemToAccount,
  updateAccountItem,
  removeAccountItem,
  markAccountItemDelivered,
  sendAccountToKitchen,
  requestAccountBill,
  reopenTableAccount,
  transferAccount,
  splitAccount,
  checkoutTableAccount,
  cancelEmptyAccount,
  getKitchenOrders,
  updateKitchenOrderStatus,
  updateKitchenOrderItemStatus,
  confirmKitchenOrderWaiterDelivery
};
