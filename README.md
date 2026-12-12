# La Guajira — TPV

Sistema de Punto de Venta (TPV) con backend en **Node.js**, persistencia en **PostgreSQL**, interfaz web en **React + Vite**, sincronización en tiempo real mediante **Server-Sent Events (SSE)** y generación de tickets y reportes de cierre de caja en **PDF**.

## Requisitos técnicos

- **Node.js:** **22 LTS** recomendado (mínimo `>= 20.12`, requerido por `process.loadEnvFile` y `engines.node >= 20`).
- **PostgreSQL:** **16** o superior (compatible con el paquete oficial de Ubuntu 24.04; las migraciones usan SQL estándar sin extensiones externas).
- **Sistema operativo:** compatible con Windows (desarrollo/local), Render y **Ubuntu 24.04 LTS** (VPS Hostinger).

## Funcionalidades principales

- **Caja (TPV):** catálogo visual por categorías con fotos, cesta de compra, cálculo de cambio, registro transaccional de ventas con idempotencia y protección de stock, y generación de tickets PDF (térmico 80 mm o folio A4).
- **Turnos y solicitudes:** flujo de apertura de turno con asignación/reconteo de inventario por el administrador, aceptación/rechazo de cajera, desglose de billetes al cierre, cuadre de caja detallado y reporte de cierre en PDF.
- **Inventario, artículos y categorías:** control de existencias, alertas de stock bajo/agotado, movimientos auditados y control de concurrencia por versión.
- **Sincronización en tiempo real (SSE):** actualización automática entre terminales conectados (`/api/events`) y monitor de conectividad PostgreSQL (`/api/health`).
- **Roles y sesiones:** `Administrador`, `Almacenero` y `Cajera`, con cookies `HttpOnly`, `SameSite=Lax` y activación automática de `Secure` detrás de HTTPS (`X-Forwarded-Proto: https`).

## Variables de entorno

Copia [.env.example](.env.example) a `.env` en tu máquina o servidor (nunca subas `.env` ni credenciales reales al repositorio):

| Variable | Uso | Valor de referencia |
| --- | --- | --- |
| `NODE_ENV` | Modo de ejecución | `development` en local · `production` en VPS/Render |
| `HOST` | Interfaz de escucha HTTP | `0.0.0.0` en LAN/Render · `127.0.0.1` detrás de Nginx |
| `PORT` | Puerto del servidor Node.js | `3000` |
| `TZ` | Zona horaria para fechas y tickets PDF | `America/Havana` |
| `COOKIE_SECURE` | Control del atributo `Secure` en cookies | Vacío (detección automática vía HTTPS / `X-Forwarded-Proto`) |
| `TPV_DATA_DIR` | Carpeta persistente para `imagenes/` y `tickets/` | Vacío (`./datos`) · en VPS ej. `/var/lib/la-guajira-tpv/datos` |
| `TPV_SKIP_JSON_MIGRATION` | Omite lectura de JSON heredados al arrancar | `1` en producción una vez migrado a PostgreSQL |
| `DATABASE_URL` | Cadena única de conexión PostgreSQL (opcional) | Prioritaria si está definida (útil en Render) |
| `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | Parámetros individuales de PostgreSQL | `127.0.0.1`, `5432`, `guajira_tpv`, usuario y clave local |
| `PGSSL`, `PGSSLMODE` | Control de TLS hacia PostgreSQL | Vacío/`false` para PG local · `true`/`require` para PG remoto |
| `PGPOOL_MAX`, `PG*_TIMEOUT_MS`, `PGRETRY_*` | Ajuste del pool, timeouts y reintentos | Ver valores por defecto en `.env.example` |
| `SSE_HEARTBEAT_MS`, `DB_HEALTH_CHECK_INTERVAL_MS` | Latido SSE y sondeo de salud BD | `25000` y `15000` |

## Uso en desarrollo local

1. Instala dependencias y compila la interfaz (el script `postinstall` compila `admin-dashboard` hacia `public/` usando `admin-dashboard/package-lock.json`):
   ```bash
   npm install
   ```
2. Crea tu `.env` local a partir de `.env.example` con las credenciales de tu PostgreSQL de desarrollo.
3. Inicia el servidor:
   ```bash
   npm start
   ```
   (En Windows también puedes usar `Iniciar-TPV.bat`).
4. Abre `http://localhost:3000`. Al arrancar, `server.js` verifica la conexión a PostgreSQL y aplica de forma idempotente las migraciones pendientes en `migrations/`.

### Comandos útiles

- `npm start`: inicia el servidor HTTP (`node server.js`). No reinstala dependencias al arrancar.
- `npm run build` / `npm run build:ui`: instala dependencias del frontend con `npm ci` solo cuando falta `node_modules` o cambia `admin-dashboard/package-lock.json`, y compila Vite hacia `public/`.
- `npm test`: ejecuta la suite automatizada de pruebas (`node --test`).
- `npm run migrate`: ejecuta migraciones SQL e importación idempotente JSON → PostgreSQL.
- `npm run db:clean`: **herramienta destructiva exclusiva de desarrollo** (`scripts/clean-db.js`). Elimina ventas, turnos, solicitudes y movimientos mediante `TRUNCATE ... CASCADE`. Está bloqueada con `NODE_ENV=production` y exige confirmación explícita (`npm run db:clean -- --confirm-dev-clean`). **Nunca debe ejecutarse en producción.**

## Preparación para despliegue en Ubuntu 24.04 (VPS Hostinger)

El proyecto mantiene plena compatibilidad con **Render** y está preparado para desplegarse en un VPS Ubuntu 24.04 bajo los siguientes lineamientos:

1. **Runtime y base de datos en Ubuntu 24.04:**
   - Instalar **Node.js 22 LTS** (por ejemplo vía NodeSource; evitar el paquete `nodejs` 18.x por defecto de Ubuntu).
   - Instalar **PostgreSQL 16** local escuchando en `127.0.0.1:5432` y configurar la zona horaria del sistema (`TZ=America/Havana`).
2. **Almacenamiento persistente fuera del repositorio:**
   - Definir `TPV_DATA_DIR=/var/lib/la-guajira-tpv/datos` para que `imagenes/` y `tickets/` sobrevivan a cualquier actualización desde GitHub.
   - Definir `TPV_SKIP_JSON_MIGRATION=1` para evitar lecturas innecesarias de archivos JSON heredados.
3. **Ejecución en instancia única:**
   - Ejecutar `node server.js` mediante `systemd` (o PM2 en modo `fork` con **1 sola instancia**), escuchando en `HOST=127.0.0.1` y `PORT=3000`.
   - No usar modo clúster multi-proceso: las sesiones activas y los clientes SSE residen en memoria del proceso.
4. **Proxy inverso Nginx + HTTPS:**
   - Terminar TLS con Let's Encrypt/Certbot y reenviar `X-Forwarded-Proto $scheme` para que las cookies `tpv_session` incluyan automáticamente `Secure`.
   - Configurar `client_max_body_size 20m;` para admitir subidas de imágenes de hasta 15 MB.
   - En `location = /api/events`, configurar `proxy_http_version 1.1;`, `proxy_set_header Connection "";`, `proxy_buffering off;` y `proxy_read_timeout 3600s;` para mantener estables las conexiones SSE.
5. **Verificación y cierre limpio:**
   - Comprobar estado con `GET /api/health` (`ok: true`, `dbConnected: true`, `uiReady: true`).
   - El servidor soporta cierre ordenado ante `SIGINT` y `SIGTERM`.

## Seguridad del repositorio

- Nunca versionar `.env`, `.env.*` (salvo `.env.example`), certificados (`*.pem`, `*.key`, `*.crt`), `public/` ni `datos/`.
- Proteger el `.env` de producción en el VPS con permisos `600` y restringir el firewall (`ufw`) a los puertos `22`, `80` y `443`.
