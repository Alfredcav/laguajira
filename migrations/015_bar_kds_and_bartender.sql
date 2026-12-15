-- Migración 015: Rol Bartender y Pantalla KDS independiente para la zona del Bar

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
  CHECK (rol IN ('Administrador', 'Almacenero', 'Cajera', 'Camarero', 'Cocinero', 'Bartender'));

ALTER TABLE elaborated_products
  ADD COLUMN IF NOT EXISTS destino_kds TEXT NOT NULL DEFAULT 'cocina'
    CHECK (destino_kds IN ('cocina', 'bar'));

ALTER TABLE table_account_items
  ADD COLUMN IF NOT EXISTS destino_kds TEXT NOT NULL DEFAULT 'cocina'
    CHECK (destino_kds IN ('cocina', 'bar'));

ALTER TABLE kitchen_orders
  ADD COLUMN IF NOT EXISTS destino_kds TEXT NOT NULL DEFAULT 'cocina'
    CHECK (destino_kds IN ('cocina', 'bar'));

CREATE INDEX IF NOT EXISTS idx_kitchen_orders_destino_estado
  ON kitchen_orders (destino_kds, estado, enviado_en ASC);
