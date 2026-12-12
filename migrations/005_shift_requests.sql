-- Solicitudes de inicio de turno enviadas por cajeras para aprobación del Administrador

CREATE TABLE IF NOT EXISTS shift_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  usuario TEXT NOT NULL,
  nombre_completo TEXT NOT NULL,
  rol TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('pending', 'approved', 'rejected', 'cancelled', 'completed')),
  notas_cajero TEXT NOT NULL DEFAULT '',
  notas_admin TEXT NOT NULL DEFAULT '',
  revisado_por_id TEXT,
  revisado_por TEXT,
  turno_id TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revisado_en TIMESTAMPTZ,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shift_requests_estado_creado
  ON shift_requests (estado, creado_en DESC);

CREATE INDEX IF NOT EXISTS idx_shift_requests_user_creado
  ON shift_requests (user_id, creado_en DESC);

-- Evita solicitudes abiertas duplicadas para la misma cajera
CREATE UNIQUE INDEX IF NOT EXISTS idx_shift_requests_single_open_per_user
  ON shift_requests (user_id)
  WHERE estado IN ('pending', 'approved');

-- Garantiza a lo sumo una solicitud aprobada lista para abrir caja a la vez
CREATE UNIQUE INDEX IF NOT EXISTS idx_shift_requests_single_approved
  ON shift_requests ((1))
  WHERE estado = 'approved';
