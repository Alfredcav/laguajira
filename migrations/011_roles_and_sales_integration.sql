-- Migración 011: Ampliación de roles (Camarero, Cocinero) e integración no destructiva en sales y sale_items

DO $$
DECLARE
  constraint_rec RECORD;
BEGIN
  FOR constraint_rec IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'users'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%rol%'
  LOOP
    EXECUTE format('ALTER TABLE users DROP CONSTRAINT IF EXISTS %I', constraint_rec.conname);
  END LOOP;
END $$;

ALTER TABLE users
  ADD CONSTRAINT users_rol_check
  CHECK (rol IN ('Administrador', 'Almacenero', 'Cajera', 'Camarero', 'Cocinero'));

ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS origen TEXT NOT NULL DEFAULT 'tpv',
  ADD COLUMN IF NOT EXISTS table_account_id TEXT,
  ADD COLUMN IF NOT EXISTS mesa_nombre TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS area_nombre TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_sales_origen_fecha
  ON sales (origen, fecha DESC);

ALTER TABLE sale_items
  ADD COLUMN IF NOT EXISTS item_type TEXT NOT NULL DEFAULT 'physical',
  ADD COLUMN IF NOT EXISTS elaborated_product_id TEXT,
  ADD COLUMN IF NOT EXISTS precio_costo NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS observaciones TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_sale_items_elaborated_product
  ON sale_items (elaborated_product_id)
  WHERE elaborated_product_id IS NOT NULL;
