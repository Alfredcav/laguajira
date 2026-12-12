-- Migración inicial del esquema PostgreSQL para La Guajira TPV

CREATE TABLE IF NOT EXISTS config (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  business_name TEXT NOT NULL DEFAULT 'La Guajira',
  subtitle TEXT NOT NULL DEFAULT 'Punto de Venta Local',
  tax_id TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  currency_symbol TEXT NOT NULL DEFAULT 'CUP',
  currency_position TEXT NOT NULL DEFAULT 'after',
  ticket_format TEXT NOT NULL DEFAULT 'ticket80',
  ticket_footer TEXT NOT NULL DEFAULT '¡Gracias por su compra!',
  next_ticket_number INTEGER NOT NULL DEFAULT 1,
  allow_negative_stock BOOLEAN NOT NULL DEFAULT FALSE,
  json_migrated_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_nombre_lower
  ON categories (LOWER(nombre));

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  producto TEXT NOT NULL,
  precio NUMERIC(12, 2) NOT NULL DEFAULT 0,
  precio_costo NUMERIC(12, 2) NOT NULL DEFAULT 0,
  descripcion TEXT NOT NULL DEFAULT '',
  categoria TEXT NOT NULL DEFAULT '',
  imagen TEXT NOT NULL DEFAULT '',
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  controlar_stock BOOLEAN NOT NULL DEFAULT TRUE,
  stock NUMERIC(14, 3) NOT NULL DEFAULT 0,
  stock_minimo NUMERIC(14, 3) NOT NULL DEFAULT 5,
  unidad TEXT NOT NULL DEFAULT 'ud.',
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_categoria_lower
  ON products (LOWER(categoria));

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  apellido TEXT NOT NULL,
  correo TEXT NOT NULL,
  usuario TEXT NOT NULL,
  rol TEXT NOT NULL CHECK (rol IN ('Administrador', 'Almacenero', 'Cajera')),
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  contrasena_hash TEXT NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_usuario_lower
  ON users (LOWER(usuario));

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_correo_lower
  ON users (LOWER(correo));

CREATE TABLE IF NOT EXISTS shifts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  usuario TEXT NOT NULL,
  nombre_completo TEXT NOT NULL,
  rol TEXT NOT NULL,
  fecha_inicio TIMESTAMPTZ NOT NULL,
  fecha_fin TIMESTAMPTZ,
  fondo_inicial NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ventas_count INTEGER NOT NULL DEFAULT 0,
  total_vendido NUMERIC(12, 2) NOT NULL DEFAULT 0,
  dinero_cierre NUMERIC(12, 2),
  cerrado_por TEXT,
  notas TEXT NOT NULL DEFAULT '',
  chequeo_inventario JSONB,
  reconteos JSONB NOT NULL DEFAULT '[]'::jsonb,
  reconteo_final JSONB
);

-- Garantiza que solo exista un turno abierto simultáneamente en toda la tienda
CREATE UNIQUE INDEX IF NOT EXISTS idx_shifts_single_active
  ON shifts ((1))
  WHERE fecha_fin IS NULL;

CREATE INDEX IF NOT EXISTS idx_shifts_fecha_inicio
  ON shifts (fecha_inicio DESC);

CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY,
  numero_ticket TEXT NOT NULL,
  fecha TIMESTAMPTZ NOT NULL,
  total NUMERIC(12, 2) NOT NULL,
  metodo_pago TEXT NOT NULL,
  efectivo_recibido NUMERIC(12, 2),
  cambio NUMERIC(12, 2),
  notas TEXT NOT NULL DEFAULT '',
  vendedor TEXT NOT NULL DEFAULT '',
  turno_id TEXT,
  pdf_archivo TEXT NOT NULL DEFAULT '',
  pdf_url TEXT NOT NULL DEFAULT '',
  pdf_path TEXT NOT NULL DEFAULT '',
  es_cierre_reconteo BOOLEAN NOT NULL DEFAULT FALSE,
  es_reconteo_inventario BOOLEAN NOT NULL DEFAULT FALSE,
  editado_en TIMESTAMPTZ,
  editado_por TEXT
);

CREATE INDEX IF NOT EXISTS idx_sales_fecha
  ON sales (fecha DESC);

CREATE INDEX IF NOT EXISTS idx_sales_turno_id
  ON sales (turno_id);

CREATE TABLE IF NOT EXISTS sale_items (
  id BIGSERIAL PRIMARY KEY,
  sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  item_order INTEGER NOT NULL DEFAULT 0,
  product_id TEXT,
  producto TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  precio NUMERIC(12, 2) NOT NULL,
  cantidad NUMERIC(14, 3) NOT NULL,
  subtotal NUMERIC(12, 2) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id
  ON sale_items (sale_id, item_order);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id TEXT PRIMARY KEY,
  fecha TIMESTAMPTZ NOT NULL,
  producto_id TEXT,
  producto TEXT NOT NULL,
  tipo TEXT NOT NULL,
  cantidad NUMERIC(14, 3) NOT NULL,
  stock_anterior NUMERIC(14, 3) NOT NULL,
  stock_nuevo NUMERIC(14, 3) NOT NULL,
  referencia TEXT NOT NULL DEFAULT '',
  motivo TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_fecha
  ON inventory_movements (fecha DESC);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_producto
  ON inventory_movements (producto_id);
