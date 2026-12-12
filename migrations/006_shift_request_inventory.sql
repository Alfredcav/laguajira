-- Asignación de reconteo de inventario en solicitudes de inicio de turno

ALTER TABLE shift_requests
  ADD COLUMN IF NOT EXISTS inventario_asignado JSONB,
  ADD COLUMN IF NOT EXISTS fondo_inicial NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rechazo_cajera JSONB;
