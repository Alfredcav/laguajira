-- Desglose de billetes al cierre de turno en caja

ALTER TABLE shifts
  ADD COLUMN IF NOT EXISTS desglose_billetes JSONB;
