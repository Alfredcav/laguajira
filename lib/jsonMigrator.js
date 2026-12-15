const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('./db');

function readJsonReadOnly(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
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

function safeIso(val, fallbackIso = new Date().toISOString()) {
  if (!val) return fallbackIso;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? fallbackIso : d.toISOString();
}

/**
 * Migra de forma idempotente y en solo-lectura los archivos JSON existentes hacia PostgreSQL.
 * Nunca elimina ni modifica los archivos JSON originales ni sobrescribe registros ya existentes en PostgreSQL.
 */
async function migrateJsonToPostgres(dataDir, { force = false } = {}) {
  if (!force && process.env.TPV_SKIP_JSON_MIGRATION === '1') {
    return { skipped: true, reason: 'TPV_SKIP_JSON_MIGRATION=1', counts: {} };
  }

  const resolvedDir = path.resolve(dataDir);
  const paths = {
    config: path.join(resolvedDir, 'config.json'),
    categories: path.join(resolvedDir, 'categorias.json'),
    products: path.join(resolvedDir, 'productos.json'),
    users: path.join(resolvedDir, 'usuarios.json'),
    shifts: path.join(resolvedDir, 'turnos.json'),
    sales: path.join(resolvedDir, 'ventas.json'),
    movements: path.join(resolvedDir, 'movimientos_inventario.json')
  };

  return db.withTransaction(async (client) => {
    await client.query('INSERT INTO config (id) VALUES (1) ON CONFLICT (id) DO NOTHING');
    const cfgRes = await client.query('SELECT * FROM config WHERE id = 1 FOR UPDATE');
    const currentCfg = cfgRes.rows[0];

    if (!force && currentCfg?.json_migrated_at) {
      return {
        skipped: true,
        alreadyMigratedAt: currentCfg.json_migrated_at,
        counts: {}
      };
    }

    const counts = {
      categories: 0,
      products: 0,
      users: 0,
      shifts: 0,
      sales: 0,
      saleItems: 0,
      movements: 0,
      configUpdated: false
    };

    // 1. Configuración
    const rawCfg = readJsonReadOnly(paths.config, null);
    if (rawCfg && typeof rawCfg === 'object') {
      const countsRes = await client.query(`
        SELECT
          (SELECT COUNT(*)::int FROM products) AS products_cnt,
          (SELECT COUNT(*)::int FROM users) AS users_cnt,
          (SELECT COUNT(*)::int FROM sales) AS sales_cnt
      `);
      const existingData = countsRes.rows[0];
      const dbIsEmpty =
        existingData.products_cnt === 0 &&
        existingData.users_cnt === 0 &&
        existingData.sales_cnt === 0;

      if (dbIsEmpty) {
        const nextTicket = Math.max(
          Number(currentCfg.next_ticket_number || 1),
          Number.isInteger(rawCfg.nextTicketNumber) && rawCfg.nextTicketNumber > 0
            ? rawCfg.nextTicketNumber
            : 1
        );
        await client.query(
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
             updated_at = NOW()
           WHERE id = 1`,
          [
            typeof rawCfg.businessName === 'string' ? rawCfg.businessName.trim() || 'La Guajira' : currentCfg.business_name,
            typeof rawCfg.subtitle === 'string' ? rawCfg.subtitle.trim() : currentCfg.subtitle,
            typeof rawCfg.taxId === 'string' ? rawCfg.taxId.trim() : currentCfg.tax_id,
            typeof rawCfg.address === 'string' ? rawCfg.address.trim() : currentCfg.address,
            typeof rawCfg.phone === 'string' ? rawCfg.phone.trim() : currentCfg.phone,
            typeof rawCfg.currencySymbol === 'string' ? rawCfg.currencySymbol.trim() || 'CUP' : currentCfg.currency_symbol,
            rawCfg.currencyPosition === 'before' ? 'before' : 'after',
            rawCfg.ticketFormat === 'a4' ? 'a4' : 'ticket80',
            typeof rawCfg.ticketFooter === 'string' ? rawCfg.ticketFooter.trim() : currentCfg.ticket_footer,
            nextTicket,
            rawCfg.allowNegativeStock !== undefined ? Boolean(rawCfg.allowNegativeStock) : currentCfg.allow_negative_stock
          ]
        );
        counts.configUpdated = true;
      }
    }

    // 2. Categorías (incluyendo las referenciadas en productos.json)
    const rawCats = readJsonReadOnly(paths.categories, []);
    const rawProds = readJsonReadOnly(paths.products, []);
    const catEntries = [];

    if (Array.isArray(rawCats)) {
      for (const c of rawCats) {
        const nombre = String(c?.nombre || '').trim();
        if (!nombre) continue;
        catEntries.push({
          id: String(c.id || crypto.randomUUID()),
          nombre,
          creadoEn: safeIso(c.creadoEn),
          actualizadoEn: c.actualizadoEn ? safeIso(c.actualizadoEn) : null
        });
      }
    }
    if (Array.isArray(rawProds)) {
      for (const p of rawProds) {
        const cat = String(p?.categoria || '').trim();
        if (cat) {
          catEntries.push({
            id: crypto.randomUUID(),
            nombre: cat,
            creadoEn: safeIso(p.creadoEn),
            actualizadoEn: null
          });
        }
      }
    }

    for (const c of catEntries) {
      const ins = await client.query(
        `INSERT INTO categories (id, nombre, creado_en, actualizado_en)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING`,
        [c.id, c.nombre, c.creadoEn, c.actualizadoEn]
      );
      counts.categories += ins.rowCount;
    }

    // 3. Productos
    if (Array.isArray(rawProds)) {
      for (const p of rawProds) {
        if (!p || !p.producto) continue;
        const hasStockFields = p.controlarStock !== undefined || p.stock !== undefined;
        const controlarStock = p.controlarStock !== undefined ? Boolean(p.controlarStock) : hasStockFields;
        const ins = await client.query(
          `INSERT INTO products (
             id, producto, precio, precio_costo, descripcion, categoria, imagen,
             activo, controlar_stock, stock, stock_minimo, unidad, creado_en, actualizado_en
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
           ON CONFLICT (id) DO NOTHING`,
          [
            String(p.id || crypto.randomUUID()),
            String(p.producto).trim(),
            roundCurrency(p.precio),
            roundCurrency(p.precioCosto ?? 0),
            String(p.descripcion || '').trim(),
            String(p.categoria || '').trim(),
            p.imagen ? String(p.imagen).trim() : '',
            p.activo !== false,
            controlarStock,
            roundQty(p.stock ?? 0),
            Math.max(0, roundQty(p.stockMinimo ?? 5)),
            String(p.unidad || 'ud.').trim() || 'ud.',
            safeIso(p.creadoEn),
            safeIso(p.actualizadoEn || p.creadoEn)
          ]
        );
        counts.products += ins.rowCount;
      }
    }

    // 4. Usuarios
    const rawUsers = readJsonReadOnly(paths.users, []);
    if (Array.isArray(rawUsers)) {
      for (const u of rawUsers) {
        if (!u || !u.usuario || !u.contrasenaHash) continue;
        const rol = ['Administrador', 'Almacenero', 'Cajera', 'Camarero', 'Cocinero', 'Bartender'].includes(u.rol)
          ? u.rol
          : 'Cajera';
        const ins = await client.query(
          `INSERT INTO users (
             id, nombre, apellido, correo, usuario, rol, activo, contrasena_hash, creado_en, actualizado_en
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT DO NOTHING`,
          [
            String(u.id || crypto.randomUUID()),
            String(u.nombre || '').trim() || u.usuario,
            String(u.apellido || '').trim() || '-',
            String(u.correo || `${u.usuario}@local`).trim(),
            String(u.usuario).trim(),
            rol,
            u.activo !== false,
            String(u.contrasenaHash),
            safeIso(u.creadoEn),
            safeIso(u.actualizadoEn || u.creadoEn)
          ]
        );
        counts.users += ins.rowCount;
      }
    }

    // 5. Turnos (historial + turno activo si no hay otro activo en PG)
    const rawShifts = readJsonReadOnly(paths.shifts, { activeShift: null, history: [] });
    const shiftsToInsert = [];
    if (rawShifts && typeof rawShifts === 'object') {
      if (Array.isArray(rawShifts.history)) {
        for (const h of rawShifts.history) {
          if (h && h.id) shiftsToInsert.push(h);
        }
      }
      if (rawShifts.activeShift && rawShifts.activeShift.id) {
        shiftsToInsert.push(rawShifts.activeShift);
      }
    }

    for (const sh of shiftsToInsert) {
      const ins = await client.query(
        `INSERT INTO shifts (
           id, user_id, usuario, nombre_completo, rol, fecha_inicio, fecha_fin,
           fondo_inicial, ventas_count, total_vendido, dinero_cierre, cerrado_por,
           notas, chequeo_inventario, reconteos, reconteo_final
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb,$16::jsonb)
         ON CONFLICT DO NOTHING`,
        [
          String(sh.id),
          String(sh.userId || ''),
          String(sh.usuario || ''),
          String(sh.nombreCompleto || sh.usuario || ''),
          String(sh.rol || 'Cajera'),
          safeIso(sh.fechaInicio),
          sh.fechaFin ? safeIso(sh.fechaFin) : null,
          roundCurrency(sh.fondoInicial ?? 0),
          Math.max(0, Math.floor(Number(sh.ventasCount || 0))),
          roundCurrency(sh.totalVendido ?? 0),
          sh.dineroCierre !== undefined && sh.dineroCierre !== null ? roundCurrency(sh.dineroCierre) : null,
          sh.cerradoPor ? String(sh.cerradoPor) : null,
          String(sh.notas || ''),
          sh.chequeoInventario ? JSON.stringify(sh.chequeoInventario) : null,
          JSON.stringify(Array.isArray(sh.reconteos) ? sh.reconteos : []),
          sh.reconteoFinal ? JSON.stringify(sh.reconteoFinal) : null
        ]
      );
      counts.shifts += ins.rowCount;
    }

    // 6. Ventas + artículos de cada venta
    const rawSales = readJsonReadOnly(paths.sales, []);
    if (Array.isArray(rawSales)) {
      for (const s of rawSales) {
        if (!s || !s.id || !s.numeroTicket) continue;
        const ins = await client.query(
          `INSERT INTO sales (
             id, numero_ticket, fecha, total, metodo_pago, efectivo_recibido, cambio,
             notas, vendedor, turno_id, pdf_archivo, pdf_url, pdf_path,
             es_cierre_reconteo, es_reconteo_inventario, editado_en, editado_por
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
           ON CONFLICT (id) DO NOTHING
           RETURNING id`,
          [
            String(s.id),
            String(s.numeroTicket),
            safeIso(s.fecha),
            roundCurrency(s.total),
            String(s.metodoPago || 'efectivo'),
            s.efectivoRecibido !== null && s.efectivoRecibido !== undefined ? roundCurrency(s.efectivoRecibido) : null,
            s.cambio !== null && s.cambio !== undefined ? roundCurrency(s.cambio) : null,
            String(s.notas || ''),
            String(s.vendedor || ''),
            s.turnoId ? String(s.turnoId) : null,
            String(s.pdfArchivo || ''),
            String(s.pdfUrl || ''),
            String(s.pdfPath || ''),
            Boolean(s.esCierreReconteo),
            Boolean(s.esReconteoInventario),
            s.editadoEn ? safeIso(s.editadoEn) : null,
            s.editadoPor ? String(s.editadoPor) : null
          ]
        );
        if (ins.rowCount > 0) {
          counts.sales += 1;
          const items = Array.isArray(s.items) ? s.items : [];
          for (let i = 0; i < items.length; i++) {
            const it = items[i];
            if (!it) continue;
            await client.query(
              `INSERT INTO sale_items (
                 sale_id, item_order, product_id, producto, descripcion, precio, cantidad, subtotal
               ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
              [
                String(s.id),
                i,
                it.id ? String(it.id) : null,
                String(it.producto || ''),
                String(it.descripcion || ''),
                roundCurrency(it.precio),
                roundQty(it.cantidad),
                roundCurrency(it.subtotal ?? Number(it.precio || 0) * Number(it.cantidad || 0))
              ]
            );
            counts.saleItems += 1;
          }
        }
      }
    }

    // 7. Movimientos de inventario
    const rawMovements = readJsonReadOnly(paths.movements, []);
    if (Array.isArray(rawMovements)) {
      for (const m of rawMovements) {
        if (!m || !m.id) continue;
        const ins = await client.query(
          `INSERT INTO inventory_movements (
             id, fecha, producto_id, producto, tipo, cantidad, stock_anterior, stock_nuevo, referencia, motivo
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT (id) DO NOTHING`,
          [
            String(m.id),
            safeIso(m.fecha),
            m.productoId ? String(m.productoId) : null,
            String(m.producto || ''),
            String(m.tipo || 'ajuste'),
            roundQty(m.cantidad),
            roundQty(m.stockAnterior),
            roundQty(m.stockNuevo),
            String(m.referencia || ''),
            String(m.motivo || '')
          ]
        );
        counts.movements += ins.rowCount;
      }
    }

    await client.query('UPDATE config SET json_migrated_at = NOW(), updated_at = NOW() WHERE id = 1');

    return {
      skipped: false,
      counts
    };
  });
}

module.exports = {
  migrateJsonToPostgres
};
