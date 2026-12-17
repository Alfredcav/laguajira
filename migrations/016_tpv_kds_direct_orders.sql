-- 016_tpv_kds_direct_orders.sql
-- Permite enviar productos elaborados directamente desde Caja / TPV hacia Cocina o Bar (KDS)
-- sin necesidad de abrir una cuenta de mesa previa.

ALTER TABLE kitchen_orders
  ALTER COLUMN account_id DROP NOT NULL,
  ALTER COLUMN table_id DROP NOT NULL;

ALTER TABLE kitchen_orders
  ADD COLUMN IF NOT EXISTS sale_id TEXT REFERENCES sales(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS origen TEXT NOT NULL DEFAULT 'mesa';

CREATE INDEX IF NOT EXISTS idx_kitchen_orders_sale_id
  ON kitchen_orders (sale_id);

ALTER TABLE kitchen_order_items
  ALTER COLUMN account_item_id DROP NOT NULL;
