const crypto = require('node:crypto');
const db = require('./db');

function roundQty(num) {
  const n = Number(num);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

function roundQtyPrecise(num) {
  const n = Number(num);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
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

const ELABORATION_UNITS = ['kg', 'g', 'libra', 'ml', 'ud.'];
const WEIGHT_UNIT_TO_GRAMS = {
  g: 1,
  kg: 1000,
  libra: 453.592
};

function normalizeElaborationUnit(raw, { required = false, fallback = 'kg' } = {}) {
  const cleaned = String(raw ?? '').trim().toLowerCase();
  if (!cleaned) {
    if (required) {
      throw makeError(
        400,
        `La unidad de medida es obligatoria. Opciones permitidas: ${ELABORATION_UNITS.join(', ')}.`
      );
    }
    return fallback;
  }
  const normalized =
    cleaned === 'lb' || cleaned === 'lbs' || cleaned === 'libras'
      ? 'libra'
      : cleaned === 'u' ||
          cleaned === 'ud' ||
          cleaned === 'uds' ||
          cleaned === 'unidad' ||
          cleaned === 'unidades'
        ? 'ud.'
        : cleaned;
  if (!ELABORATION_UNITS.includes(normalized)) {
    throw makeError(
      400,
      `Unidad de medida inválida ("${raw}"). Opciones permitidas: ${ELABORATION_UNITS.join(', ')}.`
    );
  }
  return normalized;
}

function computeUnitConversionFactor(fromUnit, toUnit) {
  const from = String(fromUnit || '').trim().toLowerCase();
  const to = String(toUnit || '').trim().toLowerCase();
  if (!from || !to || from === to) return 1;
  if (WEIGHT_UNIT_TO_GRAMS[from] && WEIGHT_UNIT_TO_GRAMS[to]) {
    const ratio = WEIGHT_UNIT_TO_GRAMS[from] / WEIGHT_UNIT_TO_GRAMS[to];
    return Math.round((ratio + Number.EPSILON) * 1e6) / 1e6;
  }
  return null;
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

// --- Mappers -----------------------------------------------------------------

function mapElaborationCategoryRow(row) {
  return {
    id: row.id,
    nombre: row.nombre,
    imagen: row.imagen || '',
    creadoEn: toIso(row.creado_en),
    actualizadoEn: toIso(row.actualizado_en)
  };
}

function mapIngredientStockRow(row) {
  return {
    id: row.id,
    codigo: row.codigo,
    nombre: row.nombre,
    categoria: row.categoria || '',
    unidadMedida: row.unidad_medida || 'g',
    precioCosto: roundCurrency(row.precio_costo),
    stock: roundQty(row.stock),
    stockMinimo: Math.max(0, roundQty(row.stock_minimo)),
    activo: Boolean(row.activo),
    version: Number(row.version ?? 1),
    creadoEn: toIso(row.creado_en),
    actualizadoEn: toIso(row.actualizado_en)
  };
}

function mapIngredientMovementRow(row) {
  return {
    id: row.id,
    fecha: toIso(row.fecha),
    ingredientId: row.ingredient_id,
    productoNombre: row.ingrediente_nombre,
    ingredienteNombre: row.ingrediente_nombre,
    tipo: row.tipo,
    cantidad: roundQty(row.cantidad),
    stockAnterior: roundQty(row.stock_anterior),
    stockNuevo: roundQty(row.stock_nuevo),
    costeUnitario: roundCurrency(row.coste_unitario),
    referencia: row.referencia || '',
    motivo: row.motivo || '',
    usuarioId: row.usuario_id || '',
    usuarioNombre: row.usuario_nombre || ''
  };
}

function mapRecipeItemRow(row) {
  const cantidad = roundQtyPrecise(row.cantidad);
  const factorConversion = Number(row.factor_conversion || 1);
  const precioCosto = roundCurrency(row.ing_precio_costo ?? 0);
  const cantidadInventario = roundQtyPrecise(cantidad * factorConversion);
  return {
    id: row.id,
    elaboratedProductId: row.elaborated_product_id,
    ingredientId: row.ingredient_id,
    ingredienteNombre: row.ing_nombre || '',
    ingredienteCodigo: row.ing_codigo || '',
    ingredienteUnidad: row.ing_unidad_medida || 'g',
    ingredienteStockActual: roundQty(row.ing_stock ?? 0),
    ingredientePrecioCosto: precioCosto,
    cantidad,
    unidadMedida: row.unidad_medida || row.ing_unidad_medida || 'g',
    factorConversion,
    cantidadInventario,
    costeParcial: roundCurrency(cantidadInventario * precioCosto),
    notas: row.notas || ''
  };
}

function mapElaboratedRow(row, ingredients = []) {
  return {
    id: row.id,
    codigo: row.codigo,
    nombre: row.nombre,
    categoria: row.categoria || '',
    descripcion: row.descripcion || '',
    imagen: row.imagen || '',
    unidadMedida: row.unidad_medida || 'ud.',
    modoProduccion: 'bajo_demanda',
    rendimientoReceta: Math.max(0.001, roundQty(row.rendimiento_receta ?? 1)),
    precioVenta: roundCurrency(row.precio_venta),
    costeProduccion: roundCurrency(row.coste_produccion),
    requiereCocina: Boolean(row.requiere_cocina),
    destinoKds: row.destino_kds === 'bar' ? 'bar' : 'cocina',
    disponibleTpv: Boolean(row.disponible_tpv),
    disponibleRestaurante: Boolean(row.disponible_restaurante),
    activo: Boolean(row.activo),
    version: Number(row.version ?? 1),
    creadoEn: toIso(row.creado_en),
    actualizadoEn: toIso(row.actualizado_en),
    ingredientes: ingredients
  };
}

function computeUnitRecipeCost(ingredients, rendimientoReceta = 1) {
  const yieldQty = Number(rendimientoReceta);
  if (!Number.isFinite(yieldQty) || yieldQty <= 0) return 0;
  const totalBatchCost = (ingredients || []).reduce(
    (sum, ing) =>
      sum +
      Number(ing.cantidadInventario ?? ing.cantidadFisica ?? 0) *
        Number(ing.ingredientePrecioCosto || 0),
    0
  );
  return roundCurrency(totalBatchCost / yieldQty);
}

// --- Categorías independientes de Elaboración --------------------------------

async function getElaborationCategories(runner = db) {
  const res = await runner.query(
    'SELECT * FROM elaboration_categories ORDER BY LOWER(nombre) ASC, nombre ASC'
  );
  return res.rows.map(mapElaborationCategoryRow);
}

async function createElaborationCategory(input) {
  const nombre = String(
    typeof input === 'string' ? input : input?.nombre || ''
  ).trim();
  const imagen =
    typeof input === 'object' && input !== null ? String(input.imagen || '').trim() : '';

  if (!nombre) {
    throw makeError(400, 'El nombre de la categoría de elaboración es obligatorio.');
  }
  if (nombre.length > 40) {
    throw makeError(400, 'El nombre de la categoría no puede superar 40 caracteres.');
  }

  return db.withTransaction(async (client) => {
    const dup = await client.query(
      'SELECT id FROM elaboration_categories WHERE LOWER(nombre) = LOWER($1)',
      [nombre]
    );
    if (dup.rowCount > 0) {
      throw makeError(409, `Ya existe una categoría de elaboración llamada "${nombre}".`);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const res = await client.query(
      `INSERT INTO elaboration_categories (id, nombre, imagen, creado_en, actualizado_en)
       VALUES ($1, $2, $3, $4, $4)
       RETURNING *`,
      [id, nombre, imagen, now]
    );
    return mapElaborationCategoryRow(res.rows[0]);
  });
}

async function updateElaborationCategory(id, input) {
  const nombre = String(
    typeof input === 'string' ? input : input?.nombre || ''
  ).trim();
  const hasImagen = typeof input === 'object' && input !== null && input.imagen !== undefined;
  const imagen = hasImagen ? String(input.imagen || '').trim() : null;

  if (!nombre) {
    throw makeError(400, 'El nombre de la categoría de elaboración es obligatorio.');
  }
  if (nombre.length > 40) {
    throw makeError(400, 'El nombre de la categoría no puede superar 40 caracteres.');
  }

  return db.withTransaction(async (client) => {
    const curRes = await client.query(
      'SELECT * FROM elaboration_categories WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (curRes.rowCount === 0) return null;
    const prev = mapElaborationCategoryRow(curRes.rows[0]);

    const dup = await client.query(
      'SELECT id FROM elaboration_categories WHERE LOWER(nombre) = LOWER($1) AND id <> $2',
      [nombre, id]
    );
    if (dup.rowCount > 0) {
      throw makeError(409, `Ya existe otra categoría de elaboración llamada "${nombre}".`);
    }

    const nextImagen = hasImagen ? imagen : prev.imagen;
    const res = await client.query(
      `UPDATE elaboration_categories
       SET nombre = $1,
           imagen = $2,
           actualizado_en = NOW()
       WHERE id = $3
       RETURNING *`,
      [nombre, nextImagen, id]
    );

    if (prev.nombre !== nombre) {
      await client.query(
        'UPDATE elaboration_ingredients SET categoria = $1, actualizado_en = NOW() WHERE LOWER(categoria) = LOWER($2)',
        [nombre, prev.nombre]
      );
    }

    return mapElaborationCategoryRow(res.rows[0]);
  });
}

async function deleteElaborationCategory(id) {
  return db.withTransaction(async (client) => {
    const curRes = await client.query(
      'SELECT * FROM elaboration_categories WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (curRes.rowCount === 0) return null;
    const removed = mapElaborationCategoryRow(curRes.rows[0]);

    await client.query(
      "UPDATE elaboration_ingredients SET categoria = '', actualizado_en = NOW() WHERE LOWER(categoria) = LOWER($1)",
      [removed.nombre]
    );
    await client.query('DELETE FROM elaboration_categories WHERE id = $1', [id]);
    return removed;
  });
}

// --- Categorías independientes de Recetas (Cat. Recetas) ---------------------

async function getRecipeCategories(runner = db) {
  const res = await runner.query(
    'SELECT * FROM elaboration_recipe_categories ORDER BY LOWER(nombre) ASC, nombre ASC'
  );
  return res.rows.map(mapElaborationCategoryRow);
}

async function createRecipeCategory(input) {
  const nombre = String(
    typeof input === 'string' ? input : input?.nombre || ''
  ).trim();
  const imagen =
    typeof input === 'object' && input !== null ? String(input.imagen || '').trim() : '';

  if (!nombre) {
    throw makeError(400, 'El nombre de la categoría de recetas es obligatorio.');
  }
  if (nombre.length > 40) {
    throw makeError(400, 'El nombre de la categoría no puede superar 40 caracteres.');
  }

  return db.withTransaction(async (client) => {
    const dup = await client.query(
      'SELECT id FROM elaboration_recipe_categories WHERE LOWER(nombre) = LOWER($1)',
      [nombre]
    );
    if (dup.rowCount > 0) {
      throw makeError(409, `Ya existe una categoría de recetas llamada "${nombre}".`);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const res = await client.query(
      `INSERT INTO elaboration_recipe_categories (id, nombre, imagen, creado_en, actualizado_en)
       VALUES ($1, $2, $3, $4, $4)
       RETURNING *`,
      [id, nombre, imagen, now]
    );
    return mapElaborationCategoryRow(res.rows[0]);
  });
}

async function updateRecipeCategory(id, input) {
  const nombre = String(
    typeof input === 'string' ? input : input?.nombre || ''
  ).trim();
  const hasImagen = typeof input === 'object' && input !== null && input.imagen !== undefined;
  const imagen = hasImagen ? String(input.imagen || '').trim() : null;

  if (!nombre) {
    throw makeError(400, 'El nombre de la categoría de recetas es obligatorio.');
  }
  if (nombre.length > 40) {
    throw makeError(400, 'El nombre de la categoría no puede superar 40 caracteres.');
  }

  return db.withTransaction(async (client) => {
    const curRes = await client.query(
      'SELECT * FROM elaboration_recipe_categories WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (curRes.rowCount === 0) return null;
    const prev = mapElaborationCategoryRow(curRes.rows[0]);

    const dup = await client.query(
      'SELECT id FROM elaboration_recipe_categories WHERE LOWER(nombre) = LOWER($1) AND id <> $2',
      [nombre, id]
    );
    if (dup.rowCount > 0) {
      throw makeError(409, `Ya existe otra categoría de recetas llamada "${nombre}".`);
    }

    const nextImagen = hasImagen ? imagen : prev.imagen;
    const res = await client.query(
      `UPDATE elaboration_recipe_categories
       SET nombre = $1,
           imagen = $2,
           actualizado_en = NOW()
       WHERE id = $3
       RETURNING *`,
      [nombre, nextImagen, id]
    );

    if (prev.nombre !== nombre) {
      await client.query(
        'UPDATE elaborated_products SET categoria = $1, actualizado_en = NOW() WHERE LOWER(categoria) = LOWER($2)',
        [nombre, prev.nombre]
      );
    }

    return mapElaborationCategoryRow(res.rows[0]);
  });
}

async function deleteRecipeCategory(id) {
  return db.withTransaction(async (client) => {
    const curRes = await client.query(
      'SELECT * FROM elaboration_recipe_categories WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (curRes.rowCount === 0) return null;
    const removed = mapElaborationCategoryRow(curRes.rows[0]);

    await client.query(
      "UPDATE elaborated_products SET categoria = '', actualizado_en = NOW() WHERE LOWER(categoria) = LOWER($1)",
      [removed.nombre]
    );
    await client.query('DELETE FROM elaboration_recipe_categories WHERE id = $1', [id]);
    return removed;
  });
}

// --- Inventario independiente de Elaboración (Insumos / Materias primas) -----

async function insertIngredientMovementInTx(client, m) {
  const res = await client.query(
    `INSERT INTO elaboration_ingredient_movements (
       id, fecha, ingredient_id, ingrediente_nombre, tipo, cantidad,
       stock_anterior, stock_nuevo, coste_unitario, referencia, motivo,
       usuario_id, usuario_nombre
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     RETURNING *`,
    [
      m.id || crypto.randomUUID(),
      m.fecha,
      m.ingredientId,
      m.ingredienteNombre,
      m.tipo,
      roundQty(m.cantidad),
      roundQty(m.stockAnterior),
      roundQty(m.stockNuevo),
      roundCurrency(m.costeUnitario ?? 0),
      String(m.referencia || ''),
      String(m.motivo || ''),
      String(m.usuarioId || ''),
      String(m.usuarioNombre || '')
    ]
  );
  return mapIngredientMovementRow(res.rows[0]);
}

async function getElaborationIngredients({ onlyActive = false } = {}, runner = db) {
  const whereSql = onlyActive ? 'WHERE activo = TRUE' : '';
  const res = await runner.query(
    `SELECT * FROM elaboration_ingredients ${whereSql} ORDER BY nombre ASC`
  );
  return res.rows.map(mapIngredientStockRow);
}

async function getElaborationIngredientById(id, runner = db) {
  const res = await runner.query('SELECT * FROM elaboration_ingredients WHERE id = $1', [id]);
  if (res.rowCount === 0) return null;
  return mapIngredientStockRow(res.rows[0]);
}

async function createElaborationIngredient(input, user) {
  const nombre = String(input?.nombre || '').trim();
  if (!nombre) throw makeError(400, 'El nombre del insumo de elaboración es obligatorio.');

  const rawCodigo = String(input?.codigo || '').trim();
  const codigo = rawCodigo || `INS-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const precioCosto = Number(input?.precioCosto ?? 0);
  if (!Number.isFinite(precioCosto) || precioCosto < 0) {
    throw makeError(400, 'El coste unitario debe ser mayor o igual a 0.');
  }
  const stockInicial =
    input?.stock !== undefined && input?.stock !== '' ? Number(input.stock) : 0;
  if (!Number.isFinite(stockInicial) || stockInicial < 0) {
    throw makeError(400, 'El stock inicial debe ser mayor o igual a 0.');
  }
  const stockMinimo =
    input?.stockMinimo !== undefined && input?.stockMinimo !== ''
      ? Number(input.stockMinimo)
      : 0;
  if (!Number.isFinite(stockMinimo) || stockMinimo < 0) {
    throw makeError(400, 'El stock mínimo debe ser mayor o igual a 0.');
  }

  const unidadMedida = normalizeElaborationUnit(input?.unidadMedida, { fallback: 'kg' });

  return db.withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `elab_ing_name:${nombre.toLowerCase()}`
    ]);

    const dupName = await client.query(
      'SELECT id FROM elaboration_ingredients WHERE LOWER(BTRIM(nombre)) = LOWER($1) LIMIT 1',
      [nombre]
    );
    if (dupName.rowCount > 0) {
      throw makeError(409, `Ya existe un insumo de elaboración llamado "${nombre}".`);
    }

    const dup = await client.query(
      'SELECT id FROM elaboration_ingredients WHERE LOWER(codigo) = LOWER($1)',
      [codigo]
    );
    if (dup.rowCount > 0) {
      throw makeError(409, `Ya existe un insumo de elaboración con el código "${codigo}".`);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const res = await client.query(
      `INSERT INTO elaboration_ingredients (
         id, codigo, nombre, categoria, unidad_medida, precio_costo,
         stock, stock_minimo, activo, version, creado_en, actualizado_en
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,1,$10,$10)
       RETURNING *`,
      [
        id,
        codigo,
        nombre,
        String(input?.categoria || '').trim(),
        unidadMedida,
        roundCurrency(precioCosto),
        roundQty(stockInicial),
        roundQty(stockMinimo),
        input?.activo !== false,
        now
      ]
    );

    if (stockInicial > 0) {
      await insertIngredientMovementInTx(client, {
        fecha: now,
        ingredientId: id,
        ingredienteNombre: nombre,
        tipo: 'entrada',
        cantidad: stockInicial,
        stockAnterior: 0,
        stockNuevo: stockInicial,
        costeUnitario: precioCosto,
        referencia: codigo,
        motivo: 'Stock inicial de elaboración',
        usuarioId: user?.id || '',
        usuarioNombre: userDisplayName(user)
      });
    }

    return mapIngredientStockRow(res.rows[0]);
  });
}

async function recalculateAffectedProductsCostInTx(client, ingredientId) {
  const prodIdsRes = await client.query(
    'SELECT DISTINCT elaborated_product_id FROM elaboration_recipe_items WHERE ingredient_id = $1',
    [ingredientId]
  );
  if (prodIdsRes.rowCount === 0) return;

  const prodIds = prodIdsRes.rows.map((r) => r.elaborated_product_id);
  const ingMap = await fetchRecipeItemsGrouped(client, prodIds);
  const prodRes = await client.query(
    'SELECT id, rendimiento_receta FROM elaborated_products WHERE id = ANY($1::text[])',
    [prodIds]
  );
  for (const p of prodRes.rows) {
    const ings = ingMap.get(p.id) || [];
    const nextCost = computeUnitRecipeCost(ings, p.rendimiento_receta);
    await client.query(
      'UPDATE elaborated_products SET coste_produccion = $1, actualizado_en = NOW() WHERE id = $2',
      [nextCost, p.id]
    );
  }
}

async function updateElaborationIngredient(id, input) {
  return db.withTransaction(async (client) => {
    const curRes = await client.query(
      'SELECT * FROM elaboration_ingredients WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (curRes.rowCount === 0) return null;
    const prev = mapIngredientStockRow(curRes.rows[0]);

    const nombre = input?.nombre !== undefined ? String(input.nombre).trim() : prev.nombre;
    if (!nombre) throw makeError(400, 'El nombre del insumo es obligatorio.');

    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `elab_ing_name:${nombre.toLowerCase()}`
    ]);
    const dupName = await client.query(
      'SELECT id FROM elaboration_ingredients WHERE LOWER(BTRIM(nombre)) = LOWER($1) AND id <> $2 LIMIT 1',
      [nombre, id]
    );
    if (dupName.rowCount > 0) {
      throw makeError(409, `Ya existe otro insumo de elaboración llamado "${nombre}".`);
    }

    const codigo = input?.codigo !== undefined ? String(input.codigo).trim() : prev.codigo;
    if (!codigo) throw makeError(400, 'El código del insumo es obligatorio.');

    if (codigo.toLowerCase() !== prev.codigo.toLowerCase()) {
      const dup = await client.query(
        'SELECT id FROM elaboration_ingredients WHERE LOWER(codigo) = LOWER($1) AND id <> $2',
        [codigo, id]
      );
      if (dup.rowCount > 0) {
        throw makeError(409, `Ya existe otro insumo con el código "${codigo}".`);
      }
    }

    const precioCosto =
      input?.precioCosto !== undefined ? Number(input.precioCosto) : prev.precioCosto;
    if (!Number.isFinite(precioCosto) || precioCosto < 0) {
      throw makeError(400, 'El coste unitario debe ser mayor o igual a 0.');
    }
    const stockMinimo =
      input?.stockMinimo !== undefined ? Number(input.stockMinimo) : prev.stockMinimo;
    if (!Number.isFinite(stockMinimo) || stockMinimo < 0) {
      throw makeError(400, 'El stock mínimo debe ser mayor o igual a 0.');
    }

    const unidadMedida =
      input?.unidadMedida !== undefined
        ? normalizeElaborationUnit(input.unidadMedida, { required: true })
        : prev.unidadMedida;

    const res = await client.query(
      `UPDATE elaboration_ingredients
       SET codigo = $1,
           nombre = $2,
           categoria = $3,
           unidad_medida = $4,
           precio_costo = $5,
           stock_minimo = $6,
           activo = $7,
           version = version + 1,
           actualizado_en = NOW()
       WHERE id = $8
       RETURNING *`,
      [
        codigo,
        nombre,
        input?.categoria !== undefined ? String(input.categoria).trim() : prev.categoria,
        unidadMedida,
        roundCurrency(precioCosto),
        roundQty(stockMinimo),
        input?.activo !== undefined ? Boolean(input.activo) : prev.activo,
        id
      ]
    );

    if (unidadMedida !== prev.unidadMedida) {
      const recipeRes = await client.query(
        'SELECT id, unidad_medida FROM elaboration_recipe_items WHERE ingredient_id = $1',
        [id]
      );
      for (const r of recipeRes.rows) {
        const autoFactor = computeUnitConversionFactor(r.unidad_medida, unidadMedida);
        if (autoFactor !== null) {
          await client.query(
            'UPDATE elaboration_recipe_items SET factor_conversion = $1 WHERE id = $2',
            [autoFactor, r.id]
          );
        } else {
          await client.query(
            'UPDATE elaboration_recipe_items SET unidad_medida = $1, factor_conversion = 1 WHERE id = $2',
            [unidadMedida, r.id]
          );
        }
      }
      await recalculateAffectedProductsCostInTx(client, id);
    } else if (roundCurrency(precioCosto) !== prev.precioCosto) {
      await recalculateAffectedProductsCostInTx(client, id);
    }

    return mapIngredientStockRow(res.rows[0]);
  });
}

async function deleteElaborationIngredient(id) {
  return db.withTransaction(async (client) => {
    const existing = await getElaborationIngredientById(id, client);
    if (!existing) return null;

    const refs = await client.query(
      `SELECT
         (SELECT COUNT(*)::int FROM elaboration_recipe_items WHERE ingredient_id = $1) AS rec_cnt,
         (SELECT COUNT(*)::int FROM elaboration_ingredient_movements WHERE ingredient_id = $1) AS mov_cnt`,
      [id]
    );
    const counts = refs.rows[0];
    if (counts.rec_cnt > 0) {
      throw makeError(
        409,
        'No se puede eliminar este insumo porque está asignado en una o más recetas.'
      );
    }
    if (counts.mov_cnt > 0) {
      throw makeError(
        409,
        'No se puede eliminar este insumo porque tiene historial de movimientos. Puedes desactivarlo.'
      );
    }

    await client.query('DELETE FROM elaboration_ingredients WHERE id = $1', [id]);
    return existing;
  });
}

async function adjustElaborationIngredientStock(id, { mode, cantidad, motivo }, user) {
  const cleanMode = String(mode || '').trim().toLowerCase();
  if (!['entrada', 'salida', 'merma', 'desperdicio', 'ajuste'].includes(cleanMode)) {
    throw makeError(400, 'Tipo de movimiento inválido. Usa entrada, salida, merma, desperdicio o ajuste.');
  }
  const qty = Number(cantidad);
  if (!Number.isFinite(qty) || qty < 0 || (cleanMode !== 'ajuste' && qty <= 0)) {
    throw makeError(400, 'La cantidad indicada no es válida.');
  }

  return db.withTransaction(async (client) => {
    const curRes = await client.query(
      'SELECT * FROM elaboration_ingredients WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (curRes.rowCount === 0) return null;
    const ing = mapIngredientStockRow(curRes.rows[0]);

    const cfgRes = await client.query('SELECT allow_negative_stock FROM config WHERE id = 1');
    const allowNegativeStock = Boolean(cfgRes.rows[0]?.allow_negative_stock);

    const stockAnterior = ing.stock;
    let stockNuevo = stockAnterior;

    if (cleanMode === 'entrada') {
      stockNuevo = roundQty(stockAnterior + qty);
    } else if (cleanMode === 'salida' || cleanMode === 'merma' || cleanMode === 'desperdicio') {
      if (!allowNegativeStock && stockAnterior < qty) {
        throw makeError(
          409,
          `Existencias insuficientes de "${ing.nombre}" en Inventario de Elaboración (disponible: ${stockAnterior} ${ing.unidadMedida}, solicitado: ${qty} ${ing.unidadMedida}).`,
          'INSUFFICIENT_STOCK'
        );
      }
      stockNuevo = allowNegativeStock
        ? roundQty(stockAnterior - qty)
        : Math.max(0, roundQty(stockAnterior - qty));
    } else {
      stockNuevo = roundQty(qty);
    }

    const delta = roundQty(stockNuevo - stockAnterior);
    const now = new Date().toISOString();

    const updRes = await client.query(
      'UPDATE elaboration_ingredients SET stock = $1, version = version + 1, actualizado_en = $2 WHERE id = $3 RETURNING *',
      [stockNuevo, now, ing.id]
    );

    const defaultMotivos = {
      entrada: 'Entrada de insumo de elaboración',
      salida: 'Salida manual de elaboración',
      merma: 'Merma de elaboración',
      desperdicio: 'Desperdicio de elaboración',
      ajuste: 'Ajuste de inventario de elaboración'
    };

    const movement = await insertIngredientMovementInTx(client, {
      fecha: now,
      ingredientId: ing.id,
      ingredienteNombre: ing.nombre,
      tipo: cleanMode,
      cantidad: delta,
      stockAnterior,
      stockNuevo,
      costeUnitario: ing.precioCosto,
      referencia: ing.codigo,
      motivo: String(motivo || '').trim() || defaultMotivos[cleanMode],
      usuarioId: user?.id || '',
      usuarioNombre: userDisplayName(user)
    });

    return {
      ingredient: mapIngredientStockRow(updRes.rows[0]),
      movement
    };
  });
}

async function getElaborationMovements({ limit = 300, ingredientId = null } = {}, runner = db) {
  const safeLimit = Math.min(1000, Math.max(1, Number(limit) || 300));
  if (ingredientId) {
    const res = await runner.query(
      `SELECT * FROM elaboration_ingredient_movements
       WHERE ingredient_id = $1
       ORDER BY fecha DESC
       LIMIT $2`,
      [ingredientId, safeLimit]
    );
    return res.rows.map(mapIngredientMovementRow);
  }
  const res = await runner.query(
    'SELECT * FROM elaboration_ingredient_movements ORDER BY fecha DESC LIMIT $1',
    [safeLimit]
  );
  return res.rows.map(mapIngredientMovementRow);
}

async function getSoldElaboratedProducts({ limit = 500 } = {}, runner = db) {
  const safeLimit = Math.max(1, Math.min(2000, Number(limit) || 500));
  const res = await runner.query(
    `SELECT
       si.id,
       si.sale_id,
       si.elaborated_product_id,
       si.producto,
       si.precio,
       si.precio_costo,
       si.cantidad,
       si.subtotal,
       si.observaciones,
       s.numero_ticket,
       s.fecha,
       s.metodo_pago,
       s.vendedor,
       s.origen,
       s.mesa_nombre,
       s.area_nombre,
       ep.codigo AS elaborated_codigo,
       ep.categoria AS elaborated_categoria,
       ep.imagen AS elaborated_imagen
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     LEFT JOIN elaborated_products ep ON ep.id = si.elaborated_product_id
     WHERE si.item_type = 'elaborated' OR si.elaborated_product_id IS NOT NULL
     ORDER BY s.fecha DESC, si.item_order ASC
     LIMIT $1`,
    [safeLimit]
  );

  return res.rows.map((row) => {
    const precio = roundCurrency(row.precio);
    const precioCosto = roundCurrency(row.precio_costo);
    const cantidad = roundQty(row.cantidad);
    const subtotal = roundCurrency(row.subtotal);
    return {
      id: String(row.id),
      saleId: row.sale_id,
      numeroTicket: row.numero_ticket || '',
      fecha: toIso(row.fecha),
      elaboratedProductId: row.elaborated_product_id || null,
      codigo: row.elaborated_codigo || '',
      producto: row.producto || '',
      categoria: row.elaborated_categoria || '',
      imagen: row.elaborated_imagen || '',
      cantidad,
      precio,
      precioCosto,
      subtotal,
      utilidad: roundCurrency((precio - precioCosto) * cantidad),
      metodoPago: row.metodo_pago || 'efectivo',
      vendedor: row.vendedor || '',
      origen: row.origen || 'tpv',
      mesaNombre: row.mesa_nombre || '',
      areaNombre: row.area_nombre || '',
      observaciones: row.observaciones || ''
    };
  });
}

// --- Productos Elaborados y Recetas (siempre bajo demanda) -------------------

async function fetchRecipeItemsGrouped(runner, productIds = null) {
  let res;
  if (Array.isArray(productIds)) {
    if (productIds.length === 0) return new Map();
    res = await runner.query(
      `SELECT ri.*, ei.nombre AS ing_nombre, ei.codigo AS ing_codigo,
              ei.unidad_medida AS ing_unidad_medida, ei.stock AS ing_stock,
              ei.precio_costo AS ing_precio_costo
       FROM elaboration_recipe_items ri
       JOIN elaboration_ingredients ei ON ei.id = ri.ingredient_id
       WHERE ri.elaborated_product_id = ANY($1::text[])
       ORDER BY ei.nombre ASC`,
      [productIds]
    );
  } else {
    res = await runner.query(
      `SELECT ri.*, ei.nombre AS ing_nombre, ei.codigo AS ing_codigo,
              ei.unidad_medida AS ing_unidad_medida, ei.stock AS ing_stock,
              ei.precio_costo AS ing_precio_costo
       FROM elaboration_recipe_items ri
       JOIN elaboration_ingredients ei ON ei.id = ri.ingredient_id
       ORDER BY ei.nombre ASC`
    );
  }

  const byProd = new Map();
  for (const row of res.rows) {
    const mapped = mapRecipeItemRow(row);
    const list = byProd.get(mapped.elaboratedProductId) || [];
    list.push(mapped);
    byProd.set(mapped.elaboratedProductId, list);
  }
  return byProd;
}

function normalizeRecipePayload(rawIngredients) {
  if (!Array.isArray(rawIngredients)) return [];
  const seen = new Set();
  const list = [];
  for (const raw of rawIngredients) {
    if (!raw) continue;
    const ingredientId = String(raw.ingredientId || '').trim();
    const cantidad = Number(raw.cantidad);
    const hasExplicitFactor =
      raw.factorConversion !== undefined && raw.factorConversion !== null && raw.factorConversion !== '';
    const factorRaw = hasExplicitFactor ? Number(raw.factorConversion) : null;
    if (!ingredientId) {
      throw makeError(
        400,
        'Cada ingrediente de la receta debe seleccionarse desde el Inventario de Elaboración.'
      );
    }
    if (seen.has(ingredientId)) {
      throw makeError(400, 'No puedes repetir el mismo insumo dos veces en la misma receta.');
    }
    if (!Number.isFinite(cantidad) || cantidad <= 0) {
      throw makeError(400, 'La cantidad de cada ingrediente debe ser mayor que 0.');
    }
    if (hasExplicitFactor && (!Number.isFinite(factorRaw) || factorRaw <= 0)) {
      throw makeError(400, 'El factor de conversión debe ser mayor que 0.');
    }
    const unidadMedida = raw.unidadMedida
      ? normalizeElaborationUnit(raw.unidadMedida)
      : '';
    seen.add(ingredientId);
    list.push({
      ingredientId,
      cantidad: roundQtyPrecise(cantidad),
      unidadMedida,
      factorConversion: hasExplicitFactor
        ? Math.round((factorRaw + Number.EPSILON) * 1e6) / 1e6
        : null,
      notas: String(raw.notas || '').trim().slice(0, 140)
    });
  }
  return list;
}

async function validateAndResolveRecipeCost(client, ingredients, rendimientoReceta) {
  if (ingredients.length === 0) return { calculatedUnitCost: 0 };
  const ids = ingredients.map((i) => i.ingredientId);
  const ingRes = await client.query(
    'SELECT id, nombre, unidad_medida, precio_costo FROM elaboration_ingredients WHERE id = ANY($1::text[])',
    [ids]
  );
  const byId = new Map(ingRes.rows.map((r) => [r.id, r]));
  let totalBatchCost = 0;

  for (const ing of ingredients) {
    const stockItem = byId.get(ing.ingredientId);
    if (!stockItem) {
      throw makeError(
        400,
        `El insumo seleccionado (${ing.ingredientId}) no existe en el Inventario de Elaboración.`
      );
    }
    const stockUnit = stockItem.unidad_medida || 'kg';
    if (!ing.unidadMedida) {
      ing.unidadMedida = stockUnit;
    }
    if (ing.factorConversion === null || ing.factorConversion === undefined) {
      const autoFactor = computeUnitConversionFactor(ing.unidadMedida, stockUnit);
      if (autoFactor === null) {
        throw makeError(
          400,
          `No se puede convertir "${ing.unidadMedida}" a "${stockUnit}" para el insumo "${stockItem.nombre}". Selecciona una unidad compatible.`
        );
      }
      ing.factorConversion = autoFactor;
    }
    totalBatchCost += ing.cantidad * ing.factorConversion * Number(stockItem.precio_costo || 0);
  }

  return {
    calculatedUnitCost: roundCurrency(
      totalBatchCost / Math.max(0.001, Number(rendimientoReceta || 1))
    )
  };
}

async function getElaboratedProducts({ onlyActive = false, channel = null } = {}, runner = db) {
  const where = [];
  if (onlyActive) where.push('activo = TRUE');
  if (channel === 'tpv') where.push('disponible_tpv = TRUE');
  if (channel === 'restaurante') where.push('disponible_restaurante = TRUE');
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const res = await runner.query(
    `SELECT * FROM elaborated_products ${whereSql} ORDER BY nombre ASC`
  );
  const ids = res.rows.map((r) => r.id);
  const ingMap = await fetchRecipeItemsGrouped(runner, ids);

  return res.rows.map((row) => {
    const ings = ingMap.get(row.id) || [];
    const mapped = mapElaboratedRow(row, ings);
    mapped.costeRecetaActual =
      ings.length > 0 ? computeUnitRecipeCost(ings, mapped.rendimientoReceta) : mapped.costeProduccion;
    return mapped;
  });
}

async function getElaboratedProductById(id, runner = db) {
  const res = await runner.query('SELECT * FROM elaborated_products WHERE id = $1', [id]);
  if (res.rowCount === 0) return null;
  const ingMap = await fetchRecipeItemsGrouped(runner, [id]);
  const ings = ingMap.get(id) || [];
  const mapped = mapElaboratedRow(res.rows[0], ings);
  mapped.costeRecetaActual =
    ings.length > 0 ? computeUnitRecipeCost(ings, mapped.rendimientoReceta) : mapped.costeProduccion;
  return mapped;
}

async function createElaboratedProduct(input) {
  const nombre = String(input?.nombre || '').trim();
  if (!nombre) throw makeError(400, 'El nombre del producto elaborado es obligatorio.');

  const rendimientoReceta =
    input?.rendimientoReceta !== undefined && input?.rendimientoReceta !== ''
      ? Number(input.rendimientoReceta)
      : 1;
  if (!Number.isFinite(rendimientoReceta) || rendimientoReceta <= 0) {
    throw makeError(400, 'El rendimiento de la receta debe ser mayor que 0.');
  }

  const precioVenta = Number(input?.precioVenta ?? 0);
  if (!Number.isFinite(precioVenta) || precioVenta < 0) {
    throw makeError(400, 'El precio de venta debe ser mayor o igual a 0.');
  }

  const rawCodigo = String(input?.codigo || '').trim();
  const codigo = rawCodigo || `ELAB-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const ingredients = normalizeRecipePayload(input?.ingredientes);

  return db.withTransaction(async (client) => {
    const dupRes = await client.query(
      'SELECT id FROM elaborated_products WHERE LOWER(codigo) = LOWER($1)',
      [codigo]
    );
    if (dupRes.rowCount > 0) {
      throw makeError(409, `Ya existe un producto elaborado con el código "${codigo}".`);
    }

    const { calculatedUnitCost } = await validateAndResolveRecipeCost(
      client,
      ingredients,
      rendimientoReceta
    );
    const manualCost =
      input?.costeProduccion !== undefined &&
      input?.costeProduccion !== null &&
      String(input.costeProduccion).trim() !== ''
        ? roundCurrency(Number(input.costeProduccion))
        : 0;
    const costeProduccion = ingredients.length > 0 ? calculatedUnitCost : manualCost;

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const destinoKds = String(input?.destinoKds || 'cocina').trim().toLowerCase() === 'bar'
      ? 'bar'
      : 'cocina';

    await client.query(
      `INSERT INTO elaborated_products (
         id, codigo, nombre, categoria, descripcion, imagen, unidad_medida,
         modo_produccion, rendimiento_receta, precio_venta, coste_produccion,
         stock, stock_minimo, requiere_cocina, destino_kds, disponible_tpv, disponible_restaurante,
         activo, version, creado_en, actualizado_en
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'bajo_demanda',$8,$9,$10,0,0,$11,$12,$13,$14,$15,1,$16,$16)`,
      [
        id,
        codigo,
        nombre,
        String(input?.categoria || '').trim(),
        String(input?.descripcion || '').trim(),
        typeof input?.imagen === 'string' && input.imagen.startsWith('/imagenes/')
          ? input.imagen
          : '',
        String(input?.unidadMedida || 'ud.').trim() || 'ud.',
        roundQty(rendimientoReceta),
        roundCurrency(precioVenta),
        costeProduccion,
        input?.requiereCocina !== false,
        destinoKds,
        input?.disponibleTpv !== false,
        input?.disponibleRestaurante !== false,
        input?.activo !== false,
        now
      ]
    );

    for (const ing of ingredients) {
      await client.query(
        `INSERT INTO elaboration_recipe_items (
           id, elaborated_product_id, ingredient_id, cantidad,
           unidad_medida, factor_conversion, notas, creado_en, actualizado_en
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
        [
          crypto.randomUUID(),
          id,
          ing.ingredientId,
          ing.cantidad,
          ing.unidadMedida,
          ing.factorConversion,
          ing.notas,
          now
        ]
      );
    }

    return getElaboratedProductById(id, client);
  });
}

async function updateElaboratedProduct(id, input) {
  return db.withTransaction(async (client) => {
    const existingRes = await client.query(
      'SELECT * FROM elaborated_products WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (existingRes.rowCount === 0) return null;
    const prev = mapElaboratedRow(existingRes.rows[0]);

    if (input?.version !== undefined && input?.version !== null && input?.version !== '') {
      const expectedVersion = Number(input.version);
      if (!Number.isInteger(expectedVersion) || expectedVersion !== prev.version) {
        throw makeError(
          409,
          'El producto elaborado fue modificado por otro usuario. Recarga e intenta de nuevo.',
          'PRODUCT_VERSION_CONFLICT'
        );
      }
    }

    const nombre = input?.nombre !== undefined ? String(input.nombre).trim() : prev.nombre;
    if (!nombre) throw makeError(400, 'El nombre del producto elaborado es obligatorio.');

    const codigo = input?.codigo !== undefined ? String(input.codigo).trim() : prev.codigo;
    if (!codigo) throw makeError(400, 'El código del producto elaborado es obligatorio.');

    if (codigo.toLowerCase() !== prev.codigo.toLowerCase()) {
      const dupRes = await client.query(
        'SELECT id FROM elaborated_products WHERE LOWER(codigo) = LOWER($1) AND id <> $2',
        [codigo, id]
      );
      if (dupRes.rowCount > 0) {
        throw makeError(409, `Ya existe otro producto elaborado con el código "${codigo}".`);
      }
    }

    const rendimientoReceta =
      input?.rendimientoReceta !== undefined
        ? Number(input.rendimientoReceta)
        : prev.rendimientoReceta;
    if (!Number.isFinite(rendimientoReceta) || rendimientoReceta <= 0) {
      throw makeError(400, 'El rendimiento de la receta debe ser mayor que 0.');
    }

    const precioVenta =
      input?.precioVenta !== undefined ? Number(input.precioVenta) : prev.precioVenta;
    if (!Number.isFinite(precioVenta) || precioVenta < 0) {
      throw makeError(400, 'El precio de venta debe ser mayor o igual a 0.');
    }

    const now = new Date().toISOString();
    let nextCoste = prev.costeProduccion;

    if (input?.ingredientes !== undefined) {
      const ingredients = normalizeRecipePayload(input.ingredientes);
      const { calculatedUnitCost } = await validateAndResolveRecipeCost(
        client,
        ingredients,
        rendimientoReceta
      );
      await client.query(
        'DELETE FROM elaboration_recipe_items WHERE elaborated_product_id = $1',
        [id]
      );
      for (const ing of ingredients) {
        await client.query(
          `INSERT INTO elaboration_recipe_items (
             id, elaborated_product_id, ingredient_id, cantidad,
             unidad_medida, factor_conversion, notas, creado_en, actualizado_en
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
          [
            crypto.randomUUID(),
            id,
            ing.ingredientId,
            ing.cantidad,
            ing.unidadMedida,
            ing.factorConversion,
            ing.notas,
            now
          ]
        );
      }
      if (ingredients.length > 0) {
        nextCoste = calculatedUnitCost;
      } else if (
        input?.costeProduccion !== undefined &&
        String(input.costeProduccion).trim() !== ''
      ) {
        nextCoste = roundCurrency(Number(input.costeProduccion));
      } else {
        nextCoste = 0;
      }
    } else if (
      input?.costeProduccion !== undefined &&
      String(input.costeProduccion).trim() !== ''
    ) {
      nextCoste = roundCurrency(Number(input.costeProduccion));
    }

    const nextDestinoKds =
      input?.destinoKds !== undefined
        ? String(input.destinoKds).trim().toLowerCase() === 'bar'
          ? 'bar'
          : 'cocina'
        : prev.destinoKds;

    await client.query(
      `UPDATE elaborated_products
       SET codigo = $1,
           nombre = $2,
           categoria = $3,
           descripcion = $4,
           imagen = $5,
           unidad_medida = $6,
           modo_produccion = 'bajo_demanda',
           rendimiento_receta = $7,
           precio_venta = $8,
           coste_produccion = $9,
           stock = 0,
           stock_minimo = 0,
           requiere_cocina = $10,
           destino_kds = $11,
           disponible_tpv = $12,
           disponible_restaurante = $13,
           activo = $14,
           version = version + 1,
           actualizado_en = $15
       WHERE id = $16`,
      [
        codigo,
        nombre,
        input?.categoria !== undefined ? String(input.categoria).trim() : prev.categoria,
        input?.descripcion !== undefined ? String(input.descripcion).trim() : prev.descripcion,
        input?.imagen !== undefined
          ? typeof input.imagen === 'string' && input.imagen.startsWith('/imagenes/')
            ? input.imagen
            : ''
          : prev.imagen,
        input?.unidadMedida !== undefined
          ? String(input.unidadMedida).trim() || 'ud.'
          : prev.unidadMedida,
        roundQty(rendimientoReceta),
        roundCurrency(precioVenta),
        nextCoste,
        input?.requiereCocina !== undefined ? Boolean(input.requiereCocina) : prev.requiereCocina,
        nextDestinoKds,
        input?.disponibleTpv !== undefined ? Boolean(input.disponibleTpv) : prev.disponibleTpv,
        input?.disponibleRestaurante !== undefined
          ? Boolean(input.disponibleRestaurante)
          : prev.disponibleRestaurante,
        input?.activo !== undefined ? Boolean(input.activo) : prev.activo,
        now,
        id
      ]
    );

    return getElaboratedProductById(id, client);
  });
}

async function deleteElaboratedProduct(id) {
  return db.withTransaction(async (client) => {
    const existing = await getElaboratedProductById(id, client);
    if (!existing) return null;

    const refs = await client.query(
      'SELECT COUNT(*)::int AS acc_cnt FROM table_account_items WHERE elaborated_product_id = $1',
      [id]
    );
    if (refs.rows[0].acc_cnt > 0) {
      throw makeError(
        409,
        'No se puede eliminar este producto elaborado porque tiene cuentas registradas. Puedes desactivarlo.'
      );
    }

    await client.query('DELETE FROM elaborated_products WHERE id = $1', [id]);
    return existing;
  });
}

// --- Consumo y reversión transaccional sobre Inventario de Elaboración -------

/**
 * Al venderse o enviarse a cocina un producto elaborado, descuenta automáticamente
 * los ingredientes de su receta desde `elaboration_ingredients` (NUNCA toca `products`).
 */
async function consumeElaboratedItemInTx(
  client,
  { elaboratedProductId, cantidad, reference = '', reason = '', user = null, config = {} }
) {
  const qty = roundQty(Number(cantidad));
  if (!elaboratedProductId || qty <= 0) {
    throw makeError(400, 'Producto elaborado o cantidad inválidos.');
  }

  const prodRes = await client.query(
    'SELECT * FROM elaborated_products WHERE id = $1 FOR UPDATE',
    [elaboratedProductId]
  );
  if (prodRes.rowCount === 0) {
    throw makeError(404, 'Producto elaborado no encontrado.');
  }

  const ingMap = await fetchRecipeItemsGrouped(client, [elaboratedProductId]);
  const ingredients = ingMap.get(elaboratedProductId) || [];
  const prod = mapElaboratedRow(prodRes.rows[0], ingredients);

  if (ingredients.length === 0) {
    return { product: prod, costeUnitario: prod.costeProduccion };
  }

  const allowNegativeStock = Boolean(config?.allowNegativeStock);
  const yieldQty = Math.max(0.001, Number(prod.rendimientoReceta || 1));
  const multiplier = qty / yieldQty;

  const sortedIngs = [...ingredients].sort((a, b) =>
    String(a.ingredientId).localeCompare(String(b.ingredientId))
  );
  const ingIds = sortedIngs.map((i) => i.ingredientId);
  const stockRes = await client.query(
    'SELECT * FROM elaboration_ingredients WHERE id = ANY($1::text[]) ORDER BY id ASC FOR UPDATE',
    [ingIds]
  );
  const byId = new Map(stockRes.rows.map((r) => [r.id, r]));

  const plan = [];
  for (const item of sortedIngs) {
    const stockRow = byId.get(item.ingredientId);
    if (!stockRow) {
      throw makeError(
        400,
        `Insumo "${item.ingredienteNombre || item.ingredientId}" no encontrado en Inventario de Elaboración.`
      );
    }
    const reqQty = roundQty(
      Number(item.cantidad) * Number(item.factorConversion || 1) * multiplier
    );
    const currentStock = roundQty(stockRow.stock);
    if (!allowNegativeStock && currentStock < reqQty) {
      throw makeError(
        409,
        `Inventario de Elaboración insuficiente de "${stockRow.nombre}". Disponible: ${currentStock} ${stockRow.unidad_medida || 'g'}, requerido: ${reqQty} ${stockRow.unidad_medida || 'g'}.`,
        'INSUFFICIENT_STOCK'
      );
    }
    plan.push({ stockRow, reqQty, currentStock });
  }

  const now = new Date().toISOString();
  const userName = userDisplayName(user);
  const userId = user?.id || '';
  let costeTotal = 0;

  for (const { stockRow, reqQty, currentStock } of plan) {
    const unitCost = roundCurrency(stockRow.precio_costo ?? 0);
    costeTotal = roundCurrency(costeTotal + roundCurrency(reqQty * unitCost));
    if (reqQty <= 0) continue;

    const nextStock = allowNegativeStock
      ? roundQty(currentStock - reqQty)
      : Math.max(0, roundQty(currentStock - reqQty));

    await client.query(
      'UPDATE elaboration_ingredients SET stock = $1, actualizado_en = $2 WHERE id = $3',
      [nextStock, now, stockRow.id]
    );

    await insertIngredientMovementInTx(client, {
      fecha: now,
      ingredientId: stockRow.id,
      ingredienteNombre: stockRow.nombre,
      tipo: 'consumo_venta',
      cantidad: -reqQty,
      stockAnterior: currentStock,
      stockNuevo: nextStock,
      costeUnitario: unitCost,
      referencia: reference,
      motivo: reason || `Consumo por ${prod.nombre} (${reference})`,
      usuarioId: userId,
      usuarioNombre: userName
    });
  }

  return {
    product: prod,
    costeUnitario: roundCurrency(costeTotal / qty)
  };
}

/**
 * Revierte de forma auditable el stock consumido de un ítem anulado en cocina.
 */
async function revertConsumedItemInTx(
  client,
  { itemType, productId, elaboratedProductId, cantidad, reference = '', reason = '', user = null }
) {
  const qty = roundQty(Number(cantidad));
  if (qty <= 0) return;

  const now = new Date().toISOString();
  const userName = userDisplayName(user);
  const userId = user?.id || '';

  if (itemType === 'physical' && productId) {
    const res = await client.query('SELECT * FROM products WHERE id = $1 FOR UPDATE', [productId]);
    if (res.rowCount === 0 || !res.rows[0].controlar_stock) return;
    const prev = roundQty(res.rows[0].stock);
    const next = roundQty(prev + qty);
    await client.query('UPDATE products SET stock = $1, actualizado_en = $2 WHERE id = $3', [
      next,
      now,
      productId
    ]);
    await client.query(
      `INSERT INTO inventory_movements (
         id, fecha, producto_id, producto, tipo, cantidad, stock_anterior, stock_nuevo, referencia, motivo
       ) VALUES ($1,$2,$3,$4,'ajuste',$5,$6,$7,$8,$9)`,
      [
        crypto.randomUUID(),
        now,
        productId,
        res.rows[0].producto,
        qty,
        prev,
        next,
        String(reference || ''),
        String(reason || `Reversión por anulación ${reference}`)
      ]
    );
    return;
  }

  if (itemType === 'elaborated' && elaboratedProductId) {
    const prodRes = await client.query(
      'SELECT * FROM elaborated_products WHERE id = $1 FOR UPDATE',
      [elaboratedProductId]
    );
    if (prodRes.rowCount === 0) return;
    const ingMap = await fetchRecipeItemsGrouped(client, [elaboratedProductId]);
    const ingredients = ingMap.get(elaboratedProductId) || [];
    const prod = mapElaboratedRow(prodRes.rows[0], ingredients);

    const yieldQty = Math.max(0.001, Number(prod.rendimientoReceta || 1));
    const multiplier = qty / yieldQty;
    const sortedIngs = [...ingredients].sort((a, b) =>
      String(a.ingredientId).localeCompare(String(b.ingredientId))
    );
    const ingIds = sortedIngs.map((i) => i.ingredientId);
    if (ingIds.length === 0) return;

    const stockRes = await client.query(
      'SELECT * FROM elaboration_ingredients WHERE id = ANY($1::text[]) ORDER BY id ASC FOR UPDATE',
      [ingIds]
    );
    const byId = new Map(stockRes.rows.map((r) => [r.id, r]));

    for (const item of sortedIngs) {
      const stockRow = byId.get(item.ingredientId);
      if (!stockRow) continue;
      const restoreQty = roundQty(
        Number(item.cantidad) * Number(item.factorConversion || 1) * multiplier
      );
      if (restoreQty <= 0) continue;
      const prev = roundQty(stockRow.stock);
      const next = roundQty(prev + restoreQty);
      await client.query(
        'UPDATE elaboration_ingredients SET stock = $1, actualizado_en = $2 WHERE id = $3',
        [next, now, stockRow.id]
      );
      await insertIngredientMovementInTx(client, {
        fecha: now,
        ingredientId: stockRow.id,
        ingredienteNombre: stockRow.nombre,
        tipo: 'devolucion',
        cantidad: restoreQty,
        stockAnterior: prev,
        stockNuevo: next,
        costeUnitario: roundCurrency(stockRow.precio_costo ?? 0),
        referencia: reference,
        motivo: reason || `Reversión por anulación de ${prod.nombre}`,
        usuarioId: userId,
        usuarioNombre: userName
      });
    }
  }
}

module.exports = {
  getElaborationCategories,
  createElaborationCategory,
  updateElaborationCategory,
  deleteElaborationCategory,
  getRecipeCategories,
  createRecipeCategory,
  updateRecipeCategory,
  deleteRecipeCategory,
  getElaborationIngredients,
  getElaborationIngredientById,
  createElaborationIngredient,
  updateElaborationIngredient,
  deleteElaborationIngredient,
  adjustElaborationIngredientStock,
  getElaborationMovements,
  getSoldElaboratedProducts,
  getElaboratedProducts,
  getElaboratedProductById,
  createElaboratedProduct,
  updateElaboratedProduct,
  deleteElaboratedProduct,
  consumeElaboratedItemInTx,
  revertConsumedItemInTx,
  computeUnitRecipeCost,
  ELABORATION_UNITS,
  computeUnitConversionFactor
};
