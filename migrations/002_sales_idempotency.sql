-- Migración 002: clave de idempotencia por intento de venta para evitar duplicados

ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS client_request_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_client_request_id
  ON sales (client_request_id);
