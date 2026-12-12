-- Imagen opcional para cada categoría de artículos

ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS imagen TEXT NOT NULL DEFAULT '';
