-- 017_business_logo.sql
-- Permite guardar la ruta o URL del logo del local en config para mostrarlo en la barra superior / sidebar.

ALTER TABLE config
  ADD COLUMN IF NOT EXISTS business_logo TEXT NOT NULL DEFAULT '';
