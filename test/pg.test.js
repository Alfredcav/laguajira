const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const {
  prepareIsolatedPgTestEnv,
  assertIsolatedPgTestEnv
} = require('./pg-test-guard');

prepareIsolatedPgTestEnv();

const schemaName = `test_pg_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tpv-pg-test-'));
process.env.TPV_DATA_DIR = tempDir;
process.env.PGSCHEMA = schemaName;
delete process.env.TPV_SKIP_JSON_MIGRATION;

const db = require('../lib/db');
const { runMigrations } = require('../lib/migrator');
const { migrateJsonToPostgres } = require('../lib/jsonMigrator');
const storage = require('../lib/storage');
const { generateSalePdf } = require('../lib/pdf');

let schemaCreated = false;

test.before(async () => {
  assertIsolatedPgTestEnv();
  await db.getPool().query(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`);
  schemaCreated = true;
});

test.after(async () => {
  try {
    if (schemaCreated) {
      await db.getPool().query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    }
  } catch {
    // Ignorar error de limpieza
  } finally {
    await db.closePool();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('PostgreSQL: migraciones versionadas, importación idempotente de JSON y transacciones de venta/inventario', async () => {
  storage.ensureDirs();

  // Sembrar JSON originales de ejemplo en tempDir (simulando datos/ reales)
  const catId = crypto.randomUUID();
  const prodId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const closedShiftId = crypto.randomUUID();
  const saleId = crypto.randomUUID();
  const movId = crypto.randomUUID();

  fs.writeFileSync(
    path.join(tempDir, 'config.json'),
    JSON.stringify({
      businessName: 'La Guajira PG Test',
      currencySymbol: 'CUP',
      nextTicketNumber: 10
    })
  );
  fs.writeFileSync(
    path.join(tempDir, 'categorias.json'),
    JSON.stringify([{ id: catId, nombre: 'Bebidas', creadoEn: '2026-12-10T10:00:00.000Z' }])
  );
  fs.writeFileSync(
    path.join(tempDir, 'productos.json'),
    JSON.stringify([
      {
        id: prodId,
        producto: 'Malta Hatuey',
        precio: 350,
        precioCosto: 210,
        categoria: 'Bebidas',
        controlarStock: true,
        stock: 12,
        stockMinimo: 3,
        unidad: 'ud.'
      }
    ])
  );
  fs.writeFileSync(
    path.join(tempDir, 'usuarios.json'),
    JSON.stringify([
      {
        id: userId,
        nombre: 'Admin',
        apellido: 'Test',
        correo: 'admin@test.cu',
        usuario: 'admintest',
        rol: 'Administrador',
        activo: true,
        contrasenaHash: '00112233445566778899aabbccddeeff:' + 'ab'.repeat(64)
      }
    ])
  );
  fs.writeFileSync(
    path.join(tempDir, 'turnos.json'),
    JSON.stringify({
      activeShift: null,
      history: [
        {
          id: closedShiftId,
          userId,
          usuario: 'admintest',
          nombreCompleto: 'Admin Test',
          rol: 'Administrador',
          fechaInicio: '2026-12-10T08:00:00.000Z',
          fechaFin: '2026-12-10T14:00:00.000Z',
          fondoInicial: 0,
          ventasCount: 1,
          totalVendido: 700
        }
      ]
    })
  );
  fs.writeFileSync(
    path.join(tempDir, 'ventas.json'),
    JSON.stringify([
      {
        id: saleId,
        numeroTicket: 'T-0009',
        fecha: '2026-12-10T12:00:00.000Z',
        items: [
          {
            id: prodId,
            producto: 'Malta Hatuey',
            descripcion: '',
            precio: 350,
            cantidad: 2,
            subtotal: 700
          }
        ],
        total: 700,
        metodoPago: 'efectivo',
        efectivoRecibido: 700,
        cambio: 0,
        notas: 'Venta histórica JSON',
        vendedor: 'Admin Test',
        turnoId: closedShiftId,
        pdfArchivo: 'ticket-0009.pdf',
        pdfUrl: '/tickets/ticket-0009.pdf'
      }
    ])
  );
  fs.writeFileSync(
    path.join(tempDir, 'movimientos_inventario.json'),
    JSON.stringify([
      {
        id: movId,
        fecha: '2026-12-10T12:00:00.000Z',
        productoId: prodId,
        producto: 'Malta Hatuey',
        tipo: 'venta',
        cantidad: -2,
        stockAnterior: 14,
        stockNuevo: 12,
        referencia: 'T-0009',
        motivo: 'Venta T-0009'
      }
    ])
  );

  // 1. Migraciones SQL versionadas + idempotencia
  const mig1 = await runMigrations();
  assert.ok(mig1.applied.includes('001_initial_schema.sql'));
  assert.ok(mig1.applied.includes('002_sales_idempotency.sql'));
  assert.ok(mig1.applied.includes('003_product_versioning.sql'));
  const mig2 = await runMigrations();
  assert.equal(mig2.applied.length, 0);

  // 2. Migración de JSON -> PostgreSQL (idempotente y conserva archivos JSON)
  const jsonMig1 = await migrateJsonToPostgres(tempDir);
  assert.equal(jsonMig1.skipped, false);
  assert.equal(jsonMig1.counts.products, 1);
  assert.equal(jsonMig1.counts.sales, 1);
  assert.equal(jsonMig1.counts.saleItems, 1);
  assert.equal(jsonMig1.counts.shifts, 1);

  const jsonMig2 = await migrateJsonToPostgres(tempDir, { force: true });
  assert.equal(jsonMig2.counts.products, 0);
  assert.equal(jsonMig2.counts.sales, 0);
  assert.equal(jsonMig2.counts.saleItems, 0);
  assert.equal(jsonMig2.counts.users, 0);

  // Archivos JSON originales intactos
  assert.ok(fs.existsSync(path.join(tempDir, 'productos.json')));
  assert.ok(fs.existsSync(path.join(tempDir, 'ventas.json')));

  const cfg = await storage.getConfig();
  assert.equal(cfg.businessName, 'La Guajira PG Test');
  assert.equal(cfg.nextTicketNumber, 10);

  const prods = await storage.getProducts();
  assert.equal(prods.length, 1);
  assert.equal(prods[0].precioCosto, 210);
  assert.equal(prods[0].stock, 12);
  assert.equal(prods[0].version, 1);

  // 3. Rollback transaccional si la venta excede el stock disponible
  const currentUser = await storage.getUserById(userId);
  await assert.rejects(
    () =>
      storage.executeSaleTransaction(
        {
          items: [
            {
              id: prodId,
              producto: 'Malta Hatuey',
              descripcion: '',
              precio: 350,
              cantidad: 50,
              subtotal: 17500
            }
          ],
          metodoPago: 'efectivo',
          efectivoRecibido: 17500,
          cambio: 0,
          notas: 'Debe hacer rollback',
          currentUser
        },
        generateSalePdf
      ),
    /Stock insuficiente/
  );

  // Verificar que ni stock ni nextTicketNumber ni sales cambiaron tras el rollback
  assert.equal((await storage.getProducts())[0].stock, 12);
  assert.equal((await storage.getConfig()).nextTicketNumber, 10);
  assert.equal((await storage.getSales()).length, 1);

  // 4. Transacción exitosa con clientRequestId + reintento secuencial y concurrente (sin duplicar venta ni inventario)
  const reqId1 = crypto.randomUUID();
  const saleOk = await storage.executeSaleTransaction(
    {
      items: [
        {
          id: prodId,
          producto: 'Malta Hatuey',
          descripcion: '',
          precio: 350,
          cantidad: 3,
          subtotal: 1050
        }
      ],
      metodoPago: 'efectivo',
      efectivoRecibido: 1100,
      cambio: 50,
      notas: 'Venta PG',
      clientRequestId: reqId1,
      currentUser
    },
    generateSalePdf
  );
  assert.equal(saleOk.sale.numeroTicket, 'T-0010');
  assert.equal(saleOk.sale.clientRequestId, reqId1);
  assert.equal((await storage.getProducts())[0].stock, 9);
  assert.equal((await storage.getConfig()).nextTicketNumber, 11);
  assert.equal((await storage.getSales()).length, 2);
  assert.equal((await storage.getInventoryMovements()).length, 2);

  // Reintento secuencial con el mismo clientRequestId
  const replaySeq = await storage.executeSaleTransaction(
    {
      items: [
        {
          id: prodId,
          producto: 'Malta Hatuey',
          descripcion: '',
          precio: 350,
          cantidad: 3,
          subtotal: 1050
        }
      ],
      metodoPago: 'efectivo',
      efectivoRecibido: 1100,
      cambio: 50,
      notas: 'Venta PG',
      clientRequestId: reqId1,
      currentUser
    },
    generateSalePdf
  );
  assert.equal(replaySeq.idempotentReplay, true);
  assert.equal(replaySeq.sale.id, saleOk.sale.id);
  assert.equal(replaySeq.sale.numeroTicket, saleOk.sale.numeroTicket);
  assert.equal((await storage.getProducts())[0].stock, 9);
  assert.equal((await storage.getSales()).length, 2);
  assert.equal((await storage.getInventoryMovements()).length, 2);

  // Dos solicitudes concurrentes con el mismo clientRequestId (doble clic / carrera de red)
  const reqId2 = crypto.randomUUID();
  const payloadConcurrent = {
    items: [
      {
        id: prodId,
        producto: 'Malta Hatuey',
        descripcion: '',
        precio: 350,
        cantidad: 2,
        subtotal: 700
      }
    ],
    metodoPago: 'efectivo',
    efectivoRecibido: 700,
    cambio: 0,
    notas: 'Venta concurrente',
    clientRequestId: reqId2,
    currentUser
  };
  const [concA, concB] = await Promise.all([
    storage.executeSaleTransaction(payloadConcurrent, generateSalePdf),
    storage.executeSaleTransaction(payloadConcurrent, generateSalePdf)
  ]);
  assert.equal(concA.sale.id, concB.sale.id);
  assert.equal(concA.sale.numeroTicket, concB.sale.numeroTicket);
  assert.equal([concA, concB].filter((r) => r.idempotentReplay).length, 1);
  assert.equal((await storage.getProducts())[0].stock, 7);
  assert.equal((await storage.getConfig()).nextTicketNumber, 12);
  assert.equal((await storage.getSales()).length, 3);
  assert.equal((await storage.getInventoryMovements()).length, 3);

  // 5. Editar producto nunca sobrescribe el stock actual tras una venta (secuencial y concurrente)
  await storage.adjustProductStock(prodId, {
    mode: 'ajuste',
    cantidad: 10,
    motivo: 'Reponer a 10 para prueba de edición'
  });
  assert.equal((await storage.getProducts())[0].stock, 10);

  await storage.executeSaleTransaction(
    {
      items: [
        {
          id: prodId,
          producto: 'Malta Hatuey',
          descripcion: '',
          precio: 350,
          cantidad: 3,
          subtotal: 1050
        }
      ],
      metodoPago: 'efectivo',
      efectivoRecibido: 1050,
      cambio: 0,
      notas: 'Venta de 3 antes de editar',
      clientRequestId: crypto.randomUUID(),
      currentUser
    },
    generateSalePdf
  );
  assert.equal((await storage.getProducts())[0].stock, 7);

  const editedAfterSale = await storage.updateProduct(prodId, {
    producto: 'Malta Hatuey Editada',
    descripcion: 'Botella 350 ml',
    precio: 400,
    categoria: 'Bebidas',
    stock: 10,
    version: 1
  });
  assert.equal(editedAfterSale.producto, 'Malta Hatuey Editada');
  assert.equal(editedAfterSale.precio, 400);
  assert.equal(editedAfterSale.version, 2);
  assert.equal(editedAfterSale.stock, 7);
  assert.equal((await storage.getProducts())[0].stock, 7);
  assert.equal((await storage.getInventoryMovements()).length, 5);

  // Escenario concurrente real: volver stock a 10 y ejecutar venta de 3 en paralelo con edición de precio
  await storage.adjustProductStock(prodId, {
    mode: 'ajuste',
    cantidad: 10,
    motivo: 'Reponer a 10 para carrera venta vs edición'
  });
  const [raceSaleRes, raceEditRes] = await Promise.all([
    storage.executeSaleTransaction(
      {
        items: [
          {
            id: prodId,
            producto: 'Malta Hatuey Editada',
            descripcion: 'Botella 350 ml',
            precio: 400,
            cantidad: 3,
            subtotal: 1200
          }
        ],
        metodoPago: 'efectivo',
        efectivoRecibido: 1200,
        cambio: 0,
        notas: 'Venta concurrente con edición',
        clientRequestId: crypto.randomUUID(),
        currentUser
      },
      generateSalePdf
    ),
    storage.updateProduct(prodId, {
      precio: 425,
      stock: 10,
      version: editedAfterSale.version
    })
  ]);
  assert.equal(raceSaleRes.sale.total, 1200);
  assert.equal(raceEditRes.precio, 425);
  assert.equal(raceEditRes.version, 3);
  const finalRaceProduct = (await storage.getProducts())[0];
  assert.equal(finalRaceProduct.precio, 425);
  assert.equal(finalRaceProduct.stock, 7);
  assert.equal(finalRaceProduct.version, 3);

  // 6. Concurrencia optimista en updateProduct (sin versión -> 400, versión desactualizada -> 409, carrera paralela -> 1 gana / 1 409)
  await assert.rejects(
    () => storage.updateProduct(prodId, { precio: 500 }),
    (err) => err.statusCode === 400 && err.code === 'PRODUCT_VERSION_REQUIRED'
  );

  await assert.rejects(
    () => storage.updateProduct(prodId, { producto: 'Sobrescritura', precio: 999, version: 1 }),
    (err) =>
      err.statusCode === 409 &&
      err.code === 'PRODUCT_VERSION_CONFLICT' &&
      err.currentProduct?.version === 3 &&
      err.currentProduct?.precio === 425
  );

  const parallelEdits = await Promise.allSettled([
    storage.updateProduct(prodId, { precio: 430, version: 3 }),
    storage.updateProduct(prodId, { precio: 440, version: 3 })
  ]);
  const fulfilled = parallelEdits.filter((r) => r.status === 'fulfilled');
  const rejected = parallelEdits.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.code, 'PRODUCT_VERSION_CONFLICT');
  assert.equal(rejected[0].reason.statusCode, 409);
  assert.equal(fulfilled[0].value.version, 4);
  assert.equal((await storage.getProducts())[0].stock, 7);
});

test('PostgreSQL real: recuperación de COMMIT incierto y limpieza de PDF huérfano sin duplicar ventas ni stock', async (t) => {
  const prods = await storage.getProducts();
  const prod = prods[0];
  await storage.adjustProductStock(prod.id, {
    mode: 'ajuste',
    cantidad: 10,
    motivo: 'Stock inicial prueba COMMIT incierto'
  });
  const currentUser = (await storage.getUsers())[0];

  const countBefore = (await storage.getSales()).length;
  const ticketsBefore = new Set(fs.readdirSync(storage.TICKETS_DIR));
  const pool = db.getPool();
  const origConnect = pool.connect.bind(pool);
  const wrappedClients = new Map();

  const wrapClientQuery = (client, interceptor) => {
    if (!wrappedClients.has(client)) {
      wrappedClients.set(client, client.query);
    }
    const origQuery = wrappedClients.get(client);
    client.query = (...args) => interceptor(client, origQuery, args);
    return client;
  };

  const restoreWrappedClients = () => {
    for (const [client, origQuery] of wrappedClients.entries()) {
      if (client.query !== origQuery) {
        client.query = origQuery;
      }
    }
    wrappedClients.clear();
  };

  // A. Simular corte TCP inmediatamente después de que PostgreSQL SÍ confirmó COMMIT
  let dropAfterRealCommit = true;
  const reqCommitted = crypto.randomUUID();
  let recovered;
  try {
    t.mock.method(pool, 'connect', async (...connectArgs) => {
      const client = await origConnect(...connectArgs);
      if (!dropAfterRealCommit) return client;
      return wrapClientQuery(client, (targetClient, origQuery, args) => {
        if (dropAfterRealCommit && String(args[0]).trim() === 'COMMIT') {
          dropAfterRealCommit = false;
          targetClient.query = origQuery;
          return Promise.resolve(origQuery.apply(targetClient, args)).then(() => {
            throw Object.assign(new Error('Connection terminated unexpectedly'), { code: 'ECONNRESET' });
          });
        }
        return origQuery.apply(targetClient, args);
      });
    });

    recovered = await storage.executeSaleTransaction(
      {
        items: [
          {
            id: prod.id,
            producto: prod.producto,
            descripcion: prod.descripcion,
            precio: prod.precio,
            cantidad: 3,
            subtotal: prod.precio * 3
          }
        ],
        metodoPago: 'efectivo',
        efectivoRecibido: prod.precio * 3,
        cambio: 0,
        notas: 'PG COMMIT confirmado con corte de red',
        clientRequestId: reqCommitted,
        currentUser
      },
      generateSalePdf
    );
  } finally {
    restoreWrappedClients();
    t.mock.restoreAll();
  }

  assert.equal(recovered.recoveredFromCommitError, true);
  assert.equal(recovered.sale.clientRequestId, reqCommitted);
  assert.ok(fs.existsSync(recovered.pdfPath));
  assert.equal((await storage.getSales()).length, countBefore + 1);
  assert.equal((await storage.getProducts())[0].stock, 7);

  // Reintento posterior con el mismo clientRequestId debe devolver la misma venta sin duplicar
  const replay = await storage.executeSaleTransaction(
    {
      items: [
        {
          id: prod.id,
          producto: prod.producto,
          descripcion: prod.descripcion,
          precio: prod.precio,
          cantidad: 3,
          subtotal: prod.precio * 3
        }
      ],
      metodoPago: 'efectivo',
      efectivoRecibido: prod.precio * 3,
      cambio: 0,
      notas: 'PG COMMIT confirmado con corte de red',
      clientRequestId: reqCommitted,
      currentUser
    },
    generateSalePdf
  );
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.sale.id, recovered.sale.id);
  assert.equal((await storage.getSales()).length, countBefore + 1);
  assert.equal((await storage.getProducts())[0].stock, 7);

  // B. Simular caída antes de confirmar COMMIT -> PG hace rollback, se limpia PDF huérfano y devuelve 503
  let dropBeforeCommit = true;
  const reqRolledBack = crypto.randomUUID();
  try {
    t.mock.method(pool, 'connect', async (...connectArgs) => {
      const client = await origConnect(...connectArgs);
      if (!dropBeforeCommit) return client;
      return wrapClientQuery(client, (targetClient, origQuery, args) => {
        if (dropBeforeCommit && String(args[0]).trim() === 'COMMIT') {
          dropBeforeCommit = false;
          targetClient.query = origQuery;
          return Promise.resolve(origQuery.call(targetClient, 'ROLLBACK')).then(() => {
            throw Object.assign(new Error('Connection terminated unexpectedly'), { code: 'ECONNRESET' });
          });
        }
        return origQuery.apply(targetClient, args);
      });
    });

    await assert.rejects(
      () =>
        storage.executeSaleTransaction(
          {
            items: [
              {
                id: prod.id,
                producto: prod.producto,
                descripcion: prod.descripcion,
                precio: prod.precio,
                cantidad: 2,
                subtotal: prod.precio * 2
              }
            ],
            metodoPago: 'efectivo',
            efectivoRecibido: prod.precio * 2,
            cambio: 0,
            notas: 'PG COMMIT fallido antes de confirmar',
            clientRequestId: reqRolledBack,
            currentUser
          },
          generateSalePdf
        ),
      (err) => err.statusCode === 503 && err.code === 'DB_UNAVAILABLE' && err.retryable === true
    );
  } finally {
    restoreWrappedClients();
    t.mock.restoreAll();
  }

  // Verificar 0 ventas extra, stock sigue en 7 y sin PDF huérfano nuevo para esa venta fallida
  assert.equal((await storage.getSales()).length, countBefore + 1);
  assert.equal((await storage.getProducts())[0].stock, 7);
  const ticketsAfterFail = fs.readdirSync(storage.TICKETS_DIR);
  const newOrphanTickets = ticketsAfterFail.filter(
    (name) => !ticketsBefore.has(name) && name !== path.basename(recovered.pdfPath)
  );
  assert.equal(newOrphanTickets.length, 0);

  // Reintento posterior con reqRolledBack sí confirma exactamente 1 venta más
  const afterRetry = await storage.executeSaleTransaction(
    {
      items: [
        {
          id: prod.id,
          producto: prod.producto,
          descripcion: prod.descripcion,
          precio: prod.precio,
          cantidad: 2,
          subtotal: prod.precio * 2
        }
      ],
      metodoPago: 'efectivo',
      efectivoRecibido: prod.precio * 2,
      cambio: 0,
      notas: 'Reintento tras fallo en COMMIT',
      clientRequestId: reqRolledBack,
      currentUser
    },
    generateSalePdf
  );
  assert.equal(afterRetry.sale.clientRequestId, reqRolledBack);
  assert.ok(fs.existsSync(afterRetry.pdfPath));
  assert.equal((await storage.getSales()).length, countBefore + 2);
  assert.equal((await storage.getProducts())[0].stock, 5);
});
