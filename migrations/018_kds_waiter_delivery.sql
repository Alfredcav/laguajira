-- 018_kds_waiter_delivery.sql
-- Permite que una comanda despachada/marcada como entregada en Elaboración (Cocina/Bar KDS)
-- permanezca visible en "Pedidos" para la Mesera hasta que ella confirme la entrega.

ALTER TABLE kitchen_orders
  ADD COLUMN IF NOT EXISTS entregado_mesera BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS entregado_mesera_en TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS entregado_mesera_por_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS entregado_mesera_por TEXT NOT NULL DEFAULT '';

UPDATE kitchen_orders
SET entregado_mesera = TRUE,
    entregado_mesera_en = COALESCE(entregado_en, actualizado_en, NOW())
WHERE estado = 'entregado'
  AND entregado_mesera = FALSE;
