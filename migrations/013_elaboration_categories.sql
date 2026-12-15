-- Migración 013: Categorías independientes para el Inventario de Elaboración (Cat. Elaboración)

CREATE TABLE IF NOT EXISTS elaboration_categories (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  imagen TEXT NOT NULL DEFAULT '',
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_elaboration_categories_nombre_lower
  ON elaboration_categories (LOWER(nombre));

-- Sembrar de forma idempotente cualquier categoría ya existente en insumos de elaboración
INSERT INTO elaboration_categories (id, nombre)
SELECT 'elab-cat-' || MD5(LOWER(TRIM(categoria))), TRIM(categoria)
FROM (
  SELECT DISTINCT ON (LOWER(TRIM(categoria))) TRIM(categoria) AS categoria
  FROM elaboration_ingredients
  WHERE TRIM(categoria) <> ''
  ORDER BY LOWER(TRIM(categoria)), categoria
) src
ON CONFLICT DO NOTHING;
