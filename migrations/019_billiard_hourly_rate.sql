-- 019_billiard_hourly_rate.sql
-- Permite configurar el precio por hora de la mesa de billar desde Configuración.

ALTER TABLE config
  ADD COLUMN IF NOT EXISTS billiard_hourly_rate NUMERIC(12, 2) NOT NULL DEFAULT 0;
