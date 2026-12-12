-- Solicitudes de cierre de turno con cuadre de caja para aprobación del Administrador

CREATE TABLE IF NOT EXISTS shift_close_requests (
  id TEXT PRIMARY KEY,
  turno_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  usuario TEXT NOT NULL,
  nombre_completo TEXT NOT NULL,
  rol TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('pending', 'approved', 'rejected', 'cancelled')),
  dinero_contado NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_esperado NUMERIC(12, 2) NOT NULL DEFAULT 0,
  diferencia NUMERIC(12, 2) NOT NULL DEFAULT 0,
  desglose_billetes JSONB NOT NULL,
  cuadre_caja JSONB NOT NULL,
  notas_cajero TEXT NOT NULL DEFAULT '',
  notas_admin TEXT NOT NULL DEFAULT '',
  revisado_por_id TEXT,
  revisado_por TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revisado_en TIMESTAMPTZ,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shift_close_requests_estado_creado
  ON shift_close_requests (estado, creado_en DESC);

CREATE INDEX IF NOT EXISTS idx_shift_close_requests_turno
  ON shift_close_requests (turno_id, creado_en DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_shift_close_requests_single_pending_per_shift
  ON shift_close_requests (turno_id)
  WHERE estado = 'pending';
