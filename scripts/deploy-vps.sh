#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/laguajira-tpv}"
BRANCH="${DEPLOY_BRANCH:-main}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/laguajira}"
BACKUP_KEEP="${BACKUP_KEEP:-20}"
LOCK_FILE="/var/lock/laguajira-deploy.lock"
DB_CONTAINER="lagujira-db"
APP_CONTAINER="lagujira-app"
PG_USER="${PGUSER:-guajira}"
PG_DB="${PGDATABASE:-guajira_tpv}"

log() {
  echo "[deploy $(date -u +'%Y-%m-%dT%H:%M:%SZ')] $*"
}

mkdir -p "$(dirname "$LOCK_FILE")" "$BACKUP_DIR"
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  log "Otro despliegue ya está en ejecución. Abortando para evitar condiciones de carrera."
  exit 1
fi

cd "$APP_DIR"

if [ ! -f ".env" ]; then
  log "ERROR: Falta $APP_DIR/.env. No se puede desplegar sin variables de entorno."
  exit 1
fi

PREV_COMMIT="$(git rev-parse HEAD)"
log "Commit actual en servidor: $PREV_COMMIT"

log "Descargando rama origin/$BRANCH..."
git fetch --prune origin "$BRANCH"
TARGET_COMMIT="$(git rev-parse "origin/$BRANCH")"
log "Commit objetivo: $TARGET_COMMIT"

# Limpiar archivos sin seguimiento que ahora pasan a estar versionados (sin tocar .env)
for tracked in Dockerfile docker-compose.yml .dockerignore; do
  if [ -f "$tracked" ] && ! git ls-files --error-unmatch "$tracked" >/dev/null 2>&1; then
    if git cat-file -e "origin/$BRANCH:$tracked" 2>/dev/null; then
      log "Respaldando archivo local sin seguimiento '$tracked' antes de sincronizar con Git..."
      cp "$tracked" "$BACKUP_DIR/${tracked}.pre-cicd.$(date +%Y%m%d_%H%M%S)"
      rm -f "$tracked"
    fi
  fi
done

git checkout -B "$BRANCH" "origin/$BRANCH"
git reset --hard "origin/$BRANCH"

# Asegurar que la base de datos está encendida y saludable (sin recrearla ni borrar volúmenes)
log "Verificando contenedor PostgreSQL ($DB_CONTAINER)..."
docker compose up -d tpv-db

for i in $(seq 1 30); do
  if docker exec "$DB_CONTAINER" pg_isready -U "$PG_USER" -d "$PG_DB" >/dev/null 2>&1; then
    break
  fi
  if [ "$i" -eq 30 ]; then
    log "ERROR: PostgreSQL no respondió a tiempo."
    exit 1
  fi
  sleep 2
done

# Respaldo automático completo ANTES de ejecutar cualquier migración
BACKUP_FILE="$BACKUP_DIR/${PG_DB}_$(date +%Y%m%d_%H%M%S)_${PREV_COMMIT:0:7}_to_${TARGET_COMMIT:0:7}.sql.gz"
log "Generando respaldo de seguridad PostgreSQL en $BACKUP_FILE..."
docker exec "$DB_CONTAINER" pg_dump -U "$PG_USER" -d "$PG_DB" --no-owner --no-privileges | gzip > "$BACKUP_FILE"
if [ ! -s "$BACKUP_FILE" ]; then
  log "ERROR: El respaldo de base de datos resultó vacío. Abortando despliegue."
  rm -f "$BACKUP_FILE"
  exit 1
fi
log "Respaldo completado ($(du -h "$BACKUP_FILE" | awk '{print $1}'))."

# Rotar respaldos antiguos conservando los últimos BACKUP_KEEP
ls -1t "$BACKUP_DIR"/${PG_DB}_*.sql.gz 2>/dev/null | tail -n +"$((BACKUP_KEEP + 1))" | xargs -r rm -f

# Construir la nueva imagen ANTES de detener la aplicación en producción
log "Compilando nueva imagen Docker de tpv-app..."
if ! docker compose build tpv-app; then
  log "ERROR: Falló la compilación Docker. Restaurando commit anterior $PREV_COMMIT (la app en producción no fue detenida)."
  git reset --hard "$PREV_COMMIT"
  exit 1
fi

# Ejecutar migraciones SQL versionadas e idempotentes con la nueva imagen ANTES de cambiar el contenedor activo
log "Ejecutando migraciones SQL versionadas (npm run db:migrate)..."
if ! docker compose run --rm -T --no-deps tpv-app npm run db:migrate </dev/null; then
  log "ERROR: Falló una migración SQL (revertida atómicamente por PostgreSQL). La aplicación anterior sigue activa."
  log "Respaldo disponible en: $BACKUP_FILE"
  git reset --hard "$PREV_COMMIT"
  exit 1
fi

# Reemplazar únicamente el contenedor de la aplicación con la imagen recién compilada (nunca tocar tpv-db ni volúmenes)
log "Reiniciando únicamente tpv-app con la nueva imagen..."
EXPECTED_IMAGE_ID="$(docker image inspect lagujira-tpv-app:latest --format '{{.Id}}')"
docker compose up -d --no-deps --force-recreate tpv-app

RUNNING_IMAGE_ID="$(docker inspect "$APP_CONTAINER" --format '{{.Image}}')"
if [ "$RUNNING_IMAGE_ID" != "$EXPECTED_IMAGE_ID" ]; then
  log "ERROR: El contenedor activo ($RUNNING_IMAGE_ID) no coincide con la imagen compilada ($EXPECTED_IMAGE_ID)."
  exit 1
fi
log "Contenedor $APP_CONTAINER actualizado a la imagen $RUNNING_IMAGE_ID."

# Verificar salud de la aplicación tras el arranque
log "Esperando verificación de salud (/api/health)..."
HEALTHY=0
for i in $(seq 1 30); do
  if docker exec "$APP_CONTAINER" node -e "
    fetch('http://127.0.0.1:3000/api/health')
      .then(r => r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)))
      .then(d => {
        if (d && d.ok === true && d.dbConnected === true && d.initialized === true && d.uiReady === true) {
          process.exit(0);
        }
        process.exit(1);
      })
      .catch(() => process.exit(1));
  " >/dev/null 2>&1; then
    HEALTHY=1
    break
  fi
  sleep 2
done

if [ "$HEALTHY" -ne 1 ]; then
  log "ERROR: La nueva versión no superó /api/health. Últimos logs:"
  docker logs --tail 50 "$APP_CONTAINER" || true
  log "Ejecutando rollback automático al commit anterior $PREV_COMMIT..."
  git reset --hard "$PREV_COMMIT"
  docker compose build tpv-app || true
  docker compose up -d --no-deps --force-recreate tpv-app || true
  exit 1
fi

log "Estado final de salud:"
docker exec "$APP_CONTAINER" node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>r.text()).then(console.log)"
log "Estado final de migraciones:"
docker exec "$APP_CONTAINER" npm run db:migrate:status

docker image prune -f >/dev/null 2>&1 || true
log "Despliegue completado con éxito en commit $TARGET_COMMIT."
