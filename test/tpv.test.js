const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tpv-test-'));
process.env.TPV_DATA_DIR = tempDir;

const { createServer } = require('../server');

let server;
let baseUrl;
let adminCookie = '';

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return '';
  return setCookie.split(';')[0];
}

function authHeaders(cookie = adminCookie, extra = {}) {
  return {
    ...(cookie ? { Cookie: cookie } : {}),
    ...extra
  };
}

test.before(async () => {
  server = createServer();
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('inicio sin sesión exige login, permite crear primer Administrador y usa CUP por defecto', async () => {
  const res = await fetch(`${baseUrl}/`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /La Guajira/);
  assert.match(html, /<div id="root"><\/div>/);

  const scriptMatch = html.match(/src="(\/assets\/[^"]+\.js)"/);
  assert.ok(scriptMatch, 'Debe referenciar el bundle JS compilado');
  const jsRes = await fetch(`${baseUrl}${scriptMatch[1]}`);
  assert.equal(jsRes.status, 200);

  // Healthcheck público para Render y fallback SPA para rutas sin extensión
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const healthData = await healthRes.json();
  assert.equal(healthData.ok, true);
  assert.equal(healthData.uiReady, true);

  const spaRouteRes = await fetch(`${baseUrl}/login`);
  assert.equal(spaRouteRes.status, 200);
  assert.match(await spaRouteRes.text(), /<div id="root"><\/div>/);

  const missingAssetRes = await fetch(`${baseUrl}/assets/inexistente-999.js`);
  assert.equal(missingAssetRes.status, 404);

  // Sin sesión debe requerir setup y bloquear /api/config
  const statusRes = await fetch(`${baseUrl}/api/auth/status`);
  assert.equal(statusRes.status, 200);
  const statusData = await statusRes.json();
  assert.equal(statusData.needsSetup, true);
  assert.equal(statusData.authenticated, false);

  const unauthCfg = await fetch(`${baseUrl}/api/config`);
  assert.equal(unauthCfg.status, 401);

  // Bootstrap primer Administrador
  const bootRes = await fetch(`${baseUrl}/api/auth/bootstrap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nombre: 'Admin',
      apellido: 'Principal',
      correo: 'admin@laguajira.cu',
      usuario: 'admin',
      contrasena: 'admin123'
    })
  });
  assert.equal(bootRes.status, 201);
  adminCookie = extractCookie(bootRes);
  assert.ok(adminCookie.startsWith('tpv_session='));

  const cfgRes = await fetch(`${baseUrl}/api/config`, {
    headers: authHeaders()
  });
  assert.equal(cfgRes.status, 200);
  const cfg = await cfgRes.json();
  assert.equal(cfg.currencySymbol, 'CUP');
});

test('CRUD completo de artículos y subida de imagen en disco', async () => {
  const tinyPngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  const uploadRes = await fetch(`${baseUrl}/api/upload`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      filename: 'cafe-prueba.png',
      dataUrl: `data:image/png;base64,${tinyPngBase64}`
    })
  });
  assert.equal(uploadRes.status, 201);
  const uploadData = await uploadRes.json();
  assert.ok(uploadData.url.startsWith('/imagenes/'));
  assert.ok(fs.existsSync(uploadData.diskPath), 'La imagen debe existir en disco');

  const imgServeRes = await fetch(`${baseUrl}${uploadData.url}`);
  assert.equal(imgServeRes.status, 200);
  assert.equal(imgServeRes.headers.get('content-type'), 'image/png');

  const missingCostRes = await fetch(`${baseUrl}/api/products`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      producto: 'Sin costo',
      precio: 150
    })
  });
  assert.equal(missingCostRes.status, 400);

  const badCostRes = await fetch(`${baseUrl}/api/products`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      producto: 'Inválido',
      precio: 150,
      precioCosto: -10
    })
  });
  assert.equal(badCostRes.status, 400);

  const createRes = await fetch(`${baseUrl}/api/products`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      producto: 'Café La Guajira',
      precio: 150,
      precioCosto: 95,
      descripcion: 'Tueste natural recién molido',
      categoria: 'Bebidas',
      imagen: uploadData.url
    })
  });
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.equal(created.producto, 'Café La Guajira');
  assert.equal(created.precio, 150);
  assert.equal(created.precioCosto, 95);

  const updateRes = await fetch(`${baseUrl}/api/products/${created.id}`, {
    method: 'PUT',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ precio: 175, precioCosto: 110 })
  });
  assert.equal(updateRes.status, 200);
  const updated = await updateRes.json();
  assert.equal(updated.precio, 175);
  assert.equal(updated.precioCosto, 110);

  const listRes = await fetch(`${baseUrl}/api/products`, { headers: authHeaders() });
  assert.equal(listRes.status, 200);
  const list = await listRes.json();
  assert.equal(list.length, 1);

  const delRes = await fetch(`${baseUrl}/api/products/${created.id}`, {
    method: 'DELETE',
    headers: authHeaders()
  });
  assert.equal(delRes.status, 200);
  assert.equal(fs.existsSync(uploadData.diskPath), false);
});

test('registra venta en JSON/CSV y genera ticket PDF 80mm y A4 en disco', async () => {
  const saleRes = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      items: [
        { producto: 'Café con leche', descripcion: 'Grande', precio: 150, cantidad: 2 },
        { producto: 'Empanada criolla', descripcion: 'Carne', precio: 250, cantidad: 1 }
      ],
      metodoPago: 'efectivo',
      efectivoRecibido: 600,
      notas: 'Mesa 4'
    })
  });
  assert.equal(saleRes.status, 201);
  const saleData = await saleRes.json();

  assert.equal(saleData.sale.numeroTicket, 'T-0001');
  assert.equal(saleData.sale.total, 550);
  assert.equal(saleData.sale.cambio, 50);
  assert.ok(fs.existsSync(saleData.pdfPath), 'El ticket PDF debe existir en disco');
  assert.ok(fs.existsSync(saleData.salesFilePath), 'ventas.json debe existir en disco');
  assert.ok(fs.existsSync(saleData.salesCsvPath), 'ventas.csv debe existir en disco');

  const pdfBytes = fs.readFileSync(saleData.pdfPath);
  assert.equal(pdfBytes.subarray(0, 5).toString('ascii'), '%PDF-');

  const pdfHttpRes = await fetch(`${baseUrl}${saleData.pdfUrl}`);
  assert.equal(pdfHttpRes.status, 200);
  assert.equal(pdfHttpRes.headers.get('content-type'), 'application/pdf');

  const cfgRes = await fetch(`${baseUrl}/api/config`, {
    method: 'PUT',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ ticketFormat: 'a4', businessName: 'La Guajira Test' })
  });
  assert.equal(cfgRes.status, 200);

  const saleResA4 = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      items: [{ producto: 'Menú del día', precio: 850, cantidad: 1 }],
      metodoPago: 'tarjeta'
    })
  });
  assert.equal(saleResA4.status, 201);
  const saleDataA4 = await saleResA4.json();
  assert.equal(saleDataA4.sale.numeroTicket, 'T-0002');
  assert.ok(fs.existsSync(saleDataA4.pdfPath));
  assert.equal(fs.readFileSync(saleDataA4.pdfPath).subarray(0, 5).toString('ascii'), '%PDF-');

  const salesJson = JSON.parse(fs.readFileSync(saleData.salesFilePath, 'utf8'));
  assert.equal(salesJson.length, 2);
  const salesCsv = fs.readFileSync(saleData.salesCsvPath, 'utf8');
  assert.match(salesCsv, /T-0001/);
  assert.match(salesCsv, /T-0002/);
});

test('control de inventario: stock inicial, descuento automático por venta, bloqueo sin stock y ajustes', async () => {
  const prodRes = await fetch(`${baseUrl}/api/products`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      producto: 'Refresco de cola',
      precio: 220,
      precioCosto: 140,
      descripcion: 'Lata 355 ml',
      categoria: 'Bebidas',
      controlarStock: true,
      stock: 5,
      stockMinimo: 2,
      unidad: 'lata'
    })
  });
  assert.equal(prodRes.status, 201);
  const prod = await prodRes.json();
  assert.equal(prod.stock, 5);
  assert.equal(prod.controlarStock, true);

  const noCashRes = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      items: [{ id: prod.id, producto: prod.producto, precio: prod.precio, cantidad: 1 }],
      metodoPago: 'efectivo'
    })
  });
  assert.equal(noCashRes.status, 400);

  const lowCashRes = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      items: [{ id: prod.id, producto: prod.producto, precio: prod.precio, cantidad: 1 }],
      metodoPago: 'efectivo',
      efectivoRecibido: 100
    })
  });
  assert.equal(lowCashRes.status, 400);

  const failSaleRes = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      items: [{ id: prod.id, producto: prod.producto, precio: prod.precio, cantidad: 6 }],
      metodoPago: 'efectivo',
      efectivoRecibido: 1500
    })
  });
  assert.equal(failSaleRes.status, 409);

  const okSaleRes = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      items: [{ id: prod.id, producto: prod.producto, precio: prod.precio, cantidad: 3 }],
      metodoPago: 'efectivo',
      efectivoRecibido: 700
    })
  });
  assert.equal(okSaleRes.status, 201);
  const okSaleData = await okSaleRes.json();

  let list = await (await fetch(`${baseUrl}/api/products`, { headers: authHeaders() })).json();
  let updatedProd = list.find((p) => p.id === prod.id);
  assert.equal(updatedProd.stock, 2);

  const entRes = await fetch(`${baseUrl}/api/inventory/${prod.id}/adjust`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ mode: 'entrada', cantidad: 10, motivo: 'Compra proveedor' })
  });
  assert.equal(entRes.status, 200);
  assert.equal((await entRes.json()).product.stock, 12);

  const salRes = await fetch(`${baseUrl}/api/inventory/${prod.id}/adjust`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ mode: 'salida', cantidad: 2, motivo: 'Merma' })
  });
  assert.equal(salRes.status, 200);
  assert.equal((await salRes.json()).product.stock, 10);

  const badSalRes = await fetch(`${baseUrl}/api/inventory/${prod.id}/adjust`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ mode: 'salida', cantidad: 99 })
  });
  assert.equal(badSalRes.status, 400);

  const adjRes = await fetch(`${baseUrl}/api/inventory/${prod.id}/adjust`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ mode: 'ajuste', cantidad: 7, motivo: 'Conteo físico' })
  });
  assert.equal(adjRes.status, 200);
  assert.equal((await adjRes.json()).product.stock, 7);

  const movs = await (await fetch(`${baseUrl}/api/inventory/movements`, { headers: authHeaders() })).json();
  const prodMovs = movs.filter((m) => m.productoId === prod.id);
  assert.equal(prodMovs.length, 5);
  assert.equal(prodMovs[0].tipo, 'ajuste');
  assert.equal(prodMovs[3].referencia, okSaleData.sale.numeroTicket);

  const csvRes = await fetch(`${baseUrl}/api/export/inventario.csv`, { headers: authHeaders() });
  assert.equal(csvRes.status, 200);
  const csvText = await csvRes.text();
  assert.match(csvText, /Refresco de cola/);
  assert.match(csvText, /Compra proveedor/);
});

test('CRUD de categorías y sincronización con artículos', async () => {
  const createCatRes = await fetch(`${baseUrl}/api/categories`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ nombre: 'Postres' })
  });
  assert.equal(createCatRes.status, 201);
  const cat = await createCatRes.json();
  assert.equal(cat.nombre, 'Postres');

  const dupCatRes = await fetch(`${baseUrl}/api/categories`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ nombre: 'postres' })
  });
  assert.equal(dupCatRes.status, 400);

  const prodRes = await fetch(`${baseUrl}/api/products`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      producto: 'Flan de caramelo',
      precio: 180,
      precioCosto: 95,
      categoria: 'Postres',
      stock: 10
    })
  });
  assert.equal(prodRes.status, 201);
  const prod = await prodRes.json();

  const renameRes = await fetch(`${baseUrl}/api/categories/${cat.id}`, {
    method: 'PUT',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ nombre: 'Dulces' })
  });
  assert.equal(renameRes.status, 200);

  let products = await (await fetch(`${baseUrl}/api/products`, { headers: authHeaders() })).json();
  let updatedProd = products.find((p) => p.id === prod.id);
  assert.equal(updatedProd.categoria, 'Dulces');

  const delCatRes = await fetch(`${baseUrl}/api/categories/${cat.id}`, {
    method: 'DELETE',
    headers: authHeaders()
  });
  assert.equal(delCatRes.status, 200);

  products = await (await fetch(`${baseUrl}/api/products`, { headers: authHeaders() })).json();
  updatedProd = products.find((p) => p.id === prod.id);
  assert.equal(updatedProd.categoria, '');
});

test('CRUD de usuarios y control de acceso por rol (Administrador, Almacenero, Cajera)', async () => {
  // Rol inválido debe fallar
  const badRoleRes = await fetch(`${baseUrl}/api/users`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      nombre: 'Carlos',
      apellido: 'Díaz',
      correo: 'carlos@laguajira.cu',
      usuario: 'cdiaz',
      contrasena: 'secreta123',
      rol: 'Invitado'
    })
  });
  assert.equal(badRoleRes.status, 400);

  // Crear Cajera y Almacenero
  const cajeraRes = await fetch(`${baseUrl}/api/users`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      nombre: 'Laura',
      apellido: 'Pérez',
      correo: 'laura@laguajira.cu',
      usuario: 'lperez',
      contrasena: 'clave123',
      rol: 'Cajera'
    })
  });
  assert.equal(cajeraRes.status, 201);
  const cajera = await cajeraRes.json();
  assert.equal(cajera.contrasena, undefined);
  assert.equal(cajera.contrasenaHash, undefined);

  const almaceneroRes = await fetch(`${baseUrl}/api/users`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      nombre: 'Pedro',
      apellido: 'Rojas',
      correo: 'pedro@laguajira.cu',
      usuario: 'projas',
      contrasena: 'alma123',
      rol: 'Almacenero'
    })
  });
  assert.equal(almaceneroRes.status, 201);

  // Contraseña incorrecta -> 401
  const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: 'lperez', contrasena: 'mal' })
  });
  assert.equal(badLogin.status, 401);

  // Login como Cajera: solo Caja (productos, categorías, ventas), bloqueada en usuarios e inventario
  const cajeraLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: 'lperez', contrasena: 'clave123' })
  });
  assert.equal(cajeraLogin.status, 200);
  const cajeraCookie = extractCookie(cajeraLogin);

  assert.equal((await fetch(`${baseUrl}/api/products`, { headers: authHeaders(cajeraCookie) })).status, 200);
  assert.equal((await fetch(`${baseUrl}/api/users`, { headers: authHeaders(cajeraCookie) })).status, 403);
  assert.equal((await fetch(`${baseUrl}/api/inventory/movements`, { headers: authHeaders(cajeraCookie) })).status, 403);

  // Login como Almacenero: solo Inventario, bloqueado en ventas y usuarios
  const almaLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: 'projas', contrasena: 'alma123' })
  });
  assert.equal(almaLogin.status, 200);
  const almaCookie = extractCookie(almaLogin);

  assert.equal((await fetch(`${baseUrl}/api/inventory/movements`, { headers: authHeaders(almaCookie) })).status, 200);
  assert.equal((await fetch(`${baseUrl}/api/users`, { headers: authHeaders(almaCookie) })).status, 403);
  assert.equal(
    (
      await fetch(`${baseUrl}/api/sales`, {
        method: 'POST',
        headers: authHeaders(almaCookie, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ items: [{ producto: 'Test', precio: 10, cantidad: 1 }], metodoPago: 'tarjeta' })
      })
    ).status,
    403
  );

  // Cerrar sesión invalida la cookie
  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: authHeaders(almaCookie)
  });
  assert.equal(logoutRes.status, 200);
  assert.equal((await fetch(`${baseUrl}/api/inventory/movements`, { headers: authHeaders(almaCookie) })).status, 401);
});


test('control de turno para Cajera: inicio obligatorio, bloqueo si otra cajera está en turno y finalizar turno', async () => {
  // Crear segunda cajera (María López)
  const cajera2Create = await fetch(`${baseUrl}/api/users`, {
    method: 'POST',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      nombre: 'María',
      apellido: 'López',
      correo: 'maria@laguajira.cu',
      usuario: 'mlopez',
      contrasena: 'clave456',
      rol: 'Cajera'
    })
  });
  assert.equal(cajera2Create.status, 201);

  // Login Cajera 1 (Laura Pérez)
  const c1Login = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: 'lperez', contrasena: 'clave123' })
  });
  assert.equal(c1Login.status, 200);
  const c1Cookie = extractCookie(c1Login);

  // Intentar vender sin iniciar turno -> 409
  const saleNoShift = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: authHeaders(c1Cookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      items: [{ producto: 'Café', precio: 100, cantidad: 1 }],
      metodoPago: 'efectivo',
      efectivoRecibido: 100
    })
  });
  assert.equal(saleNoShift.status, 409);

  // Obtener productos con stock > 0 para chequeo manual de unidades
  const allProds = await (await fetch(`${baseUrl}/api/products`, { headers: authHeaders(c1Cookie) })).json();
  const prodsWithStock = allProds.filter((p) => p.controlarStock && p.stock > 0);
  assert.ok(prodsWithStock.length > 0, 'Debe haber artículos con stock actual para chequear');

  // Intentar iniciar turno sin ingresar cantidades -> 400
  const startWithoutCheck = await fetch(`${baseUrl}/api/shifts/start`, {
    method: 'POST',
    headers: authHeaders(c1Cookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ countedItems: [], fondoInicial: 100 })
  });
  assert.equal(startWithoutCheck.status, 400);

  // Intentar iniciar turno con dinero en caja negativo -> 400
  const countedExact = prodsWithStock.map((p) => ({ id: p.id, cantidadContada: p.stock }));
  const startNegativeCash = await fetch(`${baseUrl}/api/shifts/start`, {
    method: 'POST',
    headers: authHeaders(c1Cookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ countedItems: countedExact, fondoInicial: -10 })
  });
  assert.equal(startNegativeCash.status, 400);

  // Intentar iniciar turno cuando el conteo físico no coincide con el sistema -> 400
  const countedWithDiff = prodsWithStock.map((p, i) => ({
    id: p.id,
    cantidadContada: i === 0 ? p.stock - 1 : p.stock
  }));
  const startMismatch = await fetch(`${baseUrl}/api/shifts/start`, {
    method: 'POST',
    headers: authHeaders(c1Cookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ countedItems: countedWithDiff, fondoInicial: 500 })
  });
  assert.equal(startMismatch.status, 400);

  // Cajera 1 ingresa manualmente las unidades exactas y >= 0 CUP -> inicia turno
  const start1 = await fetch(`${baseUrl}/api/shifts/start`, {
    method: 'POST',
    headers: authHeaders(c1Cookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ countedItems: countedExact, fondoInicial: 1500, chequeoNotas: 'Stock completo' })
  });
  assert.equal(start1.status, 200);
  const start1Data = await start1.json();
  assert.equal(start1Data.activeShift.nombreCompleto, 'Laura Pérez');
  assert.equal(start1Data.activeShift.fondoInicial, 1500);
  assert.equal(start1Data.activeShift.chequeoInventario.totalArticulos, prodsWithStock.length);
  assert.equal(start1Data.activeShift.chequeoInventario.conDiferencias, 0);

  // Login Cajera 2 (María López)
  const c2Login = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: 'mlopez', contrasena: 'clave456' })
  });
  assert.equal(c2Login.status, 200);
  const c2Cookie = extractCookie(c2Login);

  // Cajera 2 intenta iniciar turno mientras Laura Pérez está en turno -> 409 con nombre y aviso Finalizar turno
  const start2Fail = await fetch(`${baseUrl}/api/shifts/start`, {
    method: 'POST',
    headers: authHeaders(c2Cookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ fondoInicial: 200 })
  });
  assert.equal(start2Fail.status, 409);
  const start2Err = await start2Fail.json();
  assert.match(start2Err.error, /Laura Pérez/);
  assert.match(start2Err.error, /Finalizar turno/i);

  // Cajera 2 no puede finalizar el turno de Laura Pérez -> 403
  const end2Fail = await fetch(`${baseUrl}/api/shifts/end`, {
    method: 'POST',
    headers: authHeaders(c2Cookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({})
  });
  assert.equal(end2Fail.status, 403);

  // Cajera 1 vende y luego Administrador edita esa venta para corregir un error
  const c1Sale = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: authHeaders(c1Cookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      items: [{ producto: 'Café', precio: 100, cantidad: 2 }],
      metodoPago: 'efectivo',
      efectivoRecibido: 200
    })
  });
  assert.equal(c1Sale.status, 201);
  const c1SaleData = await c1Sale.json();
  assert.equal(c1SaleData.activeShift.ventasCount, 1);
  assert.equal(c1SaleData.activeShift.totalVendido, 200);

  // Cajera NO puede editar ventas -> 403
  const cajeraEditFail = await fetch(`${baseUrl}/api/sales/${c1SaleData.sale.id}`, {
    method: 'PUT',
    headers: authHeaders(c1Cookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      items: [{ producto: 'Café', precio: 100, cantidad: 3 }],
      metodoPago: 'efectivo',
      efectivoRecibido: 300
    })
  });
  assert.equal(cajeraEditFail.status, 403);

  // Administrador edita la venta del turno activo (cambia 2 -> 3 unidades = 300 CUP)
  const adminEditOk = await fetch(`${baseUrl}/api/sales/${c1SaleData.sale.id}`, {
    method: 'PUT',
    headers: authHeaders(adminCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      items: [{ producto: 'Café', precio: 100, cantidad: 3 }],
      metodoPago: 'efectivo',
      efectivoRecibido: 350,
      notas: 'Corregida por Admin'
    })
  });
  assert.equal(adminEditOk.status, 200);
  const adminEditData = await adminEditOk.json();
  assert.equal(adminEditData.sale.total, 300);
  assert.equal(adminEditData.sale.cambio, 50);
  assert.equal(adminEditData.activeShift.totalVendido, 300);
  const editedPdfRes = await fetch(`${baseUrl}${adminEditData.sale.pdfUrl}`);
  assert.equal(editedPdfRes.status, 200);

  // Ventas del turno actual visibles solo para la cajera en turno
  const c1CurrentSalesRes = await fetch(`${baseUrl}/api/shifts/current-sales`, {
    headers: authHeaders(c1Cookie)
  });
  assert.equal(c1CurrentSalesRes.status, 200);
  const c1CurrentSales = await c1CurrentSalesRes.json();
  assert.equal(c1CurrentSales.activeShift.id, c1SaleData.activeShift.id);
  assert.equal(c1CurrentSales.sales.length, 1);
  assert.equal(c1CurrentSales.sales[0].id, c1SaleData.sale.id);

  // Al refrescar (/api/auth/status) o volver a iniciar sesión, el turno sigue activo sin pedir iniciarlo de nuevo
  const c1StatusRes = await fetch(`${baseUrl}/api/auth/status`, {
    headers: authHeaders(c1Cookie)
  });
  assert.equal(c1StatusRes.status, 200);
  const c1StatusData = await c1StatusRes.json();
  assert.equal(c1StatusData.authenticated, true);
  assert.equal(c1StatusData.shiftState?.activeShift?.id, c1SaleData.activeShift.id);

  await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: authHeaders(c1Cookie)
  });
  const c1ReloginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: 'lperez', contrasena: 'clave123' })
  });
  assert.equal(c1ReloginRes.status, 200);
  const c1ReloginCookie = extractCookie(c1ReloginRes);
  const c1ReloginData = await c1ReloginRes.json();
  assert.equal(c1ReloginData.shiftState?.activeShift?.id, c1SaleData.activeShift.id);
  // Usar el nuevo cookie de c1 para continuar con el fin de turno
  assert.ok(c1ReloginCookie);

  const c2CurrentSalesRes = await fetch(`${baseUrl}/api/shifts/current-sales`, {
    headers: authHeaders(c2Cookie)
  });
  assert.equal(c2CurrentSalesRes.status, 200);
  const c2CurrentSales = await c2CurrentSalesRes.json();
  assert.equal(c2CurrentSales.activeShift, null);
  assert.equal(c2CurrentSales.sales.length, 0);

  // Reconteo de inventario separado sin cerrar el turno
  const recountEmpty = await fetch(`${baseUrl}/api/shifts/recount`, {
    method: 'POST',
    headers: authHeaders(c1ReloginCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ reconteoItems: [] })
  });
  assert.equal(recountEmpty.status, 400);

  const recountOver = prodsWithStock.map((p, idx) => ({
    id: p.id,
    cantidadFinal: idx === 0 ? p.stock + 1 : p.stock
  }));
  const recountOverRes = await fetch(`${baseUrl}/api/shifts/recount`, {
    method: 'POST',
    headers: authHeaders(c1ReloginCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ reconteoItems: recountOver })
  });
  assert.equal(recountOverRes.status, 400);

  // Reconteo válido donde faltan 2 unidades del primer artículo -> genera venta y PDF, turno sigue abierto
  const firstProd = prodsWithStock[0];
  const recountSold = prodsWithStock.map((p, idx) => ({
    id: p.id,
    cantidadFinal: idx === 0 ? p.stock - 2 : p.stock
  }));
  const recountOk = await fetch(`${baseUrl}/api/shifts/recount`, {
    method: 'POST',
    headers: authHeaders(c1ReloginCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      reconteoItems: recountSold,
      metodoPago: 'efectivo',
      notas: 'Reconteo separado'
    })
  });
  assert.equal(recountOk.status, 200);
  const recountData = await recountOk.json();
  assert.ok(recountData.activeShift, 'El turno debe seguir abierto tras el reconteo');
  assert.ok(recountData.recountSale, 'Debe generar una venta automática por diferencia');
  assert.equal(recountData.recountSale.items[0].cantidad, 2);
  assert.equal(recountData.recountSale.total, firstProd.precio * 2);
  assert.equal(recountData.activeShift.ventasCount, 2);
  assert.equal(recountData.activeShift.totalVendido, 300 + firstProd.precio * 2);
  assert.ok(recountData.pdfUrl, 'Debe devolver URL del PDF de la venta de reconteo');
  const recountPdfRes = await fetch(`${baseUrl}${recountData.pdfUrl}`);
  assert.equal(recountPdfRes.status, 200);

  // Intentar finalizar turno sin dinero actual en caja -> 400
  const endNoCash = await fetch(`${baseUrl}/api/shifts/end`, {
    method: 'POST',
    headers: authHeaders(c1ReloginCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ notas: 'Sin dinero' })
  });
  assert.equal(endNoCash.status, 400);

  // Intentar finalizar turno con dinero actual diferente al total de ventas -> 400
  const expectedTotalSales = 300 + firstProd.precio * 2;
  const endWrongCash = await fetch(`${baseUrl}/api/shifts/end`, {
    method: 'POST',
    headers: authHeaders(c1ReloginCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ dineroActual: expectedTotalSales - 10, notas: 'Cuadre malo' })
  });
  assert.equal(endWrongCash.status, 400);

  // Finalizar turno ingresando dinero actual exacto igual al total de ventas -> 200
  const end1Ok = await fetch(`${baseUrl}/api/shifts/end`, {
    method: 'POST',
    headers: authHeaders(c1ReloginCookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      dineroActual: expectedTotalSales,
      notas: 'Fin de turno correcto'
    })
  });
  assert.equal(end1Ok.status, 200);
  const end1Data = await end1Ok.json();
  assert.equal(end1Data.activeShift, null);
  assert.equal(end1Data.closedShift.ventasCount, 2);
  assert.equal(end1Data.closedShift.totalVendido, expectedTotalSales);
  assert.equal(end1Data.closedShift.dineroCierre, expectedTotalSales);

  const c1AfterEndRes = await fetch(`${baseUrl}/api/shifts/current-sales`, {
    headers: authHeaders(c1ReloginCookie)
  });
  assert.equal(c1AfterEndRes.status, 200);
  const c1AfterEnd = await c1AfterEndRes.json();
  assert.equal(c1AfterEnd.activeShift, null);
  assert.equal(c1AfterEnd.sales.length, 0);

  // El stock en sistema se actualizó exactamente al valor del reconteo final
  const prodsAfter = await (await fetch(`${baseUrl}/api/products`, { headers: authHeaders(c2Cookie) })).json();
  const updatedFirst = prodsAfter.find((p) => p.id === firstProd.id);
  assert.equal(updatedFirst.stock, firstProd.stock - 2);

  // Ahora Cajera 2 ingresa conteo exacto actualizado y 0 CUP inicial -> inicia turno
  const countedUpdated = prodsAfter
    .filter((p) => p.controlarStock && p.stock > 0)
    .map((p) => ({ id: p.id, cantidadContada: p.stock }));
  const start2Ok = await fetch(`${baseUrl}/api/shifts/start`, {
    method: 'POST',
    headers: authHeaders(c2Cookie, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ countedItems: countedUpdated, fondoInicial: 0 })
  });
  assert.equal(start2Ok.status, 200);
  const start2Data = await start2Ok.json();
  assert.equal(start2Data.activeShift.nombreCompleto, 'María López');
  assert.equal(start2Data.activeShift.fondoInicial, 0);
  assert.equal(start2Data.activeShift.chequeoInventario.conDiferencias, 0);
});
