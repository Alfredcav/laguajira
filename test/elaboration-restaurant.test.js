const test = require('node:test');
const assert = require('node:assert/strict');

const storage = require('../lib/storage');
const db = require('../lib/db');
const elaboration = require('../lib/elaboration');
const restaurant = require('../lib/restaurant');
const { createServer, shutdownServer } = require('../server');

test('elaboration admite unidades kg, g, libra, ml y ud. y convierte automáticamente entre peso', () => {
  assert.deepEqual(elaboration.ELABORATION_UNITS, ['kg', 'g', 'libra', 'ml', 'ud.']);
  assert.equal(elaboration.computeUnitConversionFactor('g', 'kg'), 0.001);
  assert.equal(elaboration.computeUnitConversionFactor('kg', 'g'), 1000);
  assert.equal(elaboration.computeUnitConversionFactor('libra', 'g'), 453.592);
  assert.equal(elaboration.computeUnitConversionFactor('ml', 'ml'), 1);
  assert.equal(elaboration.computeUnitConversionFactor('ud.', 'ud.'), 1);
  assert.equal(elaboration.computeUnitConversionFactor('ml', 'kg'), null);
  assert.equal(elaboration.computeUnitConversionFactor('ud.', 'kg'), null);
});

test('elaboration.computeUnitRecipeCost calcula coste unitario con factor de conversión y rendimiento', () => {
  const unitCost = elaboration.computeUnitRecipeCost(
    [
      { cantidadInventario: 0.5, ingredientePrecioCosto: 200 }, // 100 CUP
      { cantidadInventario: 2, ingredientePrecioCosto: 50 } // 100 CUP
    ],
    4 // rinde 4 unidades
  );
  assert.equal(unitCost, 50);
});

test('elaboration.consumeElaboratedItemInTx descuenta exclusivamente del Inventario de Elaboración (sin tocar inventario físico products)', async () => {
  const elabIngredients = new Map([
    [
      'ing-harina',
      {
        id: 'ing-harina',
        codigo: 'INS-01',
        nombre: 'Harina de trigo',
        unidad_medida: 'kg',
        stock: 10,
        precio_costo: 100
      }
    ]
  ]);
  const elabProducts = new Map([
    [
      'elab-pizza',
      {
        id: 'elab-pizza',
        codigo: 'ELAB-01',
        nombre: 'Pizza napolitana',
        unidad_medida: 'ud.',
        modo_produccion: 'bajo_demanda',
        rendimiento_receta: 1,
        precio_venta: 600,
        coste_produccion: 25,
        stock: 0,
        stock_minimo: 0,
        requiere_cocina: true,
        disponible_tpv: true,
        disponible_restaurante: true,
        activo: true,
        version: 1
      }
    ]
  ]);

  let physicalTableTouched = false;
  const elabMovs = [];

  const fakeClient = {
    query: async (rawSql, params = []) => {
      const sql = String(rawSql).trim();
      if (/\bFROM\s+products\b|\bUPDATE\s+products\b|inventory_movements/i.test(sql)) {
        physicalTableTouched = true;
        throw new Error(`No debe tocar inventario físico: ${sql}`);
      }
      if (sql.startsWith('SELECT * FROM elaborated_products WHERE id = $1')) {
        const row = elabProducts.get(params[0]);
        return row ? { rowCount: 1, rows: [row] } : { rowCount: 0, rows: [] };
      }
      if (sql.includes('FROM elaboration_recipe_items ri')) {
        const h = elabIngredients.get('ing-harina');
        return {
          rowCount: 1,
          rows: [
            {
              id: 'ri-1',
              elaborated_product_id: 'elab-pizza',
              ingredient_id: 'ing-harina',
              ing_nombre: h.nombre,
              ing_codigo: h.codigo,
              ing_unidad_medida: h.unidad_medida,
              ing_stock: h.stock,
              ing_precio_costo: h.precio_costo,
              cantidad: 250,
              unidad_medida: 'g',
              factor_conversion: 0.001,
              notas: ''
            }
          ]
        };
      }
      if (sql.startsWith('SELECT * FROM elaboration_ingredients WHERE id = ANY($1::text[])')) {
        const rows = (params[0] || []).map((id) => elabIngredients.get(id)).filter(Boolean);
        return { rowCount: rows.length, rows };
      }
      if (sql.startsWith('UPDATE elaboration_ingredients SET stock = $1')) {
        const row = elabIngredients.get(params[2]);
        row.stock = params[0];
        return { rowCount: 1, rows: [row] };
      }
      if (sql.startsWith('INSERT INTO elaboration_ingredient_movements')) {
        const rec = {
          id: params[0],
          fecha: params[1],
          ingredient_id: params[2],
          ingrediente_nombre: params[3],
          tipo: params[4],
          cantidad: params[5],
          stock_anterior: params[6],
          stock_nuevo: params[7],
          coste_unitario: params[8],
          referencia: params[9],
          motivo: params[10],
          usuario_id: params[11],
          usuario_nombre: params[12]
        };
        elabMovs.push(rec);
        return { rowCount: 1, rows: [rec] };
      }
      throw new Error(`SQL no manejado en prueba: ${sql}`);
    }
  };

  // 2 pizzas * 250g * 0.001 = 0.5 kg de harina descontados SOLO de elaboration_ingredients
  const res = await elaboration.consumeElaboratedItemInTx(fakeClient, {
    elaboratedProductId: 'elab-pizza',
    cantidad: 2,
    reference: 'CMD-0001',
    config: { allowNegativeStock: false }
  });
  assert.equal(physicalTableTouched, false);
  assert.equal(elabIngredients.get('ing-harina').stock, 9.5);
  assert.equal(elabMovs.length, 1);
  assert.equal(elabMovs[0].tipo, 'consumo_venta');
  assert.equal(elabMovs[0].cantidad, -0.5);
  assert.equal(res.costeUnitario, 25);

  // Reversión al anular -> restaura 0.5 kg en elaboration_ingredients sin tocar products
  await elaboration.revertConsumedItemInTx(fakeClient, {
    itemType: 'elaborated',
    elaboratedProductId: 'elab-pizza',
    cantidad: 2,
    reference: 'CTA-0001',
    reason: 'Anulación de prueba'
  });
  assert.equal(physicalTableTouched, false);
  assert.equal(elabIngredients.get('ing-harina').stock, 10);
  assert.equal(elabMovs.length, 2);
  assert.equal(elabMovs[1].tipo, 'devolucion');
  assert.equal(elabMovs[1].cantidad, 0.5);
});

test('permisos HTTP: Camarero no puede cobrar, Cocinero accede solo a KDS, Almacenero a Inv. Elaboración y /productions ya no existe', async (t) => {
  t.mock.method(storage, 'initDatabase', async () => ({
    migrationResult: { applied: [] },
    jsonMigrationResult: { skipped: true }
  }));

  const waiter = {
    id: 'u-waiter',
    nombre: 'Carlos',
    apellido: 'Salón',
    correo: 'camarero@local',
    usuario: 'camarero',
    rol: 'Camarero',
    activo: true
  };
  const cook = {
    id: 'u-cook',
    nombre: 'Marta',
    apellido: 'Cocina',
    correo: 'cocina@local',
    usuario: 'cocinero',
    rol: 'Cocinero',
    activo: true
  };
  const storekeeper = {
    id: 'u-stock',
    nombre: 'Pedro',
    apellido: 'Almacén',
    correo: 'almacen@local',
    usuario: 'almacenero',
    rol: 'Almacenero',
    activo: true
  };

  t.mock.method(storage, 'authenticateUser', async (u) =>
    u === 'camarero' ? waiter : u === 'almacenero' ? storekeeper : cook
  );
  t.mock.method(storage, 'getUserById', async (id) =>
    id === waiter.id ? waiter : id === storekeeper.id ? storekeeper : cook
  );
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
    currencySymbol: 'CUP'
  }));
  t.mock.method(elaboration, 'getElaborationCategories', async () => [
    { id: 'ec-1', nombre: 'Carnes', imagen: '' }
  ]);
  t.mock.method(elaboration, 'getRecipeCategories', async () => [
    { id: 'rc-1', nombre: 'Pizzas', imagen: '' }
  ]);
  t.mock.method(elaboration, 'getSoldElaboratedProducts', async () => []);
  t.mock.method(elaboration, 'getElaborationIngredients', async () => []);
  t.mock.method(elaboration, 'getElaborationMovements', async () => [
    {
      id: 'em-1',
      fecha: '2026-12-14T15:00:00.000Z',
      ingredienteNombre: 'Harina de trigo',
      tipo: 'entrada',
      cantidad: 10,
      stockAnterior: 0,
      stockNuevo: 10,
      referencia: 'INS-01',
      motivo: 'Stock inicial'
    }
  ]);
  t.mock.method(restaurant, 'getKitchenOrders', async () => []);

  const server = createServer({ healthCheckIntervalMs: 0 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const wLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'camarero', contrasena: 'x' })
    });
    assert.equal(wLogin.status, 200);
    const wCookie = (wLogin.headers.get('set-cookie') || '').split(';')[0];

    const wCheckout = await fetch(`${baseUrl}/api/restaurant/accounts/acc-1/checkout`, {
      method: 'POST',
      headers: { Cookie: wCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ metodoPago: 'efectivo', efectivoRecibido: 500 })
    });
    assert.equal(wCheckout.status, 403);

    const cLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'cocinero', contrasena: 'x' })
    });
    assert.equal(cLogin.status, 200);
    const cCookie = (cLogin.headers.get('set-cookie') || '').split(';')[0];

    const cKds = await fetch(`${baseUrl}/api/kds/orders`, { headers: { Cookie: cCookie } });
    assert.equal(cKds.status, 200);

    const cIngDenied = await fetch(`${baseUrl}/api/elaboration/ingredients`, {
      headers: { Cookie: cCookie }
    });
    assert.equal(cIngDenied.status, 403);

    const cProdDenied = await fetch(`${baseUrl}/api/elaboration/products`, {
      headers: { Cookie: cCookie }
    });
    assert.equal(cProdDenied.status, 403);

    const aLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'almacenero', contrasena: 'x' })
    });
    assert.equal(aLogin.status, 200);
    const aCookie = (aLogin.headers.get('set-cookie') || '').split(';')[0];

    const aIng = await fetch(`${baseUrl}/api/elaboration/ingredients`, {
      headers: { Cookie: aCookie }
    });
    assert.equal(aIng.status, 200);

    const aPdf = await fetch(`${baseUrl}/api/elaboration/movements/pdf`, {
      headers: { Cookie: aCookie }
    });
    assert.equal(aPdf.status, 200);
    assert.equal(aPdf.headers.get('content-type'), 'application/pdf');
    const pdfBuf = Buffer.from(await aPdf.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');

    const aBatchRemoved = await fetch(`${baseUrl}/api/elaboration/productions`, {
      headers: { Cookie: aCookie }
    });
    assert.equal(aBatchRemoved.status, 403);
  } finally {
    await shutdownServer(server);
  }
});

test('restaurant.checkoutTableAccount rechaza rol Camarero y rol Administrador antes de tocar base de datos', async () => {
  await assert.rejects(
    () =>
      restaurant.checkoutTableAccount(
        'acc-1',
        { metodoPago: 'efectivo', efectivoRecibido: 100 },
        { id: 'u-1', rol: 'Camarero', usuario: 'camarero' },
        async () => {}
      ),
    (err) => err.statusCode === 403
  );
  await assert.rejects(
    () =>
      restaurant.checkoutTableAccount(
        'acc-1',
        { metodoPago: 'efectivo', efectivoRecibido: 100 },
        { id: 'u-admin', rol: 'Administrador', usuario: 'admin' },
        async () => {}
      ),
    (err) => err.statusCode === 403
  );
});

test('rol Bartender accede a Bar (KDS) y no puede cobrar cuentas ni modificar comandas de Cocina', async (t) => {
  t.mock.method(storage, 'initDatabase', async () => ({
    migrationResult: { applied: [] },
    jsonMigrationResult: { skipped: true }
  }));

  const bartender = {
    id: 'u-bartender',
    nombre: 'Luis',
    apellido: 'Barra',
    correo: 'bartender@local',
    usuario: 'bartender',
    rol: 'Bartender',
    activo: true
  };

  t.mock.method(storage, 'authenticateUser', async () => bartender);
  t.mock.method(storage, 'getUserById', async () => bartender);
  t.mock.method(storage, 'getShiftState', async () => ({
    activeShift: null,
    history: [],
    requests: [],
    pendingRequests: [],
    closeRequests: [],
    pendingCloseRequests: []
  }));
  t.mock.method(restaurant, 'getKitchenOrders', async ({ station } = {}) =>
    station === 'bar'
      ? [{ id: 'k-bar-1', numeroComanda: 'BAR-0001', destinoKds: 'bar', estado: 'pendiente', items: [] }]
      : []
  );
  t.mock.method(restaurant, 'updateKitchenOrderStatus', async (orderId, estado, user) => {
    if (orderId === 'k-cocina-1' && user?.rol === 'Bartender') {
      const err = new Error('Solo el Cocinero o un Administrador puede gestionar comandas de Cocina (KDS).');
      err.statusCode = 403;
      throw err;
    }
    return { id: orderId, accountId: 'acc-1', destinoKds: 'bar', estado, items: [] };
  });

  const server = createServer({ healthCheckIntervalMs: 0 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'bartender', contrasena: 'x' })
    });
    assert.equal(login.status, 200);
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];

    const barOrders = await fetch(`${baseUrl}/api/kds/orders?station=bar`, {
      headers: { Cookie: cookie }
    });
    assert.equal(barOrders.status, 200);
    const list = await barOrders.json();
    assert.equal(list.length, 1);
    assert.equal(list[0].destinoKds, 'bar');

    const okBarPatch = await fetch(`${baseUrl}/api/kds/orders/k-bar-1/status`, {
      method: 'PATCH',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado: 'en_preparacion' })
    });
    assert.equal(okBarPatch.status, 200);

    const denyKitchenPatch = await fetch(`${baseUrl}/api/kds/orders/k-cocina-1/status`, {
      method: 'PATCH',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado: 'en_preparacion' })
    });
    assert.equal(denyKitchenPatch.status, 403);

    const denyCheckout = await fetch(`${baseUrl}/api/restaurant/accounts/acc-1/checkout`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ metodoPago: 'efectivo', efectivoRecibido: 500 })
    });
    assert.equal(denyCheckout.status, 403);

    const denyElab = await fetch(`${baseUrl}/api/elaboration/products`, {
      headers: { Cookie: cookie }
    });
    assert.equal(denyElab.status, 403);
  } finally {
    await shutdownServer(server);
  }
});

test('sendAccountToKitchen enruta automáticamente productos de Bar a Bar (KDS) y de Cocina a Cocina (KDS)', async (t) => {
  const insertedOrders = [];
  const insertedItems = [];

  t.mock.method(elaboration, 'consumeElaboratedItemInTx', async () => ({
    costeUnitario: 50
  }));

  t.mock.method(db, 'withTransaction', async (fn) => {
    const fakeClient = {
      query: async (rawSql, params = []) => {
        const sql = String(rawSql).trim();
        if (sql.includes('FROM table_accounts acc') && sql.includes('FOR UPDATE OF acc')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'acc-mix-1',
                numero_cuenta: 'CTA-0001',
                table_id: 'tbl-1',
                mesa_nombre: 'Mesa 1',
                area_nombre: 'Salón',
                etiqueta: 'Principal',
                estado: 'abierta',
                total: 900,
                version: 1,
                abierta_en: '2026-12-14T19:00:00.000Z'
              }
            ]
          };
        }
        if (sql.includes('FROM table_account_items') && sql.includes("estado_envio = 'borrador'")) {
          return {
            rowCount: 2,
            rows: [
              {
                id: 'it-cocina',
                account_id: 'acc-mix-1',
                item_type: 'elaborated',
                elaborated_product_id: 'elab-pizza',
                producto_nombre: 'Pizza Margarita',
                precio_unitario: 600,
                precio_costo: 100,
                cantidad: 1,
                subtotal: 600,
                observaciones: '',
                requiere_cocina: true,
                destino_kds: 'cocina',
                estado_envio: 'borrador',
                stock_consumido: false
              },
              {
                id: 'it-bar',
                account_id: 'acc-mix-1',
                item_type: 'elaborated',
                elaborated_product_id: 'elab-mojito',
                producto_nombre: 'Mojito Cubano',
                precio_unitario: 300,
                precio_costo: 50,
                cantidad: 2,
                subtotal: 600,
                observaciones: 'Poco hielo',
                requiere_cocina: true,
                destino_kds: 'bar',
                estado_envio: 'borrador',
                stock_consumido: false
              }
            ]
          };
        }
        if (sql.startsWith('INSERT INTO config')) return { rowCount: 0, rows: [] };
        if (sql.startsWith('SELECT * FROM config WHERE id = 1')) {
          return {
            rowCount: 1,
            rows: [{ id: 1, allow_negative_stock: false, next_kitchen_order_number: 10 }]
          };
        }
        if (sql.startsWith('UPDATE table_account_items')) return { rowCount: 1, rows: [] };
        if (sql.startsWith('INSERT INTO kitchen_orders')) {
          const row = {
            id: params[0],
            numero_comanda: params[1],
            account_id: params[2],
            table_id: params[3],
            mesa_nombre: params[4],
            area_nombre: params[5],
            destino_kds: params[6],
            estado: 'pendiente',
            enviado_por_id: params[7],
            enviado_por: params[8],
            notas: params[9],
            enviado_en: '2026-12-14T19:01:00.000Z'
          };
          insertedOrders.push(row);
          return { rowCount: 1, rows: [row] };
        }
        if (sql.startsWith('INSERT INTO kitchen_order_items')) {
          const row = {
            id: params[0],
            kitchen_order_id: params[1],
            account_item_id: params[2],
            producto_nombre: params[3],
            cantidad: params[4],
            observaciones: params[5],
            estado: 'pendiente'
          };
          insertedItems.push(row);
          return { rowCount: 1, rows: [row] };
        }
        if (sql.startsWith('INSERT INTO table_account_events')) return { rowCount: 1, rows: [] };
        if (sql.startsWith('UPDATE config SET next_kitchen_order_number')) {
          return { rowCount: 1, rows: [] };
        }
        // getAccountDetails queries at end
        if (sql.includes('FROM table_accounts acc') && sql.includes('WHERE acc.id = $1')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'acc-mix-1',
                numero_cuenta: 'CTA-0001',
                table_id: 'tbl-1',
                mesa_nombre: 'Mesa 1',
                area_nombre: 'Salón',
                etiqueta: 'Principal',
                estado: 'abierta',
                total: 1200,
                version: 1
              }
            ]
          };
        }
        if (sql.includes('FROM table_account_items WHERE account_id = $1')) {
          return { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM kitchen_orders WHERE account_id = $1')) {
          return { rowCount: insertedOrders.length, rows: insertedOrders };
        }
        if (sql.includes('FROM kitchen_order_items WHERE kitchen_order_id = ANY')) {
          return { rowCount: insertedItems.length, rows: insertedItems };
        }
        if (sql.includes('FROM table_account_events WHERE account_id = $1')) {
          return { rowCount: 0, rows: [] };
        }
        throw new Error(`SQL inesperado en prueba: ${sql}`);
      }
    };
    return fn(fakeClient);
  });

  const result = await restaurant.sendAccountToKitchen(
    'acc-mix-1',
    { includeAllDrafts: false, station: 'auto' },
    { id: 'u-cam', nombre: 'Ana', apellido: 'Salón', rol: 'Camarero' }
  );

  assert.equal(result.kitchenOrders.length, 2);
  const cocinaOrder = result.kitchenOrders.find((o) => o.destinoKds === 'cocina');
  const barOrder = result.kitchenOrders.find((o) => o.destinoKds === 'bar');
  assert.ok(cocinaOrder);
  assert.ok(barOrder);
  assert.equal(cocinaOrder.numeroComanda, 'CMD-0010');
  assert.equal(barOrder.numeroComanda, 'BAR-0011');
  assert.deepEqual(
    cocinaOrder.items.map((i) => i.productoNombre),
    ['Pizza Margarita']
  );
  assert.deepEqual(
    barOrder.items.map((i) => i.productoNombre),
    ['Mojito Cubano']
  );
});

test('rol Cajera puede ver mesas y cuentas pero no abrir cuentas adicionales ni editar consumos', async (t) => {
  t.mock.method(storage, 'initDatabase', async () => ({
    migrationResult: { applied: [] },
    jsonMigrationResult: { skipped: true }
  }));

  const cashier = {
    id: 'u-cashier',
    nombre: 'Rosa',
    apellido: 'Caja',
    correo: 'cajera@local',
    usuario: 'cajera',
    rol: 'Cajera',
    activo: true
  };

  t.mock.method(storage, 'authenticateUser', async () => cashier);
  t.mock.method(storage, 'getUserById', async () => cashier);
  t.mock.method(storage, 'getShiftState', async () => ({
    activeShift: null,
    history: [],
    requests: [],
    pendingRequests: [],
    closeRequests: [],
    pendingCloseRequests: []
  }));
  t.mock.method(restaurant, 'getRestaurantOverview', async () => ({ areas: [], tables: [] }));
  t.mock.method(restaurant, 'getAccountDetails', async () => ({
    id: 'acc-2',
    numeroCuenta: 'CTA-0002',
    mesaNombre: 'Mesa 2',
    items: [],
    total: 0
  }));

  const server = createServer({ healthCheckIntervalMs: 0 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'cajera', contrasena: 'x' })
    });
    assert.equal(login.status, 200);
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];

    const ov = await fetch(`${baseUrl}/api/restaurant/overview`, { headers: { Cookie: cookie } });
    assert.equal(ov.status, 200);

    const detail = await fetch(`${baseUrl}/api/restaurant/accounts/acc-2`, {
      headers: { Cookie: cookie }
    });
    assert.equal(detail.status, 200);

    const denyOpen = await fetch(`${baseUrl}/api/restaurant/tables/tbl-1/open`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ comensales: 2, etiqueta: 'Cuenta 2' })
    });
    assert.equal(denyOpen.status, 403);

    const denyAddItem = await fetch(`${baseUrl}/api/restaurant/accounts/acc-2/items`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemType: 'physical', productId: 'p-1', cantidad: 1 })
    });
    assert.equal(denyAddItem.status, 403);
  } finally {
    await shutdownServer(server);
  }
});

test('restaurant.checkoutTableAccount bloquea a Cajera si la cuenta no tiene solicitud de cobro (pendiente_cobro)', async (t) => {
  t.mock.method(db, 'withTransaction', async (fn) => {
    const fakeClient = {
      query: async (rawSql) => {
        const sql = String(rawSql).trim();
        if (sql.includes('FROM table_accounts acc')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'acc-open-1',
                numero_cuenta: 'CTA-0002',
                table_id: 'tbl-2',
                mesa_nombre: 'Mesa 2',
                area_nombre: 'Salón',
                etiqueta: 'Principal',
                estado: 'abierta',
                total: 500,
                version: 1
              }
            ]
          };
        }
        if (sql.includes('FROM shifts WHERE fecha_fin IS NULL')) {
          return {
            rowCount: 1,
            rows: [{ id: 'sh-1', user_id: 'u-cashier', nombre_completo: 'Rosa Caja' }]
          };
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }
    };
    return fn(fakeClient);
  });

  await assert.rejects(
    () =>
      restaurant.checkoutTableAccount(
        'acc-open-1',
        { metodoPago: 'efectivo', efectivoRecibido: 500 },
        { id: 'u-cashier', rol: 'Cajera', usuario: 'cajera' },
        async () => {}
      ),
    (err) => err.statusCode === 409 && err.code === 'BILL_REQUEST_REQUIRED'
  );
});

test('restaurant.openTableAccount bloquea abrir mesa si no hay un turno abierto en caja', async (t) => {
  t.mock.method(db, 'withTransaction', async (fn) => {
    const fakeClient = {
      query: async (rawSql) => {
        const sql = String(rawSql).trim();
        if (sql.includes('FROM shifts WHERE fecha_fin IS NULL')) {
          return { rowCount: 0, rows: [] };
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }
    };
    return fn(fakeClient);
  });

  await assert.rejects(
    () =>
      restaurant.openTableAccount(
        'tbl-1',
        { comensales: 2, etiqueta: 'Principal' },
        { id: 'u-waiter', rol: 'Camarero', usuario: 'camarero' }
      ),
    (err) => err.statusCode === 409 && err.code === 'SHIFT_REQUIRED'
  );
});

test('restaurant.reopenTableAccount permite a Cajera reabrir mesa pendiente y bloquea a Camarero', async (t) => {
  let estadoActual = 'pendiente_cobro';
  let tableStatusUpdated = null;

  t.mock.method(db, 'withTransaction', async (fn) => {
    const fakeClient = {
      query: async (rawSql, params = []) => {
        const sql = String(rawSql).trim();
        if (sql.includes('SELECT * FROM table_accounts WHERE id = $1 FOR UPDATE')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'acc-p1',
                numero_cuenta: 'CTA-0010',
                table_id: 'tbl-1',
                mesa_nombre: 'Mesa 1',
                area_nombre: 'Salón',
                etiqueta: 'Principal',
                comensales: 2,
                estado: estadoActual,
                total: '300.00',
                version: 1
              }
            ]
          };
        }
        if (sql.includes("UPDATE table_accounts SET estado = 'abierta'")) {
          estadoActual = 'abierta';
          return { rowCount: 1, rows: [] };
        }
        if (sql.includes('SELECT estado FROM table_accounts')) {
          return { rowCount: 1, rows: [{ estado: estadoActual }] };
        }
        if (sql.includes('UPDATE restaurant_tables SET estado = $1')) {
          tableStatusUpdated = params[0];
          return { rowCount: 1, rows: [] };
        }
        if (sql.includes('INSERT INTO table_account_events')) {
          return { rowCount: 1, rows: [] };
        }
        if (sql.includes('FROM table_accounts acc') && sql.includes('WHERE acc.id = $1')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'acc-p1',
                numero_cuenta: 'CTA-0010',
                table_id: 'tbl-1',
                mesa_nombre: 'Mesa 1',
                area_nombre: 'Salón',
                etiqueta: 'Principal',
                comensales: 2,
                estado: estadoActual,
                total: '300.00',
                version: 2
              }
            ]
          };
        }
        if (sql.includes('FROM table_account_items')) return { rowCount: 0, rows: [] };
        if (sql.includes('FROM kitchen_orders')) return { rowCount: 0, rows: [] };
        if (sql.includes('FROM table_account_events')) return { rowCount: 0, rows: [] };
        throw new Error(`SQL inesperado: ${sql}`);
      }
    };
    return fn(fakeClient);
  });

  await assert.rejects(
    () =>
      restaurant.reopenTableAccount('acc-p1', { id: 'u-waiter', rol: 'Camarero', usuario: 'camarero' }),
    (err) => err.statusCode === 403
  );

  const reopened = await restaurant.reopenTableAccount('acc-p1', {
    id: 'u-cashier',
    rol: 'Cajera',
    usuario: 'cajera'
  });
  assert.equal(reopened.estado, 'abierta');
  assert.equal(tableStatusUpdated, 'ocupada');

  // Reabrir de nuevo cuando ya está abierta devuelve 409
  await assert.rejects(
    () =>
      restaurant.reopenTableAccount('acc-p1', { id: 'u-cashier', rol: 'Cajera', usuario: 'cajera' }),
    (err) => err.statusCode === 409
  );
});

test('sendAccountToKitchen rechaza enviar artículos físicos del inventario a elaboración (KDS)', async (t) => {
  t.mock.method(db, 'withTransaction', async (fn) => {
    const fakeClient = {
      query: async (rawSql) => {
        const sql = String(rawSql).trim();
        if (sql.includes('FROM table_accounts acc') && sql.includes('FOR UPDATE OF acc')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'acc-phys-1',
                numero_cuenta: 'CTA-0020',
                table_id: 'tbl-1',
                mesa_nombre: 'Mesa 1',
                area_nombre: 'Salón',
                etiqueta: 'Principal',
                estado: 'abierta',
                total: 150,
                version: 1
              }
            ]
          };
        }
        if (sql.includes('FROM table_account_items') && sql.includes("estado_envio = 'borrador'")) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'it-phys-1',
                account_id: 'acc-phys-1',
                item_type: 'physical',
                product_id: 'prod-agua',
                elaborated_product_id: null,
                producto_nombre: 'Agua Mineral',
                precio_unitario: 150,
                precio_costo: 60,
                cantidad: 1,
                subtotal: 150,
                observaciones: '',
                requiere_cocina: false,
                destino_kds: 'bar',
                estado_envio: 'borrador',
                stock_consumido: false
              }
            ]
          };
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }
    };
    return fn(fakeClient);
  });

  await assert.rejects(
    () =>
      restaurant.sendAccountToKitchen(
        'acc-phys-1',
        { includeAllDrafts: true, station: 'auto' },
        { id: 'u-waiter', rol: 'Camarero', usuario: 'camarero' }
      ),
    (err) => err.statusCode === 400 && /artículos físicos/i.test(err.message)
  );
});

test('markAccountItemDelivered entrega artículo físico, descuenta stock y bloquea editar o quitar por Camarero', async (t) => {
  let estadoEnvio = 'borrador';
  let stockConsumido = false;
  let deductedItems = null;

  t.mock.method(storage, 'deductStockInTransaction', async (_client, items) => {
    deductedItems = items;
    return [];
  });

  t.mock.method(db, 'withTransaction', async (fn) => {
    const fakeClient = {
      query: async (rawSql, params = []) => {
        const sql = String(rawSql).trim();
        if (sql.includes('FROM table_accounts acc') && sql.includes('FOR UPDATE OF acc')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'acc-del-1',
                numero_cuenta: 'CTA-0030',
                table_id: 'tbl-1',
                mesa_nombre: 'Mesa 3',
                area_nombre: 'Salón',
                etiqueta: 'Principal',
                estado: 'abierta',
                total: 200,
                version: 1
              }
            ]
          };
        }
        if (sql.includes('SELECT * FROM table_accounts WHERE id = $1 FOR UPDATE')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'acc-del-1',
                numero_cuenta: 'CTA-0030',
                table_id: 'tbl-1',
                estado: 'abierta',
                total: 200,
                version: 1
              }
            ]
          };
        }
        if (sql.includes('FROM table_account_items WHERE id = $1 AND account_id = $2 FOR UPDATE')) {
          const isKds = params[0] === 'it-kds-1';
          return {
            rowCount: 1,
            rows: [
              {
                id: params[0],
                account_id: 'acc-del-1',
                item_type: isKds ? 'elaborated' : 'physical',
                product_id: isKds ? null : 'prod-cerveza',
                elaborated_product_id: isKds ? 'elab-pizza' : null,
                producto_nombre: isKds ? 'Pizza' : 'Cerveza',
                precio_unitario: 200,
                precio_costo: 90,
                cantidad: 2,
                subtotal: 400,
                observaciones: '',
                requiere_cocina: isKds,
                destino_kds: isKds ? 'cocina' : 'bar',
                estado_envio: estadoEnvio,
                stock_consumido: stockConsumido
              }
            ]
          };
        }
        if (sql.startsWith('INSERT INTO config')) return { rowCount: 0, rows: [] };
        if (sql.startsWith('SELECT * FROM config WHERE id = 1')) {
          return { rowCount: 1, rows: [{ id: 1, allow_negative_stock: false }] };
        }
        if (sql.startsWith('UPDATE table_account_items')) {
          estadoEnvio = 'enviado';
          stockConsumido = true;
          return { rowCount: 1, rows: [] };
        }
        if (sql.startsWith('INSERT INTO table_account_events')) return { rowCount: 1, rows: [] };
        if (sql.includes('FROM table_accounts acc') && sql.includes('WHERE acc.id = $1')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'acc-del-1',
                numero_cuenta: 'CTA-0030',
                table_id: 'tbl-1',
                mesa_nombre: 'Mesa 3',
                area_nombre: 'Salón',
                etiqueta: 'Principal',
                estado: 'abierta',
                total: 400,
                version: 1
              }
            ]
          };
        }
        if (sql.includes('FROM table_account_items')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'it-phys-1',
                account_id: 'acc-del-1',
                item_type: 'physical',
                product_id: 'prod-cerveza',
                producto_nombre: 'Cerveza',
                precio_unitario: 200,
                precio_costo: 90,
                cantidad: 2,
                subtotal: 400,
                observaciones: '',
                requiere_cocina: false,
                destino_kds: 'bar',
                estado_envio: estadoEnvio,
                stock_consumido: stockConsumido
              }
            ]
          };
        }
        if (sql.includes('FROM kitchen_orders')) return { rowCount: 0, rows: [] };
        if (sql.includes('FROM table_account_events')) return { rowCount: 0, rows: [] };
        throw new Error(`SQL inesperado: ${sql}`);
      }
    };
    return fn(fakeClient);
  });

  const waiter = { id: 'u-waiter', rol: 'Camarero', usuario: 'camarero' };

  // Producto de Cocina/Bar KDS no puede marcarse entregado sin enviarse a elaboración
  await assert.rejects(
    () => restaurant.markAccountItemDelivered('acc-del-1', 'it-kds-1', waiter),
    (err) => err.statusCode === 409
  );

  // Artículo físico directo sí se entrega, descuenta stock y pasa a estado 'enviado' (bloqueado)
  const delivered = await restaurant.markAccountItemDelivered('acc-del-1', 'it-phys-1', waiter);
  assert.equal(delivered.items[0].estadoEnvio, 'enviado');
  assert.equal(delivered.items[0].stockConsumido, true);
  assert.equal(deductedItems.length, 1);
  assert.equal(deductedItems[0].id, 'prod-cerveza');
  assert.equal(deductedItems[0].cantidad, 2);

  // Ya entregado: Camarero no puede sumar/restar ni quitar
  await assert.rejects(
    () => restaurant.updateAccountItem('acc-del-1', 'it-phys-1', { cantidad: 3 }, waiter),
    (err) => err.statusCode === 409
  );
  await assert.rejects(
    () => restaurant.removeAccountItem('acc-del-1', 'it-phys-1', {}, waiter),
    (err) => err.statusCode === 403
  );
});

test('addItemToAccount suma cantidad al mismo producto en borrador sin duplicar fila y crea nueva fila si ya fue entregado', async (t) => {
  const rows = [];

  t.mock.method(db, 'withTransaction', async (fn) => {
    const fakeClient = {
      query: async (rawSql, params = []) => {
        const sql = String(rawSql).trim();
        if (sql.includes('SELECT * FROM table_accounts WHERE id = $1 FOR UPDATE')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'acc-merge-1',
                numero_cuenta: 'CTA-0040',
                table_id: 'tbl-1',
                estado: 'abierta',
                total: 0,
                version: 1
              }
            ]
          };
        }
        if (sql.includes('SELECT * FROM products WHERE id = $1')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'prod-agua',
                producto: 'Agua',
                precio: '100.00',
                precio_costo: '40.00',
                activo: true
              }
            ]
          };
        }
        if (sql.includes("AND estado_envio = 'borrador'") && sql.includes('COALESCE(observaciones')) {
          const match = rows.find(
            (r) =>
              r.estado_envio === 'borrador' &&
              r.item_type === params[1] &&
              r.product_id === params[3] &&
              (r.observaciones || '') === params[4]
          );
          return match ? { rowCount: 1, rows: [match] } : { rowCount: 0, rows: [] };
        }
        if (sql.startsWith('INSERT INTO table_account_items')) {
          rows.push({
            id: params[0],
            account_id: params[1],
            item_type: params[2],
            product_id: params[3],
            elaborated_product_id: params[4],
            producto_nombre: params[5],
            precio_unitario: params[6],
            precio_costo: params[7],
            cantidad: params[8],
            subtotal: params[9],
            observaciones: params[10],
            requiere_cocina: params[11],
            destino_kds: params[12],
            estado_envio: 'borrador',
            stock_consumido: false
          });
          return { rowCount: 1, rows: [] };
        }
        if (sql.startsWith('UPDATE table_account_items')) {
          const target = rows.find((r) => r.id === params[2]);
          if (target) {
            target.cantidad = params[0];
            target.subtotal = params[1];
          }
          return { rowCount: 1, rows: [] };
        }
        if (sql.includes('SELECT COALESCE(SUM(subtotal), 0)')) {
          const sum = rows.reduce((s, r) => s + Number(r.subtotal || 0), 0);
          return { rowCount: 1, rows: [{ total: sum }] };
        }
        if (sql.startsWith('UPDATE table_accounts SET total =')) {
          return { rowCount: 1, rows: [] };
        }
        if (sql.includes('FROM table_accounts acc') && sql.includes('WHERE acc.id = $1')) {
          const sum = rows.reduce((s, r) => s + Number(r.subtotal || 0), 0);
          return {
            rowCount: 1,
            rows: [
              {
                id: 'acc-merge-1',
                numero_cuenta: 'CTA-0040',
                table_id: 'tbl-1',
                mesa_nombre: 'Mesa 4',
                area_nombre: 'Salón',
                etiqueta: 'Principal',
                estado: 'abierta',
                total: sum,
                version: 1
              }
            ]
          };
        }
        if (sql.includes('FROM table_account_items')) {
          return { rowCount: rows.length, rows };
        }
        if (sql.includes('FROM kitchen_orders')) return { rowCount: 0, rows: [] };
        if (sql.includes('FROM table_account_events')) return { rowCount: 0, rows: [] };
        throw new Error(`SQL inesperado: ${sql}`);
      }
    };
    return fn(fakeClient);
  });

  const waiter = { id: 'u-waiter', rol: 'Camarero', usuario: 'camarero' };

  const afterFirst = await restaurant.addItemToAccount(
    'acc-merge-1',
    { itemType: 'physical', productId: 'prod-agua', cantidad: 1 },
    waiter
  );
  assert.equal(afterFirst.items.length, 1);
  assert.equal(afterFirst.items[0].cantidad, 1);

  // Al añadir el mismo producto sin entregar todavía -> suma a 2 en la misma fila
  const afterSecond = await restaurant.addItemToAccount(
    'acc-merge-1',
    { itemType: 'physical', productId: 'prod-agua', cantidad: 1 },
    waiter
  );
  assert.equal(afterSecond.items.length, 1);
  assert.equal(afterSecond.items[0].cantidad, 2);
  assert.equal(afterSecond.items[0].subtotal, 200);

  // Si esa fila ya fue entregada -> al añadir de nuevo sí crea una nueva fila abajo
  rows[0].estado_envio = 'enviado';
  const afterDelivered = await restaurant.addItemToAccount(
    'acc-merge-1',
    { itemType: 'physical', productId: 'prod-agua', cantidad: 1 },
    waiter
  );
  assert.equal(afterDelivered.items.length, 2);
  assert.equal(afterDelivered.items[0].cantidad, 2);
  assert.equal(afterDelivered.items[1].cantidad, 1);
});

test('elaboration.createElaborationIngredient y updateElaborationIngredient rechazan nombres de insumo duplicados', async (t) => {
  const store = [];

  t.mock.method(db, 'withTransaction', async (fn) => {
    const fakeClient = {
      query: async (rawSql, params = []) => {
        const sql = String(rawSql).trim();
        if (sql.includes('pg_advisory_xact_lock')) {
          return { rowCount: 1, rows: [{}] };
        }
        if (sql.includes('FROM elaboration_ingredients WHERE LOWER(BTRIM(nombre)) = LOWER($1) AND id <> $2')) {
          const needle = String(params[0] || '').trim().toLowerCase();
          const match = store.find((r) => r.nombre.trim().toLowerCase() === needle && r.id !== params[1]);
          return match ? { rowCount: 1, rows: [match] } : { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM elaboration_ingredients WHERE LOWER(BTRIM(nombre)) = LOWER($1)')) {
          const needle = String(params[0] || '').trim().toLowerCase();
          const match = store.find((r) => r.nombre.trim().toLowerCase() === needle);
          return match ? { rowCount: 1, rows: [match] } : { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM elaboration_ingredients WHERE LOWER(codigo) = LOWER($1) AND id <> $2')) {
          const needle = String(params[0] || '').toLowerCase();
          const match = store.find((r) => r.codigo.toLowerCase() === needle && r.id !== params[1]);
          return match ? { rowCount: 1, rows: [match] } : { rowCount: 0, rows: [] };
        }
        if (sql.includes('FROM elaboration_ingredients WHERE LOWER(codigo) = LOWER($1)')) {
          const needle = String(params[0] || '').toLowerCase();
          const match = store.find((r) => r.codigo.toLowerCase() === needle);
          return match ? { rowCount: 1, rows: [match] } : { rowCount: 0, rows: [] };
        }
        if (sql.startsWith('INSERT INTO elaboration_ingredients')) {
          const row = {
            id: params[0],
            codigo: params[1],
            nombre: params[2],
            categoria: params[3],
            unidad_medida: params[4],
            precio_costo: params[5],
            stock: params[6],
            stock_minimo: params[7],
            activo: params[8],
            version: 1,
            creado_en: params[9],
            actualizado_en: params[9]
          };
          store.push(row);
          return { rowCount: 1, rows: [row] };
        }
        if (sql.startsWith('SELECT * FROM elaboration_ingredients WHERE id = $1 FOR UPDATE')) {
          const match = store.find((r) => r.id === params[0]);
          return match ? { rowCount: 1, rows: [match] } : { rowCount: 0, rows: [] };
        }
        if (sql.startsWith('UPDATE elaboration_ingredients')) {
          const target = store.find((r) => r.id === params[7]);
          target.codigo = params[0];
          target.nombre = params[1];
          target.categoria = params[2];
          target.unidad_medida = params[3];
          target.precio_costo = params[4];
          target.stock_minimo = params[5];
          target.activo = params[6];
          target.version += 1;
          return { rowCount: 1, rows: [target] };
        }
        if (sql.includes('FROM elaboration_recipe_items')) {
          return { rowCount: 0, rows: [] };
        }
        throw new Error(`SQL no esperado en prueba de insumos: ${sql}`);
      }
    };
    return fn(fakeClient);
  });

  const admin = { id: 'u-admin', nombre: 'Admin', apellido: '', usuario: 'admin', rol: 'Administrador' };

  const created = await elaboration.createElaborationIngredient(
    { nombre: 'Harina de Trigo', codigo: 'INS-H1', unidadMedida: 'kg', precioCosto: 120 },
    admin
  );
  assert.equal(created.nombre, 'Harina de Trigo');

  // Intentar insertar otro insumo con el mismo nombre (distintas mayúsculas / espacios) -> 409
  await assert.rejects(
    () =>
      elaboration.createElaborationIngredient(
        { nombre: '  harina de trigo  ', codigo: 'INS-H2', unidadMedida: 'kg', precioCosto: 130 },
        admin
      ),
    (err) => err.statusCode === 409 && /Ya existe un insumo de elaboración llamado/i.test(err.message)
  );
  assert.equal(store.length, 1);

  // Crear un segundo insumo distinto sí funciona
  const second = await elaboration.createElaborationIngredient(
    { nombre: 'Azúcar Refino', codigo: 'INS-A1', unidadMedida: 'kg', precioCosto: 95 },
    admin
  );
  assert.equal(store.length, 2);

  // Editar el mismo insumo manteniendo su nombre -> permitido
  const updatedSameName = await elaboration.updateElaborationIngredient(second.id, {
    nombre: 'Azúcar Refino',
    precioCosto: 105
  });
  assert.equal(updatedSameName.precioCosto, 105);

  // Intentar renombrar el segundo insumo al nombre del primero -> 409
  await assert.rejects(
    () => elaboration.updateElaborationIngredient(second.id, { nombre: 'harina de trigo' }),
    (err) => err.statusCode === 409 && /Ya existe otro insumo de elaboración llamado/i.test(err.message)
  );
});

test('storage.executeSaleTransaction con enviarAElaborar envía elaborados a Cocina y Bar (KDS) sin cuenta de mesa, ignora físicos y respeta idempotencia', async (t) => {
  const fs = require('node:fs');
  const crypto = require('node:crypto');

  let nextTicketNumber = 40;
  let nextKitchenOrderNumber = 10;
  const sales = [];
  const saleItems = [];
  const insertedOrders = [];
  const insertedOrderItems = [];
  const createdPdfPaths = [];

  t.after(() => {
    for (const p of createdPdfPaths) {
      try {
        if (p && fs.existsSync(p)) fs.unlinkSync(p);
      } catch (_e) {}
    }
  });

  const activeShift = {
    id: 'shift-direct-1',
    user_id: 'u-cashier',
    nombre_completo: 'Lucía Caja',
    rol: 'Cajera',
    fecha_inicio: '2026-12-16T08:00:00.000Z',
    fecha_fin: null,
    dinero_inicial: 500,
    ventas_count: 0,
    total_vendido: 0
  };

  let consumeCalls = 0;
  t.mock.method(elaboration, 'consumeElaboratedItemInTx', async () => {
    consumeCalls += 1;
    return { consumed: [] };
  });

  t.mock.method(db, 'withTransaction', async (fn) => {
    const client = {
      query: async (rawSql, params = []) => {
        const sql = String(rawSql).trim();
        if (sql.startsWith('SELECT pg_advisory_xact_lock')) return { rowCount: 0, rows: [] };
        if (sql.startsWith('SELECT * FROM sales WHERE client_request_id = $1')) {
          const found = sales.find((s) => s.client_request_id === params[0]);
          return { rowCount: found ? 1 : 0, rows: found ? [found] : [] };
        }
        if (sql.startsWith('SELECT * FROM sale_items WHERE sale_id = $1')) {
          const rows = saleItems.filter((it) => it.sale_id === params[0]);
          return { rowCount: rows.length, rows };
        }
        if (sql.startsWith('SELECT * FROM shifts WHERE fecha_fin IS NULL')) {
          return { rowCount: 1, rows: [activeShift] };
        }
        if (sql.startsWith('INSERT INTO config')) return { rowCount: 0, rows: [] };
        if (sql.startsWith('SELECT * FROM config WHERE id = 1')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 1,
                business_name: 'La Guajira',
                subtitle: 'TPV Local',
                currency_symbol: 'CUP',
                currency_position: 'after',
                ticket_format: 'ticket80',
                ticket_footer: 'Gracias',
                next_ticket_number: nextTicketNumber,
                next_kitchen_order_number: nextKitchenOrderNumber,
                allow_negative_stock: false
              }
            ]
          };
        }
        if (sql.startsWith('SELECT * FROM products WHERE id = ANY($1::text[])')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'prod-water',
                producto: 'Agua Natural',
                controlar_stock: true,
                stock: 20,
                stock_minimo: 2,
                precio_costo: 40
              }
            ]
          };
        }
        if (sql.startsWith('UPDATE products SET stock = $1')) return { rowCount: 1, rows: [] };
        if (sql.startsWith('INSERT INTO inventory_movements')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: params[0],
                fecha: params[1],
                producto_id: params[2],
                producto: params[3],
                tipo: params[4],
                cantidad: params[5],
                stock_anterior: params[6],
                stock_nuevo: params[7],
                referencia: params[8],
                motivo: params[9]
              }
            ]
          };
        }
        if (sql.startsWith('INSERT INTO sales')) {
          const row = {
            id: params[0],
            numero_ticket: params[1],
            fecha: params[2],
            total: params[3],
            metodo_pago: params[4],
            efectivo_recibido: params[5],
            cambio: params[6],
            notas: params[7],
            vendedor: params[8],
            turno_id: params[9],
            client_request_id: params[10],
            pdf_archivo: params[11],
            pdf_url: params[12],
            pdf_path: params[13],
            es_cierre_reconteo: params[14],
            es_reconteo_inventario: params[15],
            origen: params[16],
            table_account_id: params[17],
            mesa_nombre: params[18],
            area_nombre: params[19]
          };
          sales.push(row);
          return { rowCount: 1, rows: [row] };
        }
        if (sql.startsWith('INSERT INTO sale_items')) {
          saleItems.push({
            sale_id: params[0],
            item_order: params[1],
            product_id: params[2],
            producto: params[3],
            descripcion: params[4],
            precio: params[5],
            cantidad: params[6],
            subtotal: params[7],
            item_type: params[8],
            elaborated_product_id: params[9]
          });
          return { rowCount: 1, rows: [] };
        }
        if (sql.startsWith('UPDATE config SET next_ticket_number = $1')) {
          nextTicketNumber = params[0];
          return { rowCount: 1, rows: [] };
        }
        if (sql.startsWith('SELECT id, destino_kds FROM elaborated_products WHERE id = ANY')) {
          return {
            rowCount: 2,
            rows: [
              { id: 'elab-cafe', destino_kds: 'bar' },
              { id: 'elab-pan', destino_kds: 'cocina' }
            ]
          };
        }
        if (sql.startsWith('INSERT INTO kitchen_orders')) {
          const row = {
            id: params[0],
            numero_comanda: params[1],
            account_id: null,
            table_id: null,
            sale_id: params[2],
            origen: 'tpv',
            mesa_nombre: params[3],
            area_nombre: params[4],
            destino_kds: params[5],
            estado: 'pendiente',
            enviado_por_id: params[6],
            enviado_por: params[7],
            notas: params[8],
            enviado_en: '2026-12-16T10:00:00.000Z'
          };
          insertedOrders.push(row);
          return { rowCount: 1, rows: [row] };
        }
        if (sql.startsWith('INSERT INTO kitchen_order_items')) {
          const row = {
            id: params[0],
            kitchen_order_id: params[1],
            account_item_id: null,
            producto_nombre: params[2],
            cantidad: params[3],
            observaciones: params[4],
            estado: 'pendiente'
          };
          insertedOrderItems.push(row);
          return { rowCount: 1, rows: [row] };
        }
        if (sql.startsWith('UPDATE config SET next_kitchen_order_number = $1')) {
          nextKitchenOrderNumber = params[0];
          return { rowCount: 1, rows: [] };
        }
        if (sql.includes('FROM kitchen_orders') && sql.includes('WHERE sale_id = $1')) {
          const rows = insertedOrders.filter((o) => o.sale_id === params[0]);
          return { rowCount: rows.length, rows };
        }
        if (sql.startsWith('UPDATE shifts SET ventas_count = $1')) {
          activeShift.ventas_count = params[0];
          activeShift.total_vendido = params[1];
          return { rowCount: 1, rows: [activeShift] };
        }
        return { rowCount: 0, rows: [] };
      }
    };
    return fn(client);
  });

  const fakePdf = async (sale, _cfg, outPath) => {
    fs.mkdirSync(require('node:path').dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `%PDF-1.4\n% ${sale.numeroTicket}\n`);
    createdPdfPaths.push(outPath);
  };

  const cashierUser = {
    id: 'u-cashier',
    nombre: 'Lucía',
    apellido: 'Caja',
    usuario: 'cajera',
    rol: 'Cajera'
  };

  const reqId1 = crypto.randomUUID();
  const payloadWithElab = {
    items: [
      {
        id: null,
        itemType: 'elaborated',
        elaboratedProductId: 'elab-cafe',
        producto: 'Café Espresso',
        descripcion: '',
        precio: 120,
        cantidad: 2,
        subtotal: 240
      },
      {
        id: null,
        itemType: 'elaborated',
        elaboratedProductId: 'elab-pan',
        producto: 'Sándwich Cubano',
        descripcion: '',
        precio: 350,
        cantidad: 1,
        subtotal: 350
      },
      {
        id: 'prod-water',
        itemType: 'physical',
        elaboratedProductId: null,
        producto: 'Agua Natural',
        descripcion: '',
        precio: 100,
        cantidad: 1,
        subtotal: 100
      }
    ],
    metodoPago: 'efectivo',
    efectivoRecibido: 700,
    cambio: 10,
    notas: 'Sin azúcar el café',
    enviarAElaborar: true,
    clientRequestId: reqId1,
    currentUser: cashierUser
  };

  const res1 = await storage.executeSaleTransaction(payloadWithElab, fakePdf);
  assert.equal(res1.kitchenOrders.length, 2);
  const cocinaOrder = res1.kitchenOrders.find((o) => o.destinoKds === 'cocina');
  const barOrder = res1.kitchenOrders.find((o) => o.destinoKds === 'bar');
  assert.ok(cocinaOrder);
  assert.ok(barOrder);
  assert.equal(cocinaOrder.numeroComanda, 'CMD-0010');
  assert.equal(barOrder.numeroComanda, 'BAR-0011');
  assert.equal(cocinaOrder.mesaNombre, 'Caja / Para elaborar');
  assert.equal(barOrder.mesaNombre, 'Barra / Caja');
  assert.equal(cocinaOrder.accountId, null);
  assert.equal(barOrder.accountId, null);
  assert.equal(cocinaOrder.origen, 'tpv');
  assert.equal(cocinaOrder.items.length, 1);
  assert.equal(cocinaOrder.items[0].productoNombre, 'Sándwich Cubano');
  assert.equal(barOrder.items.length, 1);
  assert.equal(barOrder.items[0].productoNombre, 'Café Espresso');
  assert.equal(barOrder.items[0].cantidad, 2);
  assert.equal(insertedOrderItems.length, 2);
  assert.equal(nextKitchenOrderNumber, 12);
  assert.equal(consumeCalls, 2);

  // Reintento idempotente: no duplica venta ni comandas ni consumo
  const replay = await storage.executeSaleTransaction(payloadWithElab, fakePdf);
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.kitchenOrders.length, 2);
  assert.equal(insertedOrders.length, 2);
  assert.equal(consumeCalls, 2);

  // Venta con enviarAElaborar = false no envía comanda al KDS
  const resNoKds = await storage.executeSaleTransaction(
    {
      ...payloadWithElab,
      enviarAElaborar: false,
      clientRequestId: crypto.randomUUID()
    },
    fakePdf
  );
  assert.equal(resNoKds.kitchenOrders.length, 0);
  assert.equal(insertedOrders.length, 2);
});

test('POST /api/sales con enviarAElaborar transmite el flag al almacenamiento y emite kds:changed en SSE', async (t) => {
  t.mock.method(storage, 'initDatabase', async () => ({
    migrationResult: { applied: [] },
    jsonMigrationResult: { skipped: true }
  }));

  const cashier = {
    id: 'u-cashier-sse',
    nombre: 'Ana',
    apellido: 'Barra',
    correo: 'ana@local',
    usuario: 'ana',
    rol: 'Cajera',
    activo: true
  };

  t.mock.method(storage, 'authenticateUser', async () => cashier);
  t.mock.method(storage, 'getUserById', async () => cashier);
  t.mock.method(storage, 'getShiftState', async () => ({
    activeShift: { id: 'sh-1', userId: cashier.id, nombreCompleto: 'Ana Barra' },
    history: [],
    requests: [],
    pendingRequests: [],
    closeRequests: [],
    pendingCloseRequests: []
  }));
  t.mock.method(storage, 'getConfig', async () => ({
    businessName: 'La Guajira',
    currencySymbol: 'CUP'
  }));

  let capturedSalePayload = null;
  t.mock.method(storage, 'executeSaleTransaction', async (payload) => {
    capturedSalePayload = payload;
    return {
      sale: { id: 'sale-direct-1', numeroTicket: 'T-0099', total: 150 },
      pdfUrl: '/tickets/ticket-0099.pdf',
      pdfPath: '/tmp/ticket-0099.pdf',
      activeShift: { id: 'sh-1', userId: cashier.id },
      kitchenOrders: [
        {
          id: 'ko-bar-99',
          numeroComanda: 'BAR-0015',
          destinoKds: 'bar',
          estado: 'pendiente'
        }
      ]
    };
  });

  const server = createServer({ healthCheckIntervalMs: 0 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const sseAbort = new AbortController();

  try {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'ana', password: '123' })
    });
    assert.equal(login.status, 200);
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];

    const sseRes = await fetch(`${baseUrl}/api/events`, {
      headers: { Cookie: cookie },
      signal: sseAbort.signal
    });
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    let sseBuffer = '';

    const saleRes = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        items: [
          {
            id: 'elab:cafe-1',
            itemType: 'elaborated',
            elaboratedProductId: 'cafe-1',
            destinoKds: 'bar',
            producto: 'Café Cortadito',
            precio: 150,
            cantidad: 1
          }
        ],
        metodoPago: 'efectivo',
        efectivoRecibido: 200,
        enviarAElaborar: true,
        notas: 'En barra'
      })
    });
    assert.equal(saleRes.status, 201);
    const body = await saleRes.json();
    assert.equal(capturedSalePayload?.enviarAElaborar, true);
    assert.equal(capturedSalePayload?.items?.[0]?.destinoKds, 'bar');
    assert.equal(body.kitchenOrders?.length, 1);
    assert.equal(body.kitchenOrders[0].numeroComanda, 'BAR-0015');

    const deadline = Date.now() + 2000;
    while (!sseBuffer.includes('event: kds:changed') && Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      sseBuffer += decoder.decode(value, { stream: true });
    }
    sseAbort.abort();
    assert.match(sseBuffer, /event: kds:changed/);
    assert.match(sseBuffer, /BAR-0015|ko-bar-99/);
  } finally {
    sseAbort.abort();
    await shutdownServer(server);
  }
});

test('cuando KDS marca una comanda como listo, SSE notifica a la Cajera y GET /api/kds/orders expone enviadoPorId y origen', async (t) => {
  t.mock.method(storage, 'initDatabase', async () => ({
    migrationResult: { applied: [] },
    jsonMigrationResult: { skipped: true }
  }));

  const cashier = {
    id: 'u-cashier-ready',
    nombre: 'Lucía',
    apellido: 'Caja',
    correo: 'lucia@local',
    usuario: 'lucia',
    rol: 'Cajera',
    activo: true
  };
  const bartender = {
    id: 'u-bartender-ready',
    nombre: 'Raúl',
    apellido: 'Bar',
    correo: 'raul@local',
    usuario: 'raul',
    rol: 'Bartender',
    activo: true
  };

  t.mock.method(storage, 'authenticateUser', async (u) =>
    u === 'lucia' ? cashier : bartender
  );
  t.mock.method(storage, 'getUserById', async (id) =>
    id === cashier.id ? cashier : bartender
  );
  t.mock.method(storage, 'getShiftState', async () => ({
    activeShift: { id: 'sh-ready-1', userId: cashier.id, nombreCompleto: 'Lucía Caja' },
    history: [],
    requests: [],
    pendingRequests: [],
    closeRequests: [],
    pendingCloseRequests: []
  }));
  t.mock.method(storage, 'getConfig', async () => ({
    businessName: 'La Guajira',
    currencySymbol: 'CUP'
  }));

  const kdsOrdersStore = [
    {
      id: 'ko-cashier-1',
      numeroComanda: 'BAR-0021',
      accountId: null,
      tableId: null,
      saleId: 'sale-tpv-21',
      origen: 'tpv',
      mesaNombre: 'Barra / Caja',
      areaNombre: 'Ticket T-0021',
      destinoKds: 'bar',
      estado: 'pendiente',
      enviadoPorId: cashier.id,
      enviadoPor: 'Lucía Caja',
      notas: '',
      items: [
        {
          id: 'koi-1',
          kitchenOrderId: 'ko-cashier-1',
          productoNombre: 'Café Espresso',
          cantidad: 1,
          estado: 'pendiente'
        }
      ]
    },
    {
      id: 'ko-waiter-2',
      numeroComanda: 'BAR-0022',
      accountId: 'acc-9',
      tableId: 'tbl-9',
      saleId: null,
      origen: 'mesa',
      mesaNombre: 'Mesa 9',
      areaNombre: 'Salón',
      destinoKds: 'bar',
      estado: 'listo',
      enviadoPorId: 'u-waiter-other',
      enviadoPor: 'Carlos Salón',
      notas: '',
      items: []
    }
  ];

  t.mock.method(restaurant, 'updateKitchenOrderStatus', async (orderId, estado) => {
    const found = kdsOrdersStore.find((o) => o.id === orderId);
    if (!found) return null;
    found.estado = estado;
    found.items = found.items.map((it) => ({ ...it, estado }));
    return found;
  });
  t.mock.method(restaurant, 'getKitchenOrders', async () => kdsOrdersStore);

  const server = createServer({ healthCheckIntervalMs: 0 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const sseAbort = new AbortController();

  try {
    const cashierLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'lucia', password: '123' })
    });
    assert.equal(cashierLogin.status, 200);
    const cashierCookie = (cashierLogin.headers.get('set-cookie') || '').split(';')[0];

    const bartenderLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'raul', password: '123' })
    });
    assert.equal(bartenderLogin.status, 200);
    const bartenderCookie = (bartenderLogin.headers.get('set-cookie') || '').split(';')[0];

    const sseRes = await fetch(`${baseUrl}/api/events`, {
      headers: { Cookie: cashierCookie },
      signal: sseAbort.signal
    });
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    let sseBuffer = '';

    const patchRes = await fetch(`${baseUrl}/api/kds/orders/ko-cashier-1/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: bartenderCookie },
      body: JSON.stringify({ estado: 'listo' })
    });
    assert.equal(patchRes.status, 200);

    const deadline = Date.now() + 2000;
    while (!sseBuffer.includes('event: kds:changed') && Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      sseBuffer += decoder.decode(value, { stream: true });
    }
    sseAbort.abort();
    assert.match(sseBuffer, /event: kds:changed/);
    assert.match(sseBuffer, /status-updated/);
    assert.match(sseBuffer, /ko-cashier-1/);

    const kdsRes = await fetch(`${baseUrl}/api/kds/orders`, {
      headers: { Cookie: cashierCookie }
    });
    assert.equal(kdsRes.status, 200);
    const orders = await kdsRes.json();
    const ownReady = orders.find((o) => o.id === 'ko-cashier-1');
    const otherReady = orders.find((o) => o.id === 'ko-waiter-2');
    assert.equal(ownReady?.estado, 'listo');
    assert.equal(ownReady?.enviadoPorId, cashier.id);
    assert.equal(ownReady?.origen, 'tpv');
    assert.equal(otherReady?.enviadoPorId, 'u-waiter-other');
  } finally {
    sseAbort.abort();
    await shutdownServer(server);
  }
});

test('restaurant.confirmKitchenOrderWaiterDelivery mantiene la comanda pendiente para la mesera hasta que ella marque entregado', async (t) => {
  const waiter = { id: 'w-del-1', nombre: 'María', apellido: 'Salón', rol: 'Camarero' };
  const cook = { id: 'c-del-1', nombre: 'Juan', apellido: 'Cocina', rol: 'Cocinero' };

  await assert.rejects(
    () => restaurant.confirmKitchenOrderWaiterDelivery('ko-1', cook),
    (err) => err.statusCode === 403
  );

  let currentOrder = {
    id: 'ko-del-1',
    numero_comanda: 'CMD-0100',
    account_id: 'acc-100',
    table_id: 'tbl-100',
    sale_id: null,
    origen: 'mesa',
    mesa_nombre: 'Mesa 4',
    area_nombre: 'Salón',
    destino_kds: 'cocina',
    estado: 'en_preparacion',
    enviado_por_id: waiter.id,
    enviado_por: 'María Salón',
    notas: '',
    enviado_en: '2026-12-16T12:00:00.000Z',
    iniciado_en: '2026-12-16T12:01:00.000Z',
    listo_en: null,
    entregado_en: null,
    entregado_mesera: false,
    entregado_mesera_en: null,
    entregado_mesera_por_id: '',
    entregado_mesera_por: ''
  };

  t.mock.method(db, 'withTransaction', async (fn) => {
    const client = {
      query: async (rawSql, params = []) => {
        const sql = String(rawSql).trim();
        if (sql.startsWith('SELECT * FROM kitchen_orders WHERE id = $1')) {
          return { rowCount: 1, rows: [{ ...currentOrder }] };
        }
        if (sql.startsWith('UPDATE kitchen_orders')) {
          currentOrder = {
            ...currentOrder,
            entregado_mesera: true,
            entregado_mesera_en: '2026-12-16T12:10:00.000Z',
            entregado_mesera_por_id: params[1],
            entregado_mesera_por: params[2],
            estado: 'entregado',
            entregado_en: currentOrder.entregado_en || '2026-12-16T12:10:00.000Z'
          };
          return { rowCount: 1, rows: [{ ...currentOrder }] };
        }
        if (sql.startsWith('SELECT * FROM kitchen_order_items WHERE kitchen_order_id = $1')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 'koi-del-1',
                kitchen_order_id: 'ko-del-1',
                account_item_id: 'ai-1',
                producto_nombre: 'Arroz con Pollo',
                cantidad: 1,
                observaciones: '',
                estado: currentOrder.estado
              }
            ]
          };
        }
        return { rowCount: 0, rows: [] };
      }
    };
    return fn(client);
  });

  // Mientras cocina sigue en preparación no permite confirmar entrega de mesera
  await assert.rejects(
    () => restaurant.confirmKitchenOrderWaiterDelivery('ko-del-1', waiter),
    (err) => err.statusCode === 409
  );

  // Cuando cocina/bar ya marcó como entregado en KDS, entregado_mesera sigue en false
  currentOrder.estado = 'entregado';
  currentOrder.entregado_en = '2026-12-16T12:08:00.000Z';

  const confirmed = await restaurant.confirmKitchenOrderWaiterDelivery('ko-del-1', waiter);
  assert.equal(confirmed.estado, 'entregado');
  assert.equal(confirmed.entregadoMesera, true);
  assert.equal(confirmed.entregadoMeseraPorId, waiter.id);
  assert.equal(confirmed.entregadoMeseraPor, 'María Salón');
});

test('POST /api/kds/orders/:id/waiter-deliver permite a Camarero y rechaza a Cocinero', async (t) => {
  t.mock.method(storage, 'initDatabase', async () => ({
    migrationResult: { applied: [] },
    jsonMigrationResult: { skipped: true }
  }));

  const waiter = {
    id: 'w-http-1',
    nombre: 'Sofía',
    apellido: 'Mesera',
    correo: 'sofia@local',
    usuario: 'sofia',
    rol: 'Camarero',
    activo: true
  };
  const cook = {
    id: 'c-http-1',
    nombre: 'Pedro',
    apellido: 'Cocina',
    correo: 'pedro@local',
    usuario: 'pedro',
    rol: 'Cocinero',
    activo: true
  };

  t.mock.method(storage, 'authenticateUser', async (u) => (u === 'sofia' ? waiter : cook));
  t.mock.method(storage, 'getUserById', async (id) => (id === waiter.id ? waiter : cook));
  t.mock.method(storage, 'getShiftState', async () => ({
    activeShift: null,
    history: [],
    requests: [],
    pendingRequests: [],
    closeRequests: [],
    pendingCloseRequests: []
  }));
  t.mock.method(storage, 'getConfig', async () => ({ businessName: 'La Guajira', currencySymbol: 'CUP' }));

  t.mock.method(restaurant, 'confirmKitchenOrderWaiterDelivery', async (orderId, user) => ({
    id: orderId,
    numeroComanda: 'CMD-0077',
    accountId: 'acc-77',
    estado: 'entregado',
    entregadoMesera: true,
    entregadoMeseraPorId: user.id
  }));

  const server = createServer({ healthCheckIntervalMs: 0 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const wLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'sofia', contrasena: '123' })
    });
    assert.equal(wLogin.status, 200);
    const wCookie = (wLogin.headers.get('set-cookie') || '').split(';')[0];

    const cLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'pedro', contrasena: '123' })
    });
    assert.equal(cLogin.status, 200);
    const cCookie = (cLogin.headers.get('set-cookie') || '').split(';')[0];

    const cookRes = await fetch(`${baseUrl}/api/kds/orders/ko-77/waiter-deliver`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cCookie },
      body: JSON.stringify({})
    });
    assert.equal(cookRes.status, 403);

    const waiterRes = await fetch(`${baseUrl}/api/kds/orders/ko-77/waiter-deliver`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: wCookie },
      body: JSON.stringify({})
    });
    assert.equal(waiterRes.status, 200);
    const body = await waiterRes.json();
    assert.equal(body.entregadoMesera, true);
    assert.equal(body.entregadoMeseraPorId, waiter.id);
  } finally {
    await shutdownServer(server);
  }
});

test('POST /api/sales registra cobro directo de Billar (servicio) en turno y ventas generales', async (t) => {
  t.mock.method(storage, 'initDatabase', async () => ({
    migrationResult: { applied: [] },
    jsonMigrationResult: { skipped: true }
  }));

  const cashier = {
    id: 'u-cashier-billiard',
    nombre: 'Carla',
    apellido: 'Caja',
    correo: 'carla@local',
    usuario: 'carla',
    rol: 'Cajera',
    activo: true
  };

  t.mock.method(storage, 'authenticateUser', async () => cashier);
  t.mock.method(storage, 'getUserById', async () => cashier);
  t.mock.method(storage, 'getShiftState', async () => ({
    activeShift: { id: 'sh-bill-1', userId: cashier.id, nombreCompleto: 'Carla Caja', ventasCount: 1, totalVendido: 200 },
    history: [],
    requests: [],
    pendingRequests: [],
    closeRequests: [],
    pendingCloseRequests: []
  }));
  t.mock.method(storage, 'getConfig', async () => ({ businessName: 'La Guajira', currencySymbol: 'CUP' }));

  let capturedPayload = null;
  t.mock.method(storage, 'executeSaleTransaction', async (payload) => {
    capturedPayload = payload;
    return {
      sale: {
        id: 'sale-bill-1',
        numeroTicket: 'T-0120',
        total: 300,
        turnoId: 'sh-bill-1',
        items: payload.items
      },
      pdfUrl: '/tickets/ticket-0120.pdf',
      pdfPath: '/tmp/ticket-0120.pdf',
      activeShift: {
        id: 'sh-bill-1',
        userId: cashier.id,
        ventasCount: 2,
        totalVendido: 500
      },
      kitchenOrders: []
    };
  });

  const server = createServer({ healthCheckIntervalMs: 0 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'carla', contrasena: '123' })
    });
    assert.equal(login.status, 200);
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];

    const saleRes = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        items: [
          {
            id: null,
            itemType: 'service',
            elaboratedProductId: null,
            producto: 'Renta Mesa de Billar',
            descripcion: 'Tiempo contratado: 2 h (08:15 - 10:15)',
            precio: 300,
            cantidad: 1
          }
        ],
        metodoPago: 'efectivo',
        efectivoRecibido: 500,
        notas: 'Renta Mesa de Billar',
        clientRequestId: 'billiard-req-1'
      })
    });
    assert.equal(saleRes.status, 201);
    const data = await saleRes.json();
    assert.equal(capturedPayload?.items?.[0]?.itemType, 'service');
    assert.equal(capturedPayload?.items?.[0]?.producto, 'Renta Mesa de Billar');
    assert.equal(data.sale.total, 300);
    assert.equal(data.activeShift.ventasCount, 2);
    assert.equal(data.activeShift.totalVendido, 500);
  } finally {
    await shutdownServer(server);
  }
});

test('storage.saveConfig guarda y recupera billiardHourlyRate correctamente', async (t) => {
  let row = {
    id: 1,
    business_name: 'La Guajira',
    subtitle: '',
    business_logo: '',
    tax_id: '',
    address: '',
    phone: '',
    currency_symbol: 'CUP',
    currency_position: 'after',
    ticket_format: 'ticket80',
    ticket_footer: '¡Gracias!',
    next_ticket_number: 1,
    allow_negative_stock: false,
    billiard_hourly_rate: 0
  };

  let capturedParams = null;
  t.mock.method(db, 'withTransaction', async (fn) => {
    const fakeClient = {
      query: async (rawSql, params = []) => {
        const sql = String(rawSql).trim();
        if (sql.startsWith('INSERT INTO config')) {
          return { rowCount: 1, rows: [] };
        }
        if (sql.startsWith('SELECT * FROM config WHERE id = 1 FOR UPDATE')) {
          return { rowCount: 1, rows: [row] };
        }
        if (sql.startsWith('UPDATE config SET')) {
          capturedParams = params;
          row = {
            ...row,
            business_name: params[0],
            subtitle: params[1],
            tax_id: params[2],
            address: params[3],
            phone: params[4],
            currency_symbol: params[5],
            currency_position: params[6],
            ticket_format: params[7],
            ticket_footer: params[8],
            next_ticket_number: params[9],
            allow_negative_stock: params[10],
            business_logo: params[11],
            billiard_hourly_rate: params[12]
          };
          return { rowCount: 1, rows: [row] };
        }
        throw new Error(`Unexpected SQL in test: ${sql}`);
      }
    };
    return fn(fakeClient);
  });

  const saved = await storage.saveConfig({ billiardHourlyRate: 250.556 });
  assert.equal(capturedParams[12], 250.56);
  assert.equal(saved.billiardHourlyRate, 250.56);

  const cleared = await storage.saveConfig({ billiardHourlyRate: 0 });
  assert.equal(capturedParams[12], 0);
  assert.equal(cleared.billiardHourlyRate, 0);
});

test('Administrador puede actualizar billiardHourlyRate vía PUT /api/config y Cajera lo recibe en /api/info', async (t) => {
  t.mock.method(storage, 'initDatabase', async () => ({
    migrationResult: { applied: [] },
    jsonMigrationResult: { skipped: true }
  }));

  const admin = {
    id: 'u-adm-bill',
    nombre: 'Ana',
    apellido: 'Admin',
    correo: 'admin@local',
    usuario: 'admin',
    rol: 'Administrador',
    activo: true
  };
  const cashier = {
    id: 'u-caj-bill',
    nombre: 'Carla',
    apellido: 'Caja',
    correo: 'carla@local',
    usuario: 'carla',
    rol: 'Cajera',
    activo: true
  };

  let currentConfig = {
    businessName: 'La Guajira',
    subtitle: '',
    businessLogo: '',
    taxId: '',
    address: '',
    phone: '',
    currencySymbol: 'CUP',
    currencyPosition: 'after',
    ticketFormat: 'ticket80',
    ticketFooter: '',
    nextTicketNumber: 1,
    allowNegativeStock: false,
    billiardHourlyRate: 0
  };

  t.mock.method(storage, 'authenticateUser', async (usuario) =>
    usuario === 'admin' ? admin : cashier
  );
  t.mock.method(storage, 'getUserById', async (id) => (id === admin.id ? admin : cashier));
  t.mock.method(storage, 'getShiftState', async () => ({
    activeShift: null,
    history: [],
    requests: [],
    pendingRequests: [],
    closeRequests: [],
    pendingCloseRequests: []
  }));
  t.mock.method(storage, 'getConfig', async () => currentConfig);
  t.mock.method(storage, 'saveConfig', async (patch) => {
    currentConfig = {
      ...currentConfig,
      ...patch,
      billiardHourlyRate: Number(patch.billiardHourlyRate) || 0
    };
    return currentConfig;
  });

  const server = createServer({ healthCheckIntervalMs: 0 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'admin', contrasena: '123' })
    });
    assert.equal(adminLogin.status, 200);
    const adminCookie = (adminLogin.headers.get('set-cookie') || '').split(';')[0];

    const putRes = await fetch(`${baseUrl}/api/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ billiardHourlyRate: 180 })
    });
    assert.equal(putRes.status, 200);
    const putData = await putRes.json();
    assert.equal(putData.billiardHourlyRate, 180);

    const cashierLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'carla', contrasena: '123' })
    });
    assert.equal(cashierLogin.status, 200);
    const cashierCookie = (cashierLogin.headers.get('set-cookie') || '').split(';')[0];

    const infoRes = await fetch(`${baseUrl}/api/info`, {
      headers: { Cookie: cashierCookie }
    });
    assert.equal(infoRes.status, 200);
    const infoData = await infoRes.json();
    assert.equal(infoData.config.billiardHourlyRate, 180);
  } finally {
    await shutdownServer(server);
  }
});

test('storage.executeSaleTransaction suma el cobro de Billar a sales y a shifts.total_vendido', async (t) => {
  const fs = require('node:fs');
  let insertedSaleParams = null;
  let insertedItemParams = null;
  let updatedShiftParams = null;
  let activeShiftRow = {
    id: 'shift-bill-tx-1',
    user_id: 'u-caj-bill-tx',
    usuario: 'carla',
    nombre_completo: 'Carla Caja',
    rol: 'Cajera',
    fecha_inicio: new Date().toISOString(),
    fecha_fin: null,
    fondo_inicial: 0,
    ventas_count: 2,
    total_vendido: 450,
    dinero_cierre: null,
    cerrado_por: '',
    notas: ''
  };

  t.mock.method(db, 'withTransaction', async (fn) => {
    const fakeClient = {
      query: async (rawSql, params = []) => {
        const sql = String(rawSql).trim();
        if (sql.startsWith('SELECT pg_advisory_xact_lock')) return { rowCount: 1, rows: [] };
        if (sql.includes('FROM sales WHERE client_request_id')) return { rowCount: 0, rows: [] };
        if (sql.startsWith('SELECT * FROM shifts WHERE fecha_fin IS NULL FOR UPDATE')) {
          return { rowCount: 1, rows: [activeShiftRow] };
        }
        if (sql.startsWith('INSERT INTO config')) return { rowCount: 1, rows: [] };
        if (sql.startsWith('SELECT * FROM config WHERE id = 1 FOR UPDATE')) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 1,
                business_name: 'La Guajira',
                currency_symbol: 'CUP',
                currency_position: 'after',
                ticket_format: 'ticket80',
                next_ticket_number: 77,
                allow_negative_stock: false,
                billiard_hourly_rate: 150
              }
            ]
          };
        }
        if (sql.startsWith('INSERT INTO sales')) {
          insertedSaleParams = params;
          return { rowCount: 1, rows: [] };
        }
        if (sql.startsWith('INSERT INTO sale_items')) {
          insertedItemParams = params;
          return { rowCount: 1, rows: [] };
        }
        if (sql.startsWith('UPDATE config SET next_ticket_number')) return { rowCount: 1, rows: [] };
        if (sql.startsWith('UPDATE shifts SET ventas_count = $1, total_vendido = $2')) {
          updatedShiftParams = params;
          activeShiftRow = {
            ...activeShiftRow,
            ventas_count: params[0],
            total_vendido: params[1]
          };
          return { rowCount: 1, rows: [activeShiftRow] };
        }
        throw new Error(`Unexpected SQL in billiard transaction test: ${sql}`);
      }
    };
    return fn(fakeClient);
  });

  const cashier = {
    id: 'u-caj-bill-tx',
    nombre: 'Carla',
    apellido: 'Caja',
    usuario: 'carla',
    rol: 'Cajera'
  };

  let createdPdfPath = null;
  const result = await storage.executeSaleTransaction(
    {
      items: [
        {
          id: null,
          itemType: 'service',
          elaboratedProductId: null,
          producto: 'Renta Mesa de Billar',
          descripcion: 'Tiempo contratado: 2 h · Carlos Pérez',
          precio: 300,
          cantidad: 1,
          subtotal: 300
        }
      ],
      metodoPago: 'efectivo',
      efectivoRecibido: 500,
      cambio: 200,
      notas: 'Billar · Carlos Pérez',
      currentUser: cashier,
      clientRequestId: 'bill-tx-req-1'
    },
    async (_sale, _cfg, pdfPath) => {
      createdPdfPath = pdfPath;
      fs.writeFileSync(pdfPath, 'PDF');
    }
  );

  try {
    assert.equal(insertedSaleParams[3], 300); // sales.total
    assert.equal(insertedSaleParams[5], 500); // sales.efectivo_recibido
    assert.equal(insertedSaleParams[6], 200); // sales.cambio
    assert.equal(insertedSaleParams[9], activeShiftRow.id); // sales.turno_id
    assert.equal(insertedItemParams[8], 'service'); // sale_items.item_type
    assert.equal(insertedItemParams[7], 300); // sale_items.subtotal
    assert.deepEqual(updatedShiftParams, [3, 750, activeShiftRow.id]);
    assert.equal(result.sale.total, 300);
    assert.equal(result.activeShift.ventasCount, 3);
    assert.equal(result.activeShift.totalVendido, 750);
  } finally {
    if (createdPdfPath && fs.existsSync(createdPdfPath)) {
      fs.unlinkSync(createdPdfPath);
    }
  }
});
