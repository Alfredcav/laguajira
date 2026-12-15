-- Migración 010: Módulo de Restaurante (Áreas, Mesas, Cuentas) y Pantalla de Cocina (KDS)

ALTER TABLE config
  ADD COLUMN IF NOT EXISTS next_account_number INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS next_kitchen_order_number INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS restaurant_areas (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  orden INTEGER NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_restaurant_areas_nombre_lower
  ON restaurant_areas (LOWER(nombre));

CREATE TABLE IF NOT EXISTS restaurant_tables (
  id TEXT PRIMARY KEY,
  area_id TEXT NOT NULL REFERENCES restaurant_areas(id) ON DELETE RESTRICT,
  numero TEXT NOT NULL,
  nombre TEXT NOT NULL,
  capacidad INTEGER NOT NULL DEFAULT 4 CHECK (capacidad > 0),
  estado TEXT NOT NULL DEFAULT 'libre'
    CHECK (estado IN ('libre', 'ocupada', 'pendiente')),
  orden INTEGER NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_restaurant_tables_area_numero
  ON restaurant_tables (area_id, LOWER(numero));

CREATE INDEX IF NOT EXISTS idx_restaurant_tables_area_orden
  ON restaurant_tables (area_id, orden ASC, numero ASC);

CREATE TABLE IF NOT EXISTS table_accounts (
  id TEXT PRIMARY KEY,
  numero_cuenta TEXT NOT NULL UNIQUE,
  table_id TEXT NOT NULL REFERENCES restaurant_tables(id) ON DELETE RESTRICT,
  parent_account_id TEXT REFERENCES table_accounts(id),
  etiqueta TEXT NOT NULL DEFAULT 'Principal',
  estado TEXT NOT NULL DEFAULT 'abierta'
    CHECK (estado IN ('abierta', 'pendiente_cobro', 'cobrada', 'cancelada')),
  camarero_id TEXT NOT NULL DEFAULT '',
  camarero_nombre TEXT NOT NULL DEFAULT '',
  comensales INTEGER NOT NULL DEFAULT 1 CHECK (comensales > 0),
  notas TEXT NOT NULL DEFAULT '',
  total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  sale_id TEXT REFERENCES sales(id),
  turno_id TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  abierta_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cerrada_en TIMESTAMPTZ,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_table_accounts_table_estado
  ON table_accounts (table_id, estado, abierta_en DESC);

CREATE INDEX IF NOT EXISTS idx_table_accounts_estado
  ON table_accounts (estado, abierta_en DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_table_accounts_unique_sale
  ON table_accounts (sale_id)
  WHERE sale_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS table_account_items (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES table_accounts(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL DEFAULT 'physical'
    CHECK (item_type IN ('physical', 'elaborated', 'service')),
  product_id TEXT REFERENCES products(id),
  elaborated_product_id TEXT REFERENCES elaborated_products(id),
  producto_nombre TEXT NOT NULL,
  precio_unitario NUMERIC(12, 2) NOT NULL DEFAULT 0,
  precio_costo NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cantidad NUMERIC(14, 3) NOT NULL CHECK (cantidad > 0),
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
  observaciones TEXT NOT NULL DEFAULT '',
  requiere_cocina BOOLEAN NOT NULL DEFAULT FALSE,
  estado_envio TEXT NOT NULL DEFAULT 'borrador'
    CHECK (estado_envio IN ('borrador', 'enviado', 'cancelado')),
  stock_consumido BOOLEAN NOT NULL DEFAULT FALSE,
  agregado_por_id TEXT NOT NULL DEFAULT '',
  agregado_por TEXT NOT NULL DEFAULT '',
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_table_account_items_account
  ON table_account_items (account_id, creado_en ASC);

CREATE TABLE IF NOT EXISTS kitchen_orders (
  id TEXT PRIMARY KEY,
  numero_comanda TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL REFERENCES table_accounts(id) ON DELETE RESTRICT,
  table_id TEXT NOT NULL REFERENCES restaurant_tables(id) ON DELETE RESTRICT,
  mesa_nombre TEXT NOT NULL,
  area_nombre TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente', 'en_preparacion', 'listo', 'entregado', 'cancelada')),
  enviado_por_id TEXT NOT NULL DEFAULT '',
  enviado_por TEXT NOT NULL DEFAULT '',
  notas TEXT NOT NULL DEFAULT '',
  enviado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  iniciado_en TIMESTAMPTZ,
  listo_en TIMESTAMPTZ,
  entregado_en TIMESTAMPTZ,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_orders_estado_enviado
  ON kitchen_orders (estado, enviado_en ASC);

CREATE INDEX IF NOT EXISTS idx_kitchen_orders_account
  ON kitchen_orders (account_id, enviado_en DESC);

CREATE TABLE IF NOT EXISTS kitchen_order_items (
  id TEXT PRIMARY KEY,
  kitchen_order_id TEXT NOT NULL REFERENCES kitchen_orders(id) ON DELETE CASCADE,
  account_item_id TEXT NOT NULL REFERENCES table_account_items(id) ON DELETE RESTRICT,
  producto_nombre TEXT NOT NULL,
  cantidad NUMERIC(14, 3) NOT NULL CHECK (cantidad > 0),
  observaciones TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente', 'en_preparacion', 'listo', 'entregado')),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_order_items_order
  ON kitchen_order_items (kitchen_order_id);

CREATE TABLE IF NOT EXISTS table_account_events (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES table_accounts(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,
  detalle JSONB NOT NULL DEFAULT '{}'::jsonb,
  usuario_id TEXT NOT NULL DEFAULT '',
  usuario_nombre TEXT NOT NULL DEFAULT '',
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_table_account_events_account
  ON table_account_events (account_id, creado_en DESC);
