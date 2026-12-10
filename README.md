# La Guajira — TPV Local (Sin Internet / Red Local)

Punto de venta visual 100 % local y offline. No requiere conexión a internet ni servicios externos; todos los datos, imágenes y tickets PDF se guardan directamente en tu disco duro dentro de la carpeta `datos/`.

## Cómo iniciar el TPV

1. Haz doble clic en **`Iniciar-TPV.bat`** (en Windows) o ejecuta en la terminal:
   ```bash
   npm start
   ```
2. Abre en el navegador **`http://localhost:3000`**.
3. Al arrancar, la consola mostrará también la dirección IP de tu red local (por ejemplo `http://192.168.1.50:3000`) para que puedas usarlo desde tablets, móviles u otros ordenadores conectados a la misma red local.

> Si otro equipo de tu red local no puede acceder al puerto `3000`, asegúrate de permitir Node.js / puerto `3000` en el Firewall de Windows para red privada.

## Qué incluye

- **Caja (TPV):** Cuadrícula visual con imagen, nombre del producto, descripción y precio. Al pulsar un artículo se añade a la cesta de la compra, con cálculo de cambio en efectivo y botón **Guardar venta y generar PDF**.
- **Artículos:** Herramienta para crear, editar, duplicar o eliminar artículos, definir su stock inicial/mínimo, subir imágenes desde el disco duro (arrastrar o seleccionar archivo) y exportar/importar el catálogo en JSON.
- **Inventario:** Control de existencias con alertas de stock bajo/agotado, valor total del inventario, entradas/salidas/ajustes manuales y descuento automático al registrar cada venta.
- **Historial y Tickets:** Consulta todas las ventas guardadas, abre o descarga de nuevo cualquier ticket PDF y descarga el registro completo en **CSV (Excel)** o **JSON**.
- **Configuración:** Personaliza nombre del comercio, NIF/CIF, dirección, moneda (configurada por defecto en **CUP**), formato de ticket (**Ticket térmico 80 mm** o **Folio A4**) y pie de página.

## Dónde se guardan los ficheros en el disco duro

Todo se guarda en la carpeta `datos/`:
- `datos/productos.json` — Catálogo de artículos y existencias actuales.
- `datos/movimientos_inventario.json` y `.csv` — Historial de entradas, salidas, ajustes y descuentos por venta.
- `datos/ventas.json` — Registro detallado de todas las ventas.
- `datos/ventas.csv` — Registro tabular compatible con Excel.
- `datos/config.json` — Configuración del comercio y numeración de tickets.
- `datos/imagenes/` — Imágenes subidas para los artículos.
- `datos/tickets/` — Tickets PDF generados por cada venta.
