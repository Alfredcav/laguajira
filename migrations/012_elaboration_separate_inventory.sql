-- Migración 012: Inventario independiente de insumos/materias primas para Elaboración
-- Separa completamente el inventario de Elaboración del inventario físico de venta (products)
-- y opera los productos elaborados bajo demanda sin producción por lotes.

CREATE TABLE IF NOT EXISTS elaboration_ingredients (
  id TEXT PRIMARY KEY,
  codigo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  categoria TEXT NOT NULL DEFAULT '',
  unidad_medida TEXT NOT NULL DEFAULT 'ud.',
  precio_costo NUMERIC(12, 2) NOT NULL DEFAULT 0,
  stock NUMERIC(14, 3) NOT NULL DEFAULT 0,
  stock_minimo NUMERIC(14, 3) NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  version INTEGER NOT NULL DEFAULT 1,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_elaboration_ingredients_codigo_lower
  ON elaboration_ingredients (LOWER(codigo));

CREATE INDEX IF NOT EXISTS idx_elaboration_ingredients_categoria_lower
  ON elaboration_ingredients (LOWER(categoria));

CREATE TABLE IF NOT EXISTS elaboration_recipe_items (
  id TEXT PRIMARY KEY,
  elaborated_product_id TEXT NOT NULL REFERENCES elaborated_products(id) ON DELETE CASCADE,
  ingredient_id TEXT NOT NULL REFERENCES elaboration_ingredients(id) ON DELETE RESTRICT,
  cantidad NUMERIC(14, 4) NOT NULL CHECK (cantidad > 0),
  unidad_medida TEXT NOT NULL DEFAULT 'ud.',
  factor_conversion NUMERIC(14, 6) NOT NULL DEFAULT 1 CHECK (factor_conversion > 0),
  notas TEXT NOT NULL DEFAULT '',
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (elaborated_product_id, ingredient_id)
);

CREATE INDEX IF NOT EXISTS idx_elaboration_recipe_items_product
  ON elaboration_recipe_items (elaborated_product_id);

CREATE INDEX IF NOT EXISTS idx_elaboration_recipe_items_ingredient
  ON elaboration_recipe_items (ingredient_id);

CREATE TABLE IF NOT EXISTS elaboration_ingredient_movements (
  id TEXT PRIMARY KEY,
  fecha TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ingredient_id TEXT NOT NULL REFERENCES elaboration_ingredients(id) ON DELETE RESTRICT,
  ingrediente_nombre TEXT NOT NULL,
  tipo TEXT NOT NULL
    CHECK (tipo IN ('entrada', 'salida', 'merma', 'desperdicio', 'ajuste', 'consumo_venta', 'devolucion')),
  cantidad NUMERIC(14, 3) NOT NULL,
  stock_anterior NUMERIC(14, 3) NOT NULL,
  stock_nuevo NUMERIC(14, 3) NOT NULL,
  coste_unitario NUMERIC(12, 2) NOT NULL DEFAULT 0,
  referencia TEXT NOT NULL DEFAULT '',
  motivo TEXT NOT NULL DEFAULT '',
  usuario_id TEXT NOT NULL DEFAULT '',
  usuario_nombre TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_elaboration_ing_movements_fecha
  ON elaboration_ingredient_movements (fecha DESC);

CREATE INDEX IF NOT EXISTS idx_elaboration_ing_movements_ingredient
  ON elaboration_ingredient_movements (ingredient_id, fecha DESC);

-- Todos los productos elaborados operan bajo demanda (sin producción por lotes)
ALTER TABLE elaborated_products
  ALTER COLUMN modo_produccion SET DEFAULT 'bajo_demanda';

UPDATE elaborated_products
SET modo_produccion = 'bajo_demanda'
WHERE modo_produccion <> 'bajo_demanda';
