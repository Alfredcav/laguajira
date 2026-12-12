const test = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tpv-sale-recovery-'));
process.env.TPV_DATA_DIR = tempDir;

const db = require('../lib/db');
const storage = require('../lib/storage');

function createInMemoryPgSimulator(options = {}) {
  const state = {
    nextTicketNumber: 1,
    products: new Map([
      [
        'prod-1',
        {
          id: 'prod-1',
          producto: 'Café La Guajira',
          precio: 150,
          precio_costo: 80,
          descripcion: 'Taza',
          categoria: 'Bebidas',
          imagen: '',
          activo: true,
          controlar_stock: true,
          stock: options.initialStock ?? 10,
          stock_minimo: 2,
          unidad: 'ud.',
          version: 1,
          creado_en: '2026-12-11T00:00:00.000Z',
          actualizado_en: '2026-12-11T00:00:00.000Z'
        }
      ]
    ]),
    sales: [],
    saleItems: [],
    movements: [],
    shifts: options.activeShift ? [options.activeShift] : []
  };

  let txSnapshot = null;
  let commitMode = options.commitMode || 'normal'; // 'normal' | 'commit_persisted_then_disconnect' | 'commit_failed_rollback'
  let failShiftUpdate = Boolean(options.failShiftUpdate);
  let insertRuns = 0;
  let commitAttempts = 0;

  const cloneState = (s) => ({
    nextTicketNumber: s.nextTicketNumber,
    products: new Map([...s.products.entries()].map(([k, v]) => [k, { ...v }])),
    sales: s.sales.map((x) => ({ ...x })),
    saleItems: s.saleItems.map((x) => ({ ...x })),
    movements: s.movements.map((x) => ({ ...x })),
    shifts: s.shifts.map((x) => ({ ...x }))
  });

  const makeClient = () => {
    const emitter = new EventEmitter();
    return Object.assign(emitter, {
      release: () => {},
      query: async (rawSql, params = []) => {
        const sql = String(rawSql).trim();

        if (sql === 'BEGIN') {
          txSnapshot = cloneState(state);
          return { rows: [], rowCount: 0 };
        }

        if (sql === 'ROLLBACK') {
          if (txSnapshot) {
            state.nextTicketNumber = txSnapshot.nextTicketNumber;
            state.products = txSnapshot.products;
            state.sales = txSnapshot.sales;
            state.saleItems = txSnapshot.saleItems;
            state.movements = txSnapshot.movements;
            state.shifts = txSnapshot.shifts;
            txSnapshot = null;
          }
          return { rows: [], rowCount: 0 };
        }

        if (sql === 'COMMIT') {
          commitAttempts += 1;
          if (commitMode === 'commit_persisted_then_disconnect') {
            // PostgreSQL confirma la transacción en disco, luego cae el socket antes del ACK
            commitMode = 'normal';
            txSnapshot = null;
            throw Object.assign(new Error('Connection terminated unexpectedly'), { code: 'ECONNRESET' });
          }
          if (commitMode === 'commit_failed_rollback') {
            // Fallo antes de persistir: revertir cambios y cortar conexión
            if (txSnapshot) {
              state.nextTicketNumber = txSnapshot.nextTicketNumber;
              state.products = txSnapshot.products;
              state.sales = txSnapshot.sales;
              state.saleItems = txSnapshot.saleItems;
              state.movements = txSnapshot.movements;
              state.shifts = txSnapshot.shifts;
              txSnapshot = null;
            }
            commitMode = 'normal';
            throw Object.assign(new Error('Connection terminated unexpectedly'), { code: 'ECONNRESET' });
          }
          txSnapshot = null;
          return { rows: [], rowCount: 0 };
        }

        if (sql.includes('pg_advisory_xact_lock')) {
          return { rows: [{ pg_advisory_xact_lock: '' }], rowCount: 1 };
        }

        if (sql.startsWith('SELECT * FROM sales WHERE client_request_id = $1')) {
          const found = state.sales.find((s) => s.client_request_id === params[0]);
          return found ? { rows: [found], rowCount: 1 } : { rows: [], rowCount: 0 };
        }

        if (sql.startsWith('SELECT * FROM sale_items WHERE sale_id = $1')) {
          const items = state.saleItems.filter((i) => i.sale_id === params[0]);
          return { rows: items, rowCount: items.length };
        }

        if (sql.startsWith('SELECT * FROM shifts WHERE fecha_fin IS NULL')) {
          const active = state.shifts.filter((s) => !s.fecha_fin);
          return { rows: active, rowCount: active.length };
        }

        if (sql.startsWith('INSERT INTO config')) {
          return { rows: [], rowCount: 0 };
        }

        if (sql.startsWith('SELECT * FROM config WHERE id = 1')) {
          return {
            rows: [
              {
                id: 1,
                business_name: 'La Guajira',
                subtitle: 'TPV Local',
                currency_symbol: 'CUP',
                currency_position: 'after',
                ticket_format: 'ticket80',
                ticket_footer: 'Gracias',
                next_ticket_number: state.nextTicketNumber,
                allow_negative_stock: false
              }
            ],
            rowCount: 1
          };
        }

        if (sql.startsWith('SELECT * FROM products WHERE id = ANY($1::text[])')) {
          const ids = params[0] || [];
          const rows = ids.map((id) => state.products.get(id)).filter(Boolean);
          return { rows, rowCount: rows.length };
        }

        if (sql.startsWith('UPDATE products SET stock = $1')) {
          const [stockNuevo, actualizadoEn, id] = params;
          const prod = state.products.get(id);
          if (prod) {
            prod.stock = stockNuevo;
            prod.actualizado_en = actualizadoEn;
          }
          return { rows: prod ? [prod] : [], rowCount: prod ? 1 : 0 };
        }

        if (sql.startsWith('INSERT INTO inventory_movements')) {
          const row = {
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
          };
          state.movements.push(row);
          return { rows: [row], rowCount: 1 };
        }

        if (sql.startsWith('INSERT INTO sales')) {
          insertRuns += 1;
          const dup = params[10] && state.sales.find((s) => s.client_request_id === params[10]);
          if (dup) {
            throw Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' });
          }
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
            es_reconteo_inventario: params[15]
          };
          state.sales.push(row);
          return { rows: [row], rowCount: 1 };
        }

        if (sql.startsWith('INSERT INTO sale_items')) {
          const row = {
            sale_id: params[0],
            item_order: params[1],
            product_id: params[2],
            producto: params[3],
            descripcion: params[4],
            precio: params[5],
            cantidad: params[6],
            subtotal: params[7]
          };
          state.saleItems.push(row);
          return { rows: [row], rowCount: 1 };
        }

        if (sql.startsWith('UPDATE config SET next_ticket_number = $1')) {
          state.nextTicketNumber = params[0];
          return { rows: [], rowCount: 1 };
        }

        if (sql.startsWith('UPDATE shifts SET ventas_count = $1')) {
          if (failShiftUpdate) {
            if (txSnapshot) {
              state.nextTicketNumber = txSnapshot.nextTicketNumber;
              state.products = txSnapshot.products;
              state.sales = txSnapshot.sales;
              state.saleItems = txSnapshot.saleItems;
              state.movements = txSnapshot.movements;
              state.shifts = txSnapshot.shifts;
              txSnapshot = null;
            }
            throw Object.assign(new Error('Connection lost updating shift'), { code: '57P01' });
          }
          const shift = state.shifts.find((s) => s.id === params[2]);
          if (shift) {
            shift.ventas_count = params[0];
            shift.total_vendido = params[1];
          }
          return { rows: shift ? [shift] : [], rowCount: shift ? 1 : 0 };
        }

        return { rows: [], rowCount: 0 };
      }
    });
  };

  return {
    state,
    makeClient,
    setCommitMode: (mode) => {
      commitMode = mode;
    },
    setFailShiftUpdate: (flag) => {
      failShiftUpdate = flag;
    },
    getStats: () => ({ insertRuns, commitAttempts })
  };
}

async function fakeGeneratePdf(sale, _config, outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `%PDF-1.4\n% ${sale.numeroTicket}\n`);
}

const adminUser = {
  id: 'u-admin',
  nombre: 'Admin',
  apellido: 'Local',
  usuario: 'admin',
  rol: 'Administrador'
};

const samplePayload = (reqId, qty = 3) => ({
  items: [
    {
      id: 'prod-1',
      producto: 'Café La Guajira',
      descripcion: 'Taza',
      precio: 150,
      cantidad: qty,
      subtotal: 150 * qty
    }
  ],
  metodoPago: 'efectivo',
  efectivoRecibido: 150 * qty,
  cambio: 0,
  notas: 'Prueba recuperación',
  clientRequestId: reqId,
  currentUser: adminUser
});

test.afterEach(async () => {
  await db.closePool();
});

test.after(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

function cleanTicketsDir() {
  storage.ensureDirs();
  for (const f of fs.readdirSync(storage.TICKETS_DIR, { withFileTypes: true })) {
    if (f.isFile()) fs.unlinkSync(path.join(storage.TICKETS_DIR, f.name));
  }
}

test('A y C y D: COMMIT confirmado con pérdida de conexión recupera la venta única y asegura su PDF sin duplicar stock', async (t) => {
  cleanTicketsDir();

  const sim = createInMemoryPgSimulator({
    initialStock: 10,
    commitMode: 'commit_persisted_then_disconnect'
  });
  const pool = db.getPool();
  t.mock.method(pool, 'connect', async () => sim.makeClient());

  const reqId = crypto.randomUUID();
  const res1 = await storage.executeSaleTransaction(samplePayload(reqId, 3), fakeGeneratePdf);

  assert.equal(res1.recoveredFromCommitError, true);
  assert.equal(res1.sale.clientRequestId, reqId);
  assert.equal(res1.sale.numeroTicket, 'T-0001');
  assert.equal(sim.state.sales.length, 1);
  assert.equal(sim.state.products.get('prod-1').stock, 7);
  assert.equal(sim.state.movements.length, 1);
  assert.equal(sim.getStats().insertRuns, 1);
  assert.equal(sim.getStats().commitAttempts, 1);
  assert.ok(fs.existsSync(res1.pdfPath), 'El ticket PDF de la venta confirmada debe existir');

  // Reintento posterior (C) y regeneración si faltara el PDF (D)
  fs.unlinkSync(res1.pdfPath);
  assert.equal(fs.existsSync(res1.pdfPath), false);

  const res2 = await storage.executeSaleTransaction(samplePayload(reqId, 3), fakeGeneratePdf);
  assert.equal(res2.idempotentReplay, true);
  assert.equal(res2.sale.id, res1.sale.id);
  assert.equal(sim.state.sales.length, 1);
  assert.equal(sim.state.products.get('prod-1').stock, 7);
  assert.equal(sim.getStats().insertRuns, 1);
  assert.ok(fs.existsSync(res2.pdfPath), 'Debe garantizar el ticket PDF si la venta está confirmada');
  assert.equal(fs.readdirSync(storage.TICKETS_DIR).length, 1);
});

test('B y C y D: COMMIT no confirmado limpia PDF huérfano, no descuenta stock, devuelve 503 y permite reintento seguro', async (t) => {
  cleanTicketsDir();

  const sim = createInMemoryPgSimulator({
    initialStock: 10,
    commitMode: 'commit_failed_rollback'
  });
  const pool = db.getPool();
  t.mock.method(pool, 'connect', async () => sim.makeClient());

  const reqId = crypto.randomUUID();
  await assert.rejects(
    () => storage.executeSaleTransaction(samplePayload(reqId, 3), fakeGeneratePdf),
    (err) => err.statusCode === 503 && err.code === 'DB_UNAVAILABLE' && err.retryable === true
  );

  // No debe quedar venta, ni descuento de inventario, ni PDF huérfano, ni segundo intento ciego de COMMIT
  assert.equal(sim.state.sales.length, 0);
  assert.equal(sim.state.products.get('prod-1').stock, 10);
  assert.equal(sim.state.movements.length, 0);
  assert.equal(sim.getStats().commitAttempts, 1);
  assert.equal(fs.readdirSync(storage.TICKETS_DIR).length, 0);

  // C. Reintento posterior con el mismo clientRequestId registra exactamente 1 venta
  const retryRes = await storage.executeSaleTransaction(samplePayload(reqId, 3), fakeGeneratePdf);
  assert.equal(retryRes.sale.clientRequestId, reqId);
  assert.equal(sim.state.sales.length, 1);
  assert.equal(sim.state.products.get('prod-1').stock, 7);
  assert.equal(fs.readdirSync(storage.TICKETS_DIR).length, 1);
  assert.ok(fs.existsSync(retryRes.pdfPath));
});

test('D y E: limpia PDF huérfano si falla después de generarlo y diferencia errores de negocio (409) de conexión (503)', async (t) => {
  cleanTicketsDir();

  const activeShift = {
    id: 'shift-1',
    user_id: 'u-admin',
    usuario: 'admin',
    nombre_completo: 'Admin Local',
    fecha_inicio: '2026-12-11T08:00:00.000Z',
    fecha_fin: null,
    ventas_count: 0,
    total_vendido: 0
  };
  const sim = createInMemoryPgSimulator({
    initialStock: 5,
    activeShift,
    failShiftUpdate: true
  });
  const pool = db.getPool();
  t.mock.method(pool, 'connect', async () => sim.makeClient());

  // Error de conexión en UPDATE shifts (después de insertSaleAndTicketInTx): limpia PDF y devuelve 503
  await assert.rejects(
    () => storage.executeSaleTransaction(samplePayload(crypto.randomUUID(), 2), fakeGeneratePdf),
    (err) => err.statusCode === 503 && err.code === 'DB_UNAVAILABLE'
  );
  assert.equal(fs.readdirSync(storage.TICKETS_DIR).length, 0);
  assert.equal(sim.state.sales.length, 0);
  assert.equal(sim.state.products.get('prod-1').stock, 5);

  // Error de negocio: stock insuficiente -> sigue devolviendo HTTP 409 (no 503 ni DB_UNAVAILABLE)
  sim.setFailShiftUpdate(false);
  await assert.rejects(
    () => storage.executeSaleTransaction(samplePayload(crypto.randomUUID(), 99), fakeGeneratePdf),
    (err) =>
      err.statusCode === 409 &&
      err.code !== 'DB_UNAVAILABLE' &&
      /Stock insuficiente/i.test(err.message)
  );
  assert.equal(fs.readdirSync(storage.TICKETS_DIR).length, 0);

  // Error de negocio: cajera sin turno propio -> sigue devolviendo HTTP 409
  const cashierUser = { id: 'u-cajera', nombre: 'Laura', apellido: 'Pérez', usuario: 'lperez', rol: 'Cajera' };
  await assert.rejects(
    () =>
      storage.executeSaleTransaction(
        { ...samplePayload(crypto.randomUUID(), 1), currentUser: cashierUser },
        fakeGeneratePdf
      ),
    (err) => err.statusCode === 409 && err.code !== 'DB_UNAVAILABLE'
  );
});
