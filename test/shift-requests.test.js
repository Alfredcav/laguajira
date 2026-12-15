const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../lib/db');
const storage = require('../lib/storage');
const { generateShiftClosePdfBuffer } = require('../lib/pdf');

const cashier = {
  id: 'user-cajera-1',
  usuario: 'lperez',
  nombre: 'Laura',
  apellido: 'Pérez',
  rol: 'Cajera'
};

const admin = {
  id: 'user-admin-1',
  usuario: 'admin',
  nombre: 'Carlos',
  apellido: 'Admin',
  rol: 'Administrador'
};

test('createShiftRequest crea solicitud pendiente y es idempotente si ya existe abierta', async () => {
  const originalTx = db.withTransaction;
  const rows = [];

  db.withTransaction = async (fn) => {
    const fakeClient = {
      async query(sql, params = []) {
        if (sql.includes('FROM table_accounts acc')) {
          return { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM shifts WHERE fecha_fin IS NULL')) {
          return { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM shift_requests') && sql.includes("estado IN ('pending', 'approved')")) {
          const existing = rows.find(
            (r) => r.user_id === params[0] && (r.estado === 'pending' || r.estado === 'approved')
          );
          return existing ? { rowCount: 1, rows: [existing] } : { rowCount: 0, rows: [] };
        }
        if (sql.includes('INSERT INTO shift_requests')) {
          const row = {
            id: params[0],
            user_id: params[1],
            usuario: params[2],
            nombre_completo: params[3],
            rol: params[4],
            estado: 'pending',
            notas_cajero: params[5],
            notas_admin: '',
            revisado_por_id: null,
            revisado_por: null,
            turno_id: null,
            fondo_inicial: 0,
            inventario_asignado: null,
            rechazo_cajera: null,
            creado_en: params[6],
            revisado_en: null,
            actualizado_en: params[6]
          };
          rows.push(row);
          return { rowCount: 1, rows: [row] };
        }
        throw new Error(`Consulta inesperada: ${sql}`);
      }
    };
    return fn(fakeClient);
  };

  try {
    const first = await storage.createShiftRequest(cashier, { notas: 'Lista para abrir' });
    assert.equal(first.created, true);
    assert.equal(first.request.estado, 'pending');
    assert.equal(first.request.nombreCompleto, 'Laura Pérez');
    assert.equal(first.request.notasCajero, 'Lista para abrir');

    const second = await storage.createShiftRequest(cashier, { notas: 'Duplicada' });
    assert.equal(second.created, false);
    assert.equal(second.request.id, first.request.id);
  } finally {
    db.withTransaction = originalTx;
  }
});

test('asignar inventario guarda el reconteo, cajera puede rechazarlo y luego aceptarlo para abrir turno', async () => {
  const originalTx = db.withTransaction;
  const prodRow = {
    id: 'prod-1',
    producto: 'Agua Mineral',
    precio: '50.00',
    precio_costo: '30.00',
    descripcion: 'Botella 500ml',
    categoria: 'Bebidas',
    imagen: '',
    activo: true,
    controlar_stock: true,
    stock: '10.000',
    stock_minimo: '2.000',
    unidad: 'ud.',
    version: 1,
    creado_en: new Date().toISOString(),
    actualizado_en: new Date().toISOString()
  };

  const targetRow = {
    id: 'req-1',
    user_id: cashier.id,
    usuario: cashier.usuario,
    nombre_completo: 'Laura Pérez',
    rol: 'Cajera',
    estado: 'pending',
    notas_cajero: 'Turno mañana',
    notas_admin: '',
    revisado_por_id: null,
    revisado_por: null,
    turno_id: null,
    fondo_inicial: '0.00',
    inventario_asignado: null,
    rechazo_cajera: null,
    creado_en: new Date().toISOString(),
    revisado_en: null,
    actualizado_en: new Date().toISOString()
  };

  const movements = [];
  let createdShift = null;

  db.withTransaction = async (fn) => {
    const fakeClient = {
      async query(sql, params = []) {
        if (sql.includes('FROM table_accounts acc')) {
          return { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM shifts WHERE fecha_fin IS NULL')) {
          return createdShift ? { rowCount: 1, rows: [createdShift] } : { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM shift_requests WHERE id = $1')) {
          return params[0] === targetRow.id
            ? { rowCount: 1, rows: [targetRow] }
            : { rowCount: 0, rows: [] };
        }
        if (sql.includes("WHERE estado = 'approved' AND id <> $1")) {
          return { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM products WHERE controlar_stock = TRUE')) {
          return { rowCount: 1, rows: [prodRow] };
        }
        if (sql.includes('FROM products WHERE id = ANY($1::text[])')) {
          return { rowCount: 1, rows: [prodRow] };
        }
        if (sql.includes("SET estado = 'approved'")) {
          targetRow.estado = 'approved';
          targetRow.notas_admin = params[0];
          targetRow.revisado_por_id = params[1];
          targetRow.revisado_por = params[2];
          targetRow.revisado_en = params[3];
          targetRow.actualizado_en = params[3];
          targetRow.fondo_inicial = String(params[4]);
          targetRow.inventario_asignado = JSON.parse(params[5]);
          targetRow.rechazo_cajera = null;
          return { rowCount: 1, rows: [targetRow] };
        }
        if (sql.includes('SET estado = \'pending\',') && sql.includes('rechazo_cajera')) {
          targetRow.estado = 'pending';
          targetRow.rechazo_cajera = JSON.parse(params[0]);
          targetRow.actualizado_en = params[1];
          return { rowCount: 1, rows: [targetRow] };
        }
        if (sql.includes('UPDATE products SET stock = $1')) {
          prodRow.stock = String(params[0]);
          prodRow.version += 1;
          return { rowCount: 1, rows: [prodRow] };
        }
        if (sql.includes('INSERT INTO inventory_movements')) {
          const movRow = {
            id: params[0],
            fecha: params[1],
            producto_id: params[2],
            producto: params[3],
            tipo: params[4],
            cantidad: String(params[5]),
            stock_anterior: String(params[6]),
            stock_nuevo: String(params[7]),
            referencia: params[8],
            motivo: params[9]
          };
          movements.push(movRow);
          return { rowCount: 1, rows: [movRow] };
        }
        if (sql.includes('INSERT INTO shifts')) {
          createdShift = {
            id: params[0],
            user_id: params[1],
            usuario: params[2],
            nombre_completo: params[3],
            rol: params[4],
            fecha_inicio: params[5],
            fecha_fin: null,
            fondo_inicial: String(params[6]),
            ventas_count: 0,
            total_vendido: '0.00',
            chequeo_inventario: JSON.parse(params[7]),
            reconteos: []
          };
          return { rowCount: 1, rows: [createdShift] };
        }
        if (sql.includes("SET estado = 'completed'")) {
          targetRow.estado = 'completed';
          targetRow.turno_id = params[0];
          targetRow.actualizado_en = params[1];
          return { rowCount: 1, rows: [targetRow] };
        }
        throw new Error(`Consulta inesperada: ${sql}`);
      }
    };
    return fn(fakeClient);
  };

  try {
    // Cajera no puede asignar inventario
    await assert.rejects(
      () => storage.approveShiftRequest('req-1', cashier, { inventarioItems: [] }),
      (err) => err.statusCode === 403
    );

    // Admin asigna reconteo con 8 unidades (diferencia de -2 respecto a 10 en sistema) y 500 CUP inicial
    const assigned = await storage.approveShiftRequest('req-1', admin, {
      inventarioItems: [{ id: 'prod-1', cantidadAsignada: 8 }],
      fondoInicial: 500,
      notas: 'Verificado con 8 aguas'
    });
    assert.equal(assigned.estado, 'approved');
    assert.equal(assigned.fondoInicial, 500);
    assert.equal(assigned.inventarioAsignado.totalArticulos, 1);
    assert.equal(assigned.inventarioAsignado.totalUnidades, 8);
    assert.equal(assigned.inventarioAsignado.conDiferencias, 1);
    assert.equal(assigned.inventarioAsignado.items[0].cantidadAsignada, 8);

    // Cajera rechaza el inventario -> vuelve a pending con motivo y sin modificar el stock
    const rejectedByCashier = await storage.rejectShiftRequestInventory('req-1', cashier, {
      motivo: 'Hay 9 unidades, no 8'
    });
    assert.equal(rejectedByCashier.estado, 'pending');
    assert.equal(rejectedByCashier.rechazoCajera.motivo, 'Hay 9 unidades, no 8');
    assert.equal(Number(prodRow.stock), 10);

    // Admin reasigna con 9 unidades
    const reassigned = await storage.approveShiftRequest('req-1', admin, {
      inventarioItems: [{ id: 'prod-1', cantidadAsignada: 9 }],
      fondoInicial: 500,
      notas: 'Corregido a 9 aguas'
    });
    assert.equal(reassigned.estado, 'approved');
    assert.equal(reassigned.rechazoCajera, null);
    assert.equal(reassigned.inventarioAsignado.items[0].cantidadAsignada, 9);

    // Cajera acepta el inventario -> abre turno, ajusta stock a 9 y marca solicitud completed
    const accepted = await storage.acceptShiftRequestInventory('req-1', cashier);
    assert.equal(accepted.activeShift.nombreCompleto, 'Laura Pérez');
    assert.equal(accepted.activeShift.fondoInicial, 500);
    assert.equal(accepted.request.estado, 'completed');
    assert.equal(accepted.stockAdjusted, true);
    assert.equal(Number(prodRow.stock), 9);
    assert.equal(movements.length, 1);
  } finally {
    db.withTransaction = originalTx;
  }
});

test('startShift bloquea a una Cajera si no tiene una solicitud aprobada por el Administrador', async () => {
  const originalTx = db.withTransaction;

  db.withTransaction = async (fn) => {
    const fakeClient = {
      async query(sql) {
        if (sql.includes('FROM table_accounts acc')) {
          return { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM shifts WHERE fecha_fin IS NULL')) {
          return { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM shift_requests')) {
          return { rowCount: 0, rows: [] };
        }
        throw new Error(`Consulta inesperada: ${sql}`);
      }
    };
    return fn(fakeClient);
  };

  try {
    await assert.rejects(
      () => storage.startShift(cashier, { countedItems: [], fondoInicial: 0 }),
      (err) => err.statusCode === 403 && /aprobación del Administrador/i.test(err.message)
    );
  } finally {
    db.withTransaction = originalTx;
  }
});

test('solicitud de cierre de turno genera cuadre completo y el Administrador puede aprobar o rechazar', async () => {
  const originalTx = db.withTransaction;
  const activeShiftRow = {
    id: 'shift-1',
    user_id: cashier.id,
    usuario: cashier.usuario,
    nombre_completo: 'Laura Pérez',
    rol: 'Cajera',
    fecha_inicio: new Date(Date.now() - 3600 * 1000).toISOString(),
    fecha_fin: null,
    fondo_inicial: '200.00',
    ventas_count: 2,
    total_vendido: '1550.00',
    dinero_cierre: null,
    desglose_billetes: null,
    cerrado_por: null,
    notas: '',
    chequeo_inventario: {
      items: [
        { id: 'p-cafe', producto: 'Café', stockContado: 15 },
        { id: 'p-ref', producto: 'Refresco', stockContado: 5 }
      ]
    },
    reconteos: [
      {
        fecha: new Date().toISOString(),
        totalArticulos: 2,
        unidadesVendidas: 1,
        totalVendidoReconteo: 100,
        ticketGenerado: 'TKT-000010',
        items: [
          { id: 'p-cafe', producto: 'Café', stockSistema: 6, stockFinal: 5, vendidas: 1, importe: 100, unidad: 'ud.' },
          { id: 'p-ref', producto: 'Refresco', stockSistema: 0, stockFinal: 0, vendidas: 0, importe: 0, unidad: 'ud.' }
        ]
      }
    ],
    reconteo_final: null
  };

  let closeReqRow = null;

  db.withTransaction = async (fn) => {
    const fakeClient = {
      async query(sql, params = []) {
        if (sql.includes('INSERT INTO config')) return { rowCount: 0, rows: [] };
        if (sql.includes('SELECT * FROM config')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 1,
                business_name: 'La Guajira',
                currency_symbol: 'CUP',
                currency_position: 'after',
                ticket_format: 'ticket80',
                next_ticket_number: 1,
                allow_negative_stock: false
              }
            ]
          };
        }
        if (sql.includes('FROM table_accounts acc')) {
          return { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM shifts WHERE fecha_fin IS NULL')) {
          return activeShiftRow.fecha_fin === null
            ? { rowCount: 1, rows: [activeShiftRow] }
            : { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM shifts WHERE id = $1 AND fecha_fin IS NULL')) {
          return activeShiftRow.fecha_fin === null && params[0] === activeShiftRow.id
            ? { rowCount: 1, rows: [activeShiftRow] }
            : { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM shifts WHERE fecha_fin IS NOT NULL')) {
          return activeShiftRow.fecha_fin ? { rowCount: 1, rows: [activeShiftRow] } : { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM shift_requests ORDER BY')) {
          return { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM shift_close_requests') && sql.includes("estado = 'pending'")) {
          return closeReqRow && closeReqRow.estado === 'pending'
            ? { rowCount: 1, rows: [closeReqRow] }
            : { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM shift_close_requests WHERE id = $1')) {
          return closeReqRow && closeReqRow.id === params[0]
            ? { rowCount: 1, rows: [closeReqRow] }
            : { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM shift_close_requests ORDER BY')) {
          return closeReqRow ? { rowCount: 1, rows: [closeReqRow] } : { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM sales WHERE turno_id = $1')) {
          return {
            rowCount: 2,
            rows: [
              { id: 'sale-1', total: '1000.00', metodo_pago: 'efectivo', es_reconteo_inventario: false, es_cierre_reconteo: false },
              { id: 'sale-2', total: '550.00', metodo_pago: 'transferencia', es_reconteo_inventario: false, es_cierre_reconteo: false }
            ]
          };
        }
        if (sql.includes('FROM sale_items WHERE sale_id = ANY')) {
          return {
            rowCount: 2,
            rows: [
              { sale_id: 'sale-1', product_id: 'p-cafe', producto: 'Café', precio: '100.00', cantidad: '10.000', subtotal: '1000.00' },
              { sale_id: 'sale-2', product_id: 'p-ref', producto: 'Refresco', precio: '110.00', cantidad: '5.000', subtotal: '550.00' }
            ]
          };
        }
        if (sql.includes('FROM products ORDER BY producto ASC') || sql.includes('FROM products WHERE stock > 0')) {
          return {
            rowCount: 2,
            rows: [
              {
                id: 'p-cafe',
                producto: 'Café',
                precio: '100.00',
                precio_costo: '50.00',
                descripcion: '',
                categoria: 'Bebidas',
                imagen: '',
                activo: true,
                controlar_stock: true,
                stock: '5.000',
                stock_minimo: '2.000',
                unidad: 'ud.',
                version: 1,
                creado_en: new Date().toISOString(),
                actualizado_en: new Date().toISOString()
              },
              {
                id: 'p-ref',
                producto: 'Refresco',
                precio: '110.00',
                precio_costo: '60.00',
                descripcion: '',
                categoria: 'Bebidas',
                imagen: '',
                activo: true,
                controlar_stock: true,
                stock: '0.000',
                stock_minimo: '2.000',
                unidad: 'ud.',
                version: 1,
                creado_en: new Date().toISOString(),
                actualizado_en: new Date().toISOString()
              }
            ]
          };
        }
        if (sql.includes('INSERT INTO shift_close_requests')) {
          closeReqRow = {
            id: params[0],
            turno_id: params[1],
            user_id: params[2],
            usuario: params[3],
            nombre_completo: params[4],
            rol: params[5],
            estado: 'pending',
            dinero_contado: String(params[6]),
            total_esperado: String(params[7]),
            diferencia: String(params[8]),
            desglose_billetes: JSON.parse(params[9]),
            cuadre_caja: JSON.parse(params[10]),
            notas_cajero: params[11],
            notas_admin: '',
            revisado_por_id: null,
            revisado_por: null,
            creado_en: params[12],
            revisado_en: null,
            actualizado_en: params[12]
          };
          return { rowCount: 1, rows: [closeReqRow] };
        }
        if (sql.includes('UPDATE shifts SET')) {
          activeShiftRow.dinero_cierre = String(params[0]);
          activeShiftRow.desglose_billetes = JSON.parse(params[1]);
          activeShiftRow.fecha_fin = params[2];
          activeShiftRow.cerrado_por = params[3];
          activeShiftRow.notas = params[4];
          return { rowCount: 1, rows: [activeShiftRow] };
        }
        if (sql.includes('UPDATE shift_close_requests') && sql.includes("estado = 'approved'")) {
          closeReqRow.estado = 'approved';
          closeReqRow.notas_admin = params[0];
          closeReqRow.revisado_por_id = params[1];
          closeReqRow.revisado_por = params[2];
          closeReqRow.revisado_en = params[3];
          closeReqRow.actualizado_en = params[3];
          return { rowCount: 1, rows: [closeReqRow] };
        }
        throw new Error(`Consulta inesperada: ${sql}`);
      }
    };
    return fn(fakeClient);
  };

  try {
    const created = await storage.createShiftCloseRequest(cashier, {
      dineroActual: 1550,
      desgloseBilletes: { 1000: 1, 500: 1, 50: 1 },
      notas: 'Cuadre listo'
    });
    assert.equal(created.estado, 'pending');
    assert.equal(created.dineroContado, 1550);
    assert.equal(created.diferencia, 0);
    assert.equal(created.cuadreCaja.porMetodoPago.efectivo.total, 1000);
    assert.equal(created.cuadreCaja.porMetodoPago.transferencia.total, 550);
    assert.equal(created.cuadreCaja.productosVendidos.length, 2);
    assert.equal(created.cuadreCaja.resumenArticulos.length, 2);
    assert.equal(created.cuadreCaja.resumenArticulos[0].producto, 'Café');
    assert.equal(created.cuadreCaja.resumenArticulos[0].precio, 100);
    assert.equal(created.cuadreCaja.resumenArticulos[0].inicioUnidades, 15);
    assert.equal(created.cuadreCaja.resumenArticulos[0].ventasUnidades, 10);
    assert.equal(created.cuadreCaja.resumenArticulos[0].quedan, 5);
    assert.equal(created.cuadreCaja.resumenArticulos[0].utilidad, 500);
    assert.equal(created.cuadreCaja.resumenArticulos[0].total, 1000);
    assert.equal(created.cuadreCaja.resumenArticulos[1].producto, 'Refresco');
    assert.equal(created.cuadreCaja.resumenArticulos[1].inicioUnidades, 5);
    assert.equal(created.cuadreCaja.resumenArticulos[1].ventasUnidades, 5);
    assert.equal(created.cuadreCaja.resumenArticulos[1].quedan, 0);
    assert.equal(created.cuadreCaja.resumenArticulos[1].utilidad, 250);
    assert.equal(created.cuadreCaja.totalUtilidad, 750);
    assert.equal(created.cuadreCaja.articulosEntregados.length, 1);
    assert.equal(created.cuadreCaja.articulosEntregados[0].producto, 'Café');
    assert.equal(created.cuadreCaja.articulosEntregados[0].cantidadEntregada, 5);
    assert.equal(created.cuadreCaja.totalUnidadesEntregadas, 5);
    assert.equal(created.desgloseBilletes.totalBilletes, 3);

    // Cajera no puede aprobar su propio cierre
    await assert.rejects(
      () => storage.approveShiftCloseRequest(created.id, cashier),
      (err) => err.statusCode === 403
    );

    // Administrador aprueba el cierre -> cierra el turno y guarda dinero_cierre y desglose_billetes
    const approved = await storage.approveShiftCloseRequest(created.id, admin, { notas: 'Conforme' });
    assert.equal(approved.closeRequest.estado, 'approved');
    assert.equal(approved.closedShift.dineroCierre, 1550);
    assert.equal(approved.closedShift.desgloseBilletes.total, 1550);
    assert.equal(approved.activeShift, null);

    // Generar PDF detallado del cierre de caja
    const pdfBuffer = await generateShiftClosePdfBuffer(
      approved.closeRequest,
      { businessName: 'La Guajira', currencySymbol: 'CUP', currencyPosition: 'after' },
      []
    );
    assert.ok(Buffer.isBuffer(pdfBuffer));
    assert.ok(pdfBuffer.length > 1000, 'El PDF debe tener contenido válido');
    assert.equal(pdfBuffer.subarray(0, 5).toString('utf8'), '%PDF-');
  } finally {
    db.withTransaction = originalTx;
  }
});

test('createShiftCloseRequest bloquea el cierre de turno si existe una mesa ocupada', async () => {
  const originalTx = db.withTransaction;
  const activeShiftRow = {
    id: 'shift-busy-1',
    user_id: cashier.id,
    usuario: cashier.usuario,
    nombre_completo: 'Laura Pérez',
    rol: 'Cajera',
    fecha_inicio: new Date().toISOString(),
    fecha_fin: null,
    fondo_inicial: '0.00',
    ventas_count: 0,
    total_vendido: '0.00'
  };

  db.withTransaction = async (fn) => {
    const fakeClient = {
      async query(sql) {
        if (sql.includes('FROM shifts WHERE fecha_fin IS NULL')) {
          return { rowCount: 1, rows: [activeShiftRow] };
        }
        if (sql.includes('FROM table_accounts acc')) {
          return {
            rowCount: 1,
            rows: [{ numero_cuenta: 'CTA-0002', mesa_nombre: 'Mesa 2', area_nombre: 'Salón' }]
          };
        }
        throw new Error(`Consulta inesperada: ${sql}`);
      }
    };
    return fn(fakeClient);
  };

  try {
    await assert.rejects(
      () =>
        storage.createShiftCloseRequest(cashier, {
          dineroActual: 0,
          desgloseBilletes: {}
        }),
      (err) =>
        err.statusCode === 409 &&
        err.code === 'OCCUPIED_TABLES_OPEN' &&
        /Mesa 2/.test(err.message) &&
        /cobrar el ticket/i.test(err.message)
    );
  } finally {
    db.withTransaction = originalTx;
  }
});

test('createShiftCloseRequest clasifica ventasPorArea en bar, cocina, productos y billar', async () => {
  const originalTx = db.withTransaction;
  const activeShiftRow = {
    id: 'shift-areas-1',
    user_id: cashier.id,
    usuario: cashier.usuario,
    nombre_completo: 'Laura Pérez',
    rol: 'Cajera',
    fecha_inicio: new Date(Date.now() - 1800 * 1000).toISOString(),
    fecha_fin: null,
    fondo_inicial: '0.00',
    ventas_count: 2,
    total_vendido: '1750.00',
    chequeo_inventario: null,
    reconteos: []
  };

  db.withTransaction = async (fn) => {
    const fakeClient = {
      async query(sql, params = []) {
        if (sql.includes('INSERT INTO config')) {
          return { rowCount: 0, rows: [] };
        }
        if (sql.includes('SELECT * FROM config WHERE id = 1')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 1,
                business_name: 'La Guajira',
                currency_symbol: 'CUP',
                currency_position: 'after',
                ticket_format: 'ticket80',
                next_ticket_number: 1,
                allow_negative_stock: false
              }
            ]
          };
        }
        if (sql.includes('FROM table_accounts acc')) return { rowCount: 0, rows: [] };
        if (sql.includes('FROM shifts WHERE fecha_fin IS NULL')) {
          return { rowCount: 1, rows: [activeShiftRow] };
        }
        if (sql.includes('FROM shift_close_requests') && sql.includes("estado = 'pending'")) {
          return { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM sales WHERE turno_id = $1')) {
          return {
            rowCount: 2,
            rows: [
              { id: 'sale-a1', total: '1250.00', metodo_pago: 'efectivo', es_reconteo_inventario: false, es_cierre_reconteo: false },
              { id: 'sale-a2', total: '500.00', metodo_pago: 'efectivo', es_reconteo_inventario: false, es_cierre_reconteo: false }
            ]
          };
        }
        if (sql.includes('FROM sale_items WHERE sale_id = ANY')) {
          return {
            rowCount: 4,
            rows: [
              { sale_id: 'sale-a1', item_type: 'elaborated', elaborated_product_id: 'elab-mojito', product_id: null, producto: 'Mojito', precio: '250.00', cantidad: '2.000', subtotal: '500.00', precio_costo: '80.00' },
              { sale_id: 'sale-a1', item_type: 'elaborated', elaborated_product_id: 'elab-pizza', product_id: null, producto: 'Pizza', precio: '600.00', cantidad: '1.000', subtotal: '600.00', precio_costo: '200.00' },
              { sale_id: 'sale-a1', item_type: 'physical', product_id: 'p-agua', elaborated_product_id: null, producto: 'Agua', precio: '150.00', cantidad: '1.000', subtotal: '150.00', precio_costo: '60.00' },
              { sale_id: 'sale-a2', item_type: 'service', product_id: null, elaborated_product_id: null, producto: 'Mesa de billar (1h)', precio: '500.00', cantidad: '1.000', subtotal: '500.00', precio_costo: '0.00' }
            ]
          };
        }
        if (sql.includes('FROM elaborated_products WHERE id = ANY')) {
          return {
            rowCount: 2,
            rows: [
              { id: 'elab-mojito', destino_kds: 'bar' },
              { id: 'elab-pizza', destino_kds: 'cocina' }
            ]
          };
        }
        if (sql.includes('FROM products ORDER BY producto ASC')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'p-agua',
                producto: 'Agua',
                precio: '150.00',
                precio_costo: '60.00',
                descripcion: '',
                categoria: 'Bebidas',
                imagen: '',
                activo: true,
                controlar_stock: true,
                stock: '9.000',
                stock_minimo: '2.000',
                unidad: 'ud.',
                version: 1,
                creado_en: new Date().toISOString(),
                actualizado_en: new Date().toISOString()
              }
            ]
          };
        }
        if (sql.includes('INSERT INTO shift_close_requests')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: params[0],
                turno_id: params[1],
                user_id: params[2],
                usuario: params[3],
                nombre_completo: params[4],
                rol: params[5],
                estado: 'pending',
                dinero_contado: String(params[6]),
                total_esperado: String(params[7]),
                diferencia: String(params[8]),
                desglose_billetes: JSON.parse(params[9]),
                cuadre_caja: JSON.parse(params[10]),
                notas_cajero: params[11],
                notas_admin: '',
                revisado_por_id: null,
                revisado_por: null,
                creado_en: params[12],
                revisado_en: null,
                actualizado_en: params[12]
              }
            ]
          };
        }
        throw new Error(`Consulta inesperada: ${sql}`);
      }
    };
    return fn(fakeClient);
  };

  try {
    const created = await storage.createShiftCloseRequest(cashier, {
      dineroActual: 1750,
      desgloseBilletes: { 1000: 1, 500: 1, 200: 1, 50: 1 }
    });
    const areas = created.cuadreCaja.ventasPorArea;
    assert.deepEqual(areas.bar, { count: 1, unidades: 2, total: 500 });
    assert.deepEqual(areas.cocina, { count: 1, unidades: 1, total: 600 });
    assert.deepEqual(areas.productos, { count: 1, unidades: 1, total: 150 });
    assert.deepEqual(areas.billar, { count: 1, unidades: 1, total: 500 });

    const pdfBuffer = await generateShiftClosePdfBuffer(
      created,
      { businessName: 'La Guajira', currencySymbol: 'CUP', currencyPosition: 'after' },
      []
    );
    assert.ok(Buffer.isBuffer(pdfBuffer) && pdfBuffer.length > 1000);
  } finally {
    db.withTransaction = originalTx;
  }
});
