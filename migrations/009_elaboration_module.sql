-- Migración 009: Módulo de Elaboración e Inventario de Elaboración (independiente del inventario físico)

ALTER TABLE config
  ADD COLUMN IF NOT EXISTS next_production_number INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS elaborated_products (
  id TEXT PRIMARY KEY,
  codigo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  categoria TEXT NOT NULL DEFAULT '',
  descripcion TEXT NOT NULL DEFAULT '',
  imagen TEXT NOT NULL DEFAULT '',
  unidad_medida TEXT NOT NULL DEFAULT 'ud.',
  modo_produccion TEXT NOT NULL DEFAULT 'lote'
    CHECK (modo_produccion IN ('lote', 'bajo_demanda')),
  rendimiento_receta NUMERIC(14, 3) NOT NULL DEFAULT 1
    CHECK (rendimiento_receta > 0),
  precio_venta NUMERIC(12, 2) NOT NULL DEFAULT 0,
  coste_produccion NUMERIC(12, 2) NOT NULL DEFAULT 0,
  stock NUMERIC(14, 3) NOT NULL DEFAULT 0,
  stock_minimo NUMERIC(14, 3) NOT NULL DEFAULT 0,
  requiere_cocina BOOLEAN NOT NULL DEFAULT TRUE,
  disponible_tpv BOOLEAN NOT NULL DEFAULT TRUE,
  disponible_restaurante BOOLEAN NOT NULL DEFAULT TRUE,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  version INTEGER NOT NULL DEFAULT 1,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_elaborated_products_codigo_lower
  ON elaborated_products (LOWER(codigo));

CREATE INDEX IF NOT EXISTS idx_elaborated_products_categoria_lower
  ON elaborated_products (LOWER(categoria));

CREATE TABLE IF NOT EXISTS recipe_ingredients (
  id TEXT PRIMARY KEY,
  elaborated_product_id TEXT NOT NULL REFERENCES elaborated_products(id) ON DELETE CASCADE,
  ingredient_product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  cantidad NUMERIC(14, 4) NOT NULL CHECK (cantidad > 0),
  unidad_medida TEXT NOT NULL DEFAULT 'ud.',
  factor_conversion NUMERIC(14, 6) NOT NULL DEFAULT 1 CHECK (factor_conversion > 0),
  notas TEXT NOT NULL DEFAULT '',
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (elaborated_product_id, ingredient_product_id)
);

CREATE INDEX IF NOT EXISTS idx_recipe_ingredients_elaborated
  ON recipe_ingredients (elaborated_product_id);

CREATE INDEX IF NOT EXISTS idx_recipe_ingredients_ingredient
  ON recipe_ingredients (ingredient_product_id);

CREATE TABLE IF NOT EXISTS production_orders (
  id TEXT PRIMARY KEY,
  numero_lote TEXT NOT NULL UNIQUE,
  elaborated_product_id TEXT NOT NULL REFERENCES elaborated_products(id) ON DELETE RESTRICT,
  producto_nombre TEXT NOT NULL,
  cantidad_producida NUMERIC(14, 3) NOT NULL CHECK (cantidad_producida > 0),
  unidad_medida TEXT NOT NULL DEFAULT 'ud.',
  coste_unitario NUMERIC(12, 2) NOT NULL DEFAULT 0,
  coste_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  estado TEXT NOT NULL DEFAULT 'completada'
    CHECK (estado IN ('pendiente', 'completada', 'cancelada')),
  ingredientes_consumidos JSONB NOT NULL DEFAULT '[]'::jsonb,
  usuario_id TEXT NOT NULL DEFAULT '',
  usuario_nombre TEXT NOT NULL DEFAULT '',
  notas TEXT NOT NULL DEFAULT '',
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completado_en TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_production_orders_fecha
  ON production_orders (creado_en DESC);

CREATE INDEX IF NOT EXISTS idx_production_orders_product
  ON production_orders (elaborated_product_id, creado_en DESC);

CREATE TABLE IF NOT EXISTS elaboration_movements (
  id TEXT PRIMARY KEY,
  fecha TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  elaborated_product_id TEXT NOT NULL REFERENCES elaborated_products(id) ON DELETE RESTRICT,
  producto_nombre TEXT NOT NULL,
  tipo TEXT NOT NULL
    CHECK (tipo IN ('produccion', 'venta', 'venta_bajo_demanda', 'merma', 'desperdicio', 'ajuste', 'devolucion')),
  cantidad NUMERIC(14, 3) NOT NULL,
  stock_anterior NUMERIC(14, 3) NOT NULL,
  stock_nuevo NUMERIC(14, 3) NOT NULL,
  coste_unitario NUMERIC(12, 2) NOT NULL DEFAULT 0,
  referencia TEXT NOT NULL DEFAULT '',
  motivo TEXT NOT NULL DEFAULT '',
  usuario_id TEXT NOT NULL DEFAULT '',
  usuario_nombre TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_elaboration_movements_fecha
  ON elaboration_movements (fecha DESC);

CREATE INDEX IF NOT EXISTS idx_elaboration_movements_product
  ON elaboration_movements (elaborated_product_id, fecha DESC);
