-- Control de concurrencia optimista mediante versionado de productos

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
