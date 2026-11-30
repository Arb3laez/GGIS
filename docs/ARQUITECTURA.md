# Arquitectura del Cotizador GGIS

Este proyecto es un **monolito**: se despliega como un solo proceso. El código está dividido en dos carpetas, `backend/` y `front/`. En producción el backend sirve la API y también el front compilado.

```
Cotizador-GyG/                         (un solo despliegue: Docker o `npm start`)
│
├── front/      React + Vite            ─ features/editor · quotes · offer · settings · auth · notifications
│     │                                  ─ api/  ← único punto que llama al backend
│     │   HTTP /api
│     ▼
├── backend/    Express 5               ─ modules/quotes · catalog · attachments · imports
│     │                                  ─ modules/exchange-rate · analytics · backup · reports · settings
│     │                                  ─ modules/auth (usuarios, sesiones) · activity (historial)
│     │                                  ─ db/  SQLite (data/cotizador.sqlite) + data/attachments/
│     │
│     └── domain/  TypeScript puro, sin I/O
│                  esquemas · motor de precios · nómina · cierre · indicadores · importadores
│                  (lo usa el backend y lo importa el front para calcular en vivo)
```

## Capas

| Capa | Dónde | Responsabilidad | Regla |
|---|---|---|---|
| **Dominio** | `backend/domain` | Fórmulas de precio, nómina (CST 2026), AIU, cierre real, indicadores, lectores de Excel/PDF/texto, migración del formato v68 | Sin I/O, sin React, sin Express. 100% probado con pruebas unitarias. |
| **Backend** | `backend/src/modules/*` | Persistencia, numeración consecutiva, adjuntos, IA, TRM, reportes Excel, respaldo | Cada módulo tiene `*.routes.ts` (HTTP) → `*.service.ts` (casos de uso) → repositorio/SQL. Las rutas no tienen lógica de negocio. |
| **Front** | `front/src/features/*` | Interfaz | Calcula en vivo con el **mismo** dominio; el servidor recalcula al guardar. |

### Por qué el dominio es compartido
En la v68 las fórmulas vivían mezcladas con el DOM. Ahora hay una sola implementación (`computeQuote`), y la usan:
- la web, para mostrar los totales mientras se edita;
- la API, para guardar los totales del listado sin confiar en lo que envía el navegador;
- los reportes (Excel de análisis de costos y oferta).

La prueba `backend/domain/src/pricing/engine.test.ts` compara el motor nuevo contra una copia de las fórmulas originales de la v68 en 200 cotizaciones aleatorias. Si alguien cambia una fórmula sin querer, esa prueba falla.

## Módulos de la API

| Ruta | Módulo | Qué hace |
|---|---|---|
| `POST /api/auth/login` · `/logout` · `/password`, `GET /api/auth/me` | auth | Inicio y cierre de sesión, quién está conectado y cambio de contraseña. Son las únicas rutas (con `/api/health`) que no exigen sesión. |
| `GET /api/notifications`, `POST /api/notifications/read` | activity | Historial de la campana (quién hizo qué y cuándo, leído/no leído por usuario) y seguimientos vencidos y próximos. |
| `POST /api/quotes/:id/events` | activity | Acciones que pasan en el navegador y quedan en el historial: abrir el correo de la oferta y generar el paquete para Dropbox. |
| `GET/POST /api/quotes`, `GET/PUT/DELETE /api/quotes/:id` | quotes | CRUD. El número `OT-0001` lo asigna el servidor en una transacción. `PUT` exige `version` (control de concurrencia optimista: 409 si otra persona guardó antes). `DELETE` es borrado lógico. |
| `PATCH /api/quotes/:id/status`, `POST /api/quotes/:id/duplicate`, `POST /api/quotes/:id/supersede` | quotes | Cambio rápido de estado, duplicado y sustitución (la anterior queda como Sustituida y vinculada a la nueva). |
| `GET /api/quotes/:id/cost-analysis.xlsx` | reports | Hoja interna de análisis de costos (4 pestañas). |
| `GET/POST /api/quotes/:id/attachments`, `GET /api/attachments/:id/file` | attachments | Adjuntos en disco. El tipo real se detecta por los primeros bytes del archivo. |
| `POST /api/imports/spreadsheet` · `/document` · `/text` | imports | Previsualización de ítems desde Excel/CSV, PDF/imagen (IA en el servidor, o texto del PDF como respaldo) o filas pegadas. |
| `GET /api/catalog` | catalog | Catálogo de materiales que se aprende al guardar. |
| `GET /api/exchange-rate` | exchange-rate | TRM oficial (Superfinanciera vía datos.gov.co) con respaldo de tasa de mercado; caché en memoria. |
| `GET /api/analytics/dashboard` · `/history` | analytics | Indicadores comerciales, precisión del presupuesto y recomendación histórica. |
| `GET /api/backup/export`, `POST /api/backup/import` | backup | Respaldo JSON (**solo administradores**). Importa también el formato del cotizador v40–v68. No incluye los adjuntos. |
| `GET/PUT /api/settings/company` | settings | Datos de la empresa y firma para la oferta. Guardarlos (`PUT`) es **solo para administradores**. |

Todas las rutas, salvo `/api/health` y `/api/auth/*`, exigen sesión iniciada (401 si no hay).

Errores: siempre `{"error": {"code", "message", "details?"}}`, con códigos HTTP correctos (422 validación, 404, 409 conflicto, 413 archivo grande, 503 servicio externo).

## Datos

- **SQLite** usando el módulo que trae Node (`node:sqlite`), sin dependencias nativas. Las migraciones están en `backend/src/db/migrations.ts` y se versionan con `PRAGMA user_version`.
- La tabla `quotes` guarda la cotización completa como JSON (`data`), más columnas de resumen indexadas (estado, unidad, totales) para el listado y los indicadores.
- Los adjuntos van en `backend/data/attachments/` (en Docker, en el volumen `/data`) (no en la base ni en el navegador).
- La migración `v3` retiró la función de licitación/APU: las cotizaciones guardadas con el método `aiu_bid` pasan a `aiu` y se descartan los campos `bid`, `supplies` y `apuParams`.
- Tablas de acceso (`v8`): `users` (correo, rol, contraseña con hash scrypt) y `sessions` (solo el hash SHA-256 del token de la cookie, nunca el token).
- Historial (`v9`): `activity` (tipo, cotización, número y cliente copiados, mensaje, quién y cuándo) y `activity_reads` (qué eventos vio cada usuario). El número y el cliente se copian para que el historial se lea aunque la cotización se elimine.
- **Fechas:** «hoy» es el día **en Colombia** (`America/Bogota`, en `todayIso`), no en hora universal. Así, de noche no cambia la fecha de la oferta ni los seguimientos vencidos, aunque el contenedor corra en UTC.
- **Para varios usuarios en red:** el acceso a datos está aislado en repositorios/servicios. Pasar a PostgreSQL implica cambiar `db/` y los repositorios, sin tocar dominio ni web.

## Seguridad

- La llave de la IA (`OPENAI_API_KEY`) vive **solo** en el servidor (variable de entorno). El navegador nunca la ve.
- **Acceso solo para usuarios registrados** (módulo `auth`):
  - Roles: **Administrador** (todo, incluidos respaldos y configuración) y **Comercial**.
  - Contraseñas con hash **scrypt** y sal propia. El login responde lo mismo, y tarda lo mismo, si el correo no existe o si la contraseña está mal.
  - Sesión en una cookie `ggis_sid` **HttpOnly** y **SameSite=Lax** (y `Secure` con `COOKIE_SECURE=true` detrás de HTTPS). Dura `SESSION_HOURS` (12 h por defecto). Cambiar la contraseña cierra las demás sesiones.
  - Límite de 10 intentos fallidos de login por IP cada 15 minutos.
  - El primer administrador se crea al arrancar con `ADMIN_EMAIL` y `ADMIN_PASSWORD`, **solo si no existe ningún usuario**. Después de crearlo conviene borrar `ADMIN_PASSWORD` del `.env`. Los demás usuarios los registra la empresa.
  - En la web, `/login` es la única ruta pública; las demás redirigen al login si no hay sesión (recordando la página para volver después). El destino de regreso solo acepta rutas internas.
- Por defecto la API escucha en `127.0.0.1` (solo este equipo). Para usarla en red, ponla detrás de un proxy con **HTTPS** y activa `COOKIE_SECURE=true`.
- Validación con zod en toda entrada, cabeceras de seguridad con helmet (CSP), CORS restringido, límite de tamaño de archivos, límite de frecuencia en la lectura con IA, detección del tipo real de los archivos y nombres en disco sin datos del usuario.
- El repositorio **no contiene datos de clientes**. La v68 traía 28 cotizaciones reales embebidas; aquí se cargan solo importando un respaldo. `data/`, los respaldos `.json`, las capturas de pantalla de la raíz y `docs/propuestas/` están en `.gitignore`.

## Decisiones que cambiaron respecto a la v68

| v68 | Ahora | Motivo |
|---|---|---|
| `localStorage` del navegador | SQLite en el servidor | Los datos ya no se pierden al borrar el navegador, se comparten y se pueden respaldar. |
| Número OT por navegador | Consecutivo en el servidor | Evita números duplicados entre equipos. |
| Adjuntos en base64 dentro de la cotización | Archivos en disco | El tamaño de las cotizaciones ya no llena el almacenamiento. |
| `fetch` a la API de IA desde el navegador, sin llave | Proxy en el servidor con SDK oficial y salida estructurada | Funciona fuera de claude.ai y no expone credenciales. |
| TRM de mercado (open.er-api) | TRM oficial con respaldo | Es la tasa que aplica en Colombia. |
| PDF con html2pdf (imagen rasterizada) | Imprimir → Guardar como PDF (texto real) + HTML descargable | El PDF queda con texto seleccionable y más liviano. |
| Datos de la empresa y firma en el código | Pantalla de Configuración | Se cambian sin tocar código. |
| Recalcular todo O(n²) en cada tecla | Una pasada O(n) memoizada | Rendimiento con muchos ítems. |
| Sin usuarios: cualquiera con acceso al equipo | Login con roles, sesiones e historial de actividad | Saber quién hizo qué y proteger los datos de clientes. |

## AIU

Así calcula hoy el motor (`computeQuote`) en el método AIU:

```text
Costo total = CD × (1 + pólizas + impuestos + financiamiento + imprevistos internos + administración interna)
Subtotal    = Costo total ÷ (1 − margen)        ← repartido entre los ítems
A   = Subtotal × %A
I   = Subtotal × %I
U   = Subtotal × %U
IVA = U × %IVA
Total = Subtotal + A + I + U + IVA
```

Es decir, los recargos y el margen internos **también se aplican en AIU**, y la A, la I y la U van encima (regla heredada de la v68).

> **Decisión pendiente.** Si los recargos y el margen internos no están en 0, la administración, los imprevistos y la utilidad se cobran **dos veces**. Con ellos en 0, el resultado es el del presupuesto por APU: `Total = CD × (1 + A + I + U) + IVA × U`. Lo verifica `backend/domain/src/pricing/aiu-apu.test.ts`, que reproduce al peso un presupuesto por APU.

`suggestAiu` propone los porcentajes según el tamaño del proyecto, la solución, el tipo de servicio, la complejidad, el peso de la mano de obra, los importados y la forma de pago.

## Personal fijo

Cada fila de personal representa un **cargo con su perfil de pago** (salario, factor prestacional, auxilio, días y horas extra) y tiene una `quantity` con el número de personas. El costo del cargo es el costo por persona × cantidad.

`consolidateStaff` agrupa las filas repetidas del mismo perfil sumando cantidades. El editor lo hace al salir del campo Cargo y con el botón **Consolidar cargos**, para que no se repita el mismo cargo cuando hay dos, tres o cuatro personas.

Los cargos típicos de `STAFF_ROLE_PRESETS` autocompletan salario, factor prestacional y auxilio de transporte al elegirlos. Las horas extra se cargan por concepto y se clasifican en **día de semana (lunes a sábado)** o **domingo o festivo**; el selector muestra la tarifa por hora y el panel liquida horas extra, recargos nocturnos y festivos con las tarifas legales. El sábado se liquida como día de semana salvo que sea festivo.
