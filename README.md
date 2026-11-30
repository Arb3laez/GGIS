# Cotizador GGIS

Cotizador de GYG Innova Solutions SAS (CCTV, incendios, control de acceso, antihurto, SOLT). Es la versión modular del cotizador de un solo archivo (`cotizador-ggis-v68.html`).

Es un **monolito**: un solo despliegue, con el código dividido en dos carpetas.

| Carpeta | Qué contiene |
|---|---|
| **`backend/`** | API en Express 5 + SQLite (`node:sqlite`). En producción también sirve el front. |
| **`backend/domain/`** | Reglas de negocio puras: precios, nómina 2026, AIU, cierre real, indicadores. El front las importa para calcular en vivo. |
| **`front/`** | Interfaz en React 18 + Vite + TanStack Query + Zustand. Solo habla con el backend por `/api`. |

Más detalle en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Requisitos

- Node.js 22.13 o superior (recomendado 24).
- Opcional: Docker.

## Arranque en desarrollo

```bash
npm install
```

```bash
copy .env.example .env
```

```bash
npm run dev
```

- Web: http://localhost:5173 (con recarga en vivo)
- API: http://127.0.0.1:4000/api/health

Los datos quedan en `backend/data/` (base SQLite y adjuntos). Esa carpeta no se versiona.

### Lectura de cotizaciones de proveedor con IA (opcional)

Usa la misma `OPENAI_API_KEY` de la investigación de clientes (en `.env`, nunca en el código ni en el navegador) y el modelo de `OPENAI_MODEL`. Con la llave, la IA lee el PDF o la imagen del proveedor y relaciona sus líneas con los ítems de la cotización ("Asociar precios a ítems existentes"). Sin la llave, la importación de PDF usa el lector de texto del PDF, la asociación usa reglas y las imágenes quedan solo como adjunto.

### Logos

Los logos de la oferta están en `front/public/brand/`. Si cambian, se pueden volver a extraer del HTML original:

```bash
npm run legacy:extract-assets -- "C:\ruta\cotizador-ggis-v68.html"
```

## Migrar los datos del cotizador anterior (v40–v68)

1. En el cotizador anterior: **Cotizaciones guardadas → Exportar todas (respaldo)**. Se descarga `cotizaciones-ggis-AAAA-MM-DD.json`.
2. En este cotizador: **Cotizaciones → Importar respaldo** y elige ese archivo.

Se conservan los números OT (si están libres), los estados, la bitácora de cierre y los adjuntos. El archivo de respaldo contiene datos de clientes: guárdalo solo en el almacenamiento corporativo aprobado y bórralo de Descargas después de importarlo.

### Cotizaciones con licitación / APU (función retirada)

La tarjeta **Licitación / APU** ya no existe. Las cotizaciones que se guardaron con el método `AIU licitación` (precio unitario = costo directo) se convierten a **AIU** al abrir la base o importar un respaldo, y se descartan los insumos y el APU. El precio de esas cotizaciones se recalcula: revísalo antes de reenviarlas.

## Producción

```bash
npm run build
```

```bash
npm start
```

O con Docker (datos en el volumen `ggis-data`; solo escucha en este equipo):

```bash
docker compose up -d --build
```

Luego abre http://localhost:4000 (o el puerto de `GGIS_PORT`).

### Acceso

El cotizador es solo para usuarios registrados. El primer administrador se crea al arrancar con estas variables del `.env` (ver `.env.example`), **solo si todavía no hay ningún usuario**:

```bash
ADMIN_EMAIL=nombre@empresa.com
ADMIN_PASSWORD=contraseña-inicial
```

Después de crearlo, borra `ADMIN_PASSWORD` del `.env`. Detrás de HTTPS, activa `COOKIE_SECURE=true`. La sesión dura `SESSION_HOURS` (12 h por defecto).

## Calidad

```bash
npm test
```

```bash
npm run typecheck
```

```bash
npm run lint
```

- Pruebas del dominio, incluidas 200 de **paridad** del método simple contra las fórmulas originales de la v68 y una réplica al peso de un presupuesto AIU por APU.
- Pruebas de integración HTTP del backend (SQLite en memoria): módulos, acceso (login, sesión, roles) e historial de actividad.
- Pruebas de la web (contenido de la oferta, redirecciones del login) y de la fecha de Colombia.

## Estructura

```
backend/
  src/
    main.ts               arranque del servidor
    app.ts                composición del monolito (módulos + middleware)
    config.ts             configuración validada
    db/                   conexión SQLite y migraciones
    modules/<módulo>/     routes → service → repositorio (auth: usuarios y sesiones; activity: historial)
  domain/src/             reglas de negocio (compartidas con el front)
    constants.ts          catálogos, parámetros laborales 2026, plantillas
    schemas.ts            esquemas zod (fuente única de la forma de los datos)
    pricing/              motor de precios, nómina, sugerencias y alertas
    closure/              costo real, auditoría paralela, precio objetivo
    analytics/            indicadores, seguimientos, recomendación histórica
    importers/            lectores de Excel, texto de PDF y filas pegadas
    legacy/               migración del respaldo v68
front/
  src/
    api/                  único punto de contacto con el backend
    features/editor       edición de la cotización (secciones)
    features/quotes       listado, indicadores, respaldo
    features/offer        oferta al cliente (imprimir/HTML/correo)
    features/settings     datos de la empresa
    features/auth         login, rutas protegidas, menú del usuario
    features/notifications campana: historial y seguimientos
  public/brand/           logos
```

## Pendientes recomendados

1. **Antes de exponer la app en la red:** proxy con HTTPS (`COOKIE_SECURE=true`), ajustar `trust proxy` para que el límite de intentos de login sea por usuario y no por proxy, respaldos automáticos del volumen `/data` (el respaldo JSON no incluye adjuntos) y una pantalla de **Usuarios** para crear cuentas y restablecer contraseñas.
2. **Conectar el correo de la empresa** (Microsoft 365 o Google) para registrar ofertas enviadas, respuestas de clientes y recordatorios en la campana.
3. **Decidir el AIU:** hoy los recargos y el margen internos también se aplican en AIU (ver `docs/ARQUITECTURA.md`, sección AIU).
4. **Validar con el área comercial/contable** dos reglas heredadas de la v68:
   - El IVA del proveedor (`¿+IVA 19%?`) se suma como costo; si es IVA descontable, infla el costo.
   - Los márgenes del cierre y de los indicadores comparan contra el total **con IVA** (igual que la v68).
5. PostgreSQL si varias personas van a usarlo a la vez desde distintos equipos.
6. Pruebas de interfaz (Playwright) para los flujos principales.
