-- Migración 014: Categorías independientes para Productos Elaborados y Recetas (Cat. Recetas)

CREATE TABLE IF NOT EXISTS elaboration_recipe_categories (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  imagen TEXT NOT NULL DEFAULT '',
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_elaboration_recipe_categories_nombre_lower
  ON elaboration_recipe_categories (LOWER(nombre));

-- Sembrar de forma idempotente cualquier categoría ya asignada a productos elaborados
INSERT INTO elaboration_recipe_categories (id, nombre)
SELECT 'rec-cat-' || MD5(LOWER(TRIM(categoria))), TRIM(categoria)
FROM (
  SELECT DISTINCT ON (LOWER(TRIM(categoria))) TRIM(categoria) AS categoria
  FROM elaborated_products
  WHERE TRIM(categoria) <> ''
  ORDER BY LOWER(TRIM(categoria)), categoria
) src
ON CONFLICT DO NOTHING;
