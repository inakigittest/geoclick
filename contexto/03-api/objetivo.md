# Objetivo 3: API de consultas

Tareas del informe: **T08** (selección y validación del área, del lado del servidor) y **T09** (cola).
Fuente: `CONTEXTO_PROTOTIPO_GEOCLICK.md` §3 (arquitectura), §4 (P2, CU-04, CU-11, CU-17, CU-18) y §11.

## Alcance

La API FastAPI que recibe una consulta: valida el área, revisa en el catálogo STAC que haya datos para las
fechas (CU-17), cobra, reserva los créditos y deja la consulta en la cola; además entrega el estado de una
consulta y `/api/health`. El frontend en modo `api` crea las consultas con ella.

Fuera de este objetivo: el procesamiento (workers, objetivos 4 y 5). Al cerrar el objetivo 3 una consulta
queda **en cola** con sus créditos reservados y sin resultados (decisión del autor, 31-10-2026).

## Decisiones (31-10-2026, autor)

- **Mismo proyecto de Vercel**, con [Vercel Services](https://vercel.com/docs/services) (beta, todos los
  planes): el servicio `web` (Vite, carpeta `web/`) y el servicio `api` (FastAPI, carpeta `api/`) en un solo
  dominio; `/api/*` va a la API y el resto a la app. Sin CORS.
- **Clave secreta de Supabase** (`sb_secret_…`) solo en el servidor: el autor la pega en Vercel (Sensitive,
  sin prefijo `VITE_`) y en `api/.env.local` (fuera de git). Claude no la lee ni la imprime; los programas la
  toman del archivo.
- Las consultas quedan en cola hasta el objetivo 4.

## Pasos

| Paso | Contenido | Hecho cuando |
|---|---|---|
| 3.0 ✅ | Esqueleto FastAPI en `api/` y `GET /api/health`, que prueba la base; Vercel Services en el mismo proyecto | `https://geoclick-three.vercel.app/api/health` responde OK y la app sigue igual; pytest en verde |
| 3.1 ✅ | La API reconoce al usuario: valida el token de Supabase y lee su perfil | Pruebas de token válido, vencido, ajeno y sin sesión |
| 3.2 ✅ | Cola con pgmq (Supabase Queues): una cola rápida y otra histórica; reservar y encolar en la misma transacción | Pruebas de base: reservar deja la consulta y su mensaje, o ninguna de las dos cosas |
| 3.3 ✅ | `POST /api/consultas` (validación, disponibilidad en STAC, reserva y encolado) y `GET /api/consultas/{id}` | CP-03, CP-04, CP-05 y CP-13 contra la API; mismos rechazos y precios que la interfaz |
| 3.4 ✅ | El frontend crea consultas con la API; historial y estado desde Supabase, con Realtime | Recorrido en el sitio publicado: la consulta queda en cola, aparece en Historial y descuenta del saldo |

## Paso 3.4: el frontend con la API

- **Nueva consulta** crea con `POST /api/consultas`, con el `access_token` de supabase-js en `Authorization`
  (`web/src/services/api/apiBackend.ts`). Mismo origen: en Vercel `/api/*` va al servicio `api`; en local, Vite
  reenvía `/api` a la API publicada (`GEOCLICK_API=http://127.0.0.1:8000` para una local), en `npm run dev` y
  en `vite preview`.
- **Errores** (`apiFailure`): 422 `solicitud_invalida` y 402 saldo/tope → `QueryRejectedError` con la misma
  forma que el mock; 401 → `AuthError('sin_sesion')`; 403 `cuenta_inactiva` → `AuthError('cuenta_pendiente')`;
  el resto muestra la frase de la API. Nueva consulta ya no dice «el servidor no aceptó»: muestra cada problema
  con las mismas frases del formulario (`components/query/issueMessages.ts`), y `sin_imagenes` dice la fuente,
  las fechas y la tarea.
- **Resultado** lee con `GET /api/consultas/{id}`; un id que no es UUID (enlaces viejos del modo ejemplo) es
  «no encontrada». **Realtime** (IEventos): canal sobre `consulta` (`id=eq.…`) y `consulta_producto`
  (`consulta_id=eq.…`); cada cambio recarga la consulta por la API. Migración `…001800` agrega las dos tablas
  a `supabase_realtime`; Realtime aplica la RLS.
- **Historial** sale de Supabase bajo RLS (las propias), con la misma traducción fila → `Query` que usa la API
  (`toQuery`).
- Mientras ningún worker la tome, los productos de una consulta `pendiente` dicen «En cola».
- Los identificadores se muestran cortos (8 caracteres, `formatQueryId`): el UUID entero partía el título y la
  columna del historial. Los enlaces usan el id completo.
- Pruebas: 139 unitarias en `web/` (15 nuevas: fila → `Query`, errores de la API, frases de rechazo,
  `createQuery`/`getQuery` con `fetch` simulado, Realtime con un cliente falso, id corto), 79 de interfaz
  (modo ejemplo, sin cambios), 80 de base (la publicación de Realtime).
- **Verificado en el sitio publicado** con una cuenta creada por la interfaz (registro + pago simulado):
  Nueva consulta (Imágenes + Terreno, 3,4 km², último año) → resultado «En cola» en 2,8 s; un cambio de estado
  en la base llegó a la página abierta por Realtime en 0,8 s, sin recargar; la consulta aparece en Historial
  y el saldo quedó en 50; dos días sin escenas muestran «No hay escenas de Sentinel-2 L2A entre 12-10-2026 y
  13-10-2026 para «Imagen Sentinel-2 y NDVI». Amplía las fechas; no se cobró.». Capturas a 1440, 768 y 390
  revisadas. Cuenta, consulta y mensajes borrados.
- Pendiente menor: «Descargar reporte PDF» se ofrece aunque la consulta no haya terminado (avisa que el reporte
  llega al terminar); se revisa con el reporte en el objetivo 6.

## Paso 3.3: crear y leer una consulta

**`POST /api/consultas`**: recibe el `NewQuery` del frontend (`{area, request: {dateFrom, dateTo, services,
compare?}}`) y sigue el orden de P2 (`geoclick_api/consultas.py`):

1. Sesión (3.1) y cuenta `activa`; si no, 403 `cuenta_inactiva` sin tocar nada más.
2. **Revisión en la base** (`public.revisar_consulta`, migración `…001700`, solo `service_role`, no escribe):
   mismos problemas que `reservar_consulta` (tipo de usuario, Chile continental, fechas, servicios); si no hay,
   entrega el bbox del área y las tareas de su cotización. Así un área fuera de Chile no gasta una búsqueda.
3. **Disponibilidad (CU-17)** en Planetary Computer (`geoclick_api/stac.py` y `disponibilidad.py`): al menos
   una escena en el período para cada tarea satelital — Sentinel-2 L2A con nubes de la tesela < 80 % para
   `opticalRecent` y `opticalSeasons`, Sentinel-1 RTC para `radarHistory` — y Sentinel-2 en la ventana de
   comparación si se pidió. Terreno (DEM, WorldCover) y clima (Open-Meteo) no se buscan. Las búsquedas
   iguales se hacen una vez y en paralelo; reintento según la Tabla 33 (8 s; una vez tras 1 s ante timeout,
   5xx o 429).
4. **Reserva y encolado** con `reservar_consulta` (que vuelve a validar dentro de la transacción).
5. Responde 201 con la consulta leída como la persona y `Location: /api/consultas/{id}`.

**`GET /api/consultas/{id}`** lee con el token de la persona (no con la clave secreta): la RLS decide. La de
otra persona responde igual que una inexistente (404 `consulta_no_existe`, CP-13); un `admin` ve todas.

**La respuesta tiene la forma de `Query` del frontend** (`id`, `request` con `areaKm2` medido por PostGIS,
`area` en GeoJSON, `status`, `quote` = `cotizacion`, `reservedCredits`, `chargedCredits`, `products` en el
orden de la cotización, `createdAt`, `finishedAt`), para que el 3.4 la use tal cual.

**Rechazos** (`detail.codigo`, `detail.mensaje` y los datos con los nombres del frontend):

| Estado | Código | Datos | Cuándo |
|---|---|---|---|
| 401 | `sin_sesion`, `token_invalido`, `sesion_vencida` | | 3.1 |
| 402 | `saldo_insuficiente` / `tope_mensual` | `missingCredits` / `remainingThisMonth` | CU-18 |
| 403 | `cuenta_inactiva` | | cuenta pendiente de pago |
| 404 | `consulta_no_existe` | | CP-13 |
| 422 | `solicitud_invalida` | `issues` (los de `validateRequest` y `validateArea`, y `sin_imagenes`) | CP-04, CP-05, CU-17 |
| 503 | `catalogo_no_disponible`, `sin_conexion`, `sin_configuracion` | | nada se cobró |

`sin_imagenes` (nuevo): `{code, task, source, dateFrom, dateTo, comparison}`, por ejemplo «No hay escenas de
Sentinel-2 L2A entre 12-10-2026 y 13-10-2026». El frontend lo agrega a `RequestIssue` en el 3.4.

**Pruebas:** 63 de la API (29 nuevas: CP-03, CP-04, CP-05, CU-17 con y sin comparación, catálogo caído,
rechazos de saldo y tope, cuenta pendiente, cuerpos mal formados, demasiados vértices, CP-13, sin sesión;
búsquedas de CU-17 sin repetir; cuerpo de la búsqueda STAC, reintentos con 5xx, 429 y timeout, 4xx sin
reintento) y 3 de base para `revisar_consulta` (79 en total).

**Verificado de punta a punta** en local y en el sitio publicado, con Supabase y Planetary Computer reales y dos
cuentas temporales: CP-03 → 201 `pendiente` (50 créditos, 3,42 km²; 2,8 s en Vercel con arranque en frío);
el dueño la lee (200); otra persona → 404; CP-04 → 422 `area_excede_tipo`; CP-05 (Mendoza) → 422
`fuera_de_chile`; dos días sin escenas → 422 `sin_imagenes`; Informe con 50 créditos → 402
`saldo_insuficiente`; sin sesión → 401. Cuentas y mensajes borrados.

## Paso 3.2: las colas

- Migración `20261031001600_colas.sql`: instala **pgmq 1.5.1** (Supabase Queues) y crea `consultas_rapidas`
  y `consultas_historicas`.
- Una consulta aceptada deja **un mensaje por tarea** de su cotización, `{"consulta": <id>, "tarea":
  <tarea.codigo>}`, en la cola de su grupo (`tarea.grupo`): `climateSeries`, `terrain` y `opticalRecent` a la
  rápida; `radarHistory`, `opticalSeasons` y `climateHistory` a la histórica. Así cada tarea se reintenta y se
  liquida por separado, y un escaneo de radar largo no atrasa un mapa de terreno (riesgo 2 de la arquitectura).
- Lo hace un trigger `after insert` sobre `consulta` (`privado.encolar_consulta`), que corre **en la misma
  transacción** que `reservar_consulta`: o quedan la consulta, su movimiento y sus mensajes, o nada. No hubo
  que cambiar `reservar_consulta`.
- El esquema `pgmq` no lo ve la API: `anon`, `authenticated` y `service_role` no tienen uso sobre él. Los
  workers (objetivo 4) leerán con funciones propias.
- Pruebas (PGlite): PGlite no instala extensiones como pgmq, pero pgmq es SQL puro; `db.ts` corre el SQL
  oficial de la misma versión (`supabase/tests/vendor/pgmq-1.5.1.sql`, licencia PostgreSQL) en vez del
  `create extension`. Seis pruebas nuevas: las colas existen; un mensaje por tarea en la cola de su grupo; una
  consulta rechazada no deja mensajes; si el envío falla no se reserva nada; leer, ocultar y borrar un mensaje;
  las roles de la API no tocan las colas. 76 pruebas de base en total.
- Verificado en el proyecto real con una cuenta temporal: Terreno + Eventos reservó 70 créditos y dejó
  `terrain` en la rápida y `radarHistory` y `opticalSeasons` en la histórica. Se borraron los mensajes y la
  cuenta; la base quedó como antes.

## Paso 3.1: quién llama

- El frontend manda el `access_token` de la sesión de Supabase en `Authorization: Bearer …`.
- El proyecto firma los tokens con **ES256** (llave asimétrica) y publica la llave pública en
  `/auth/v1/.well-known/jwks.json`. La API verifica el token **sin otro secreto y sin consultar a Supabase en
  cada petición** (`geoclick_api/auth.py`): firma, `exp`, `iss` = `<proyecto>/auth/v1`, `aud` y `role` =
  `authenticated`, `sub` con forma de UUID. Rechaza HS256, `none` y llaves desconocidas.
- Las llaves se guardan en caché 10 minutos; un `kid` desconocido (rotación) las vuelve a pedir, como máximo
  cada 30 s. Si Supabase no responde y no hay caché: 503, no 401.
- Después lee el perfil con la clave secreta (`perfil` + `tipo_usuario`). Un token sigue valiendo hasta que
  vence (1 hora) aunque la persona cierre sesión: es el comportamiento normal de Supabase.
- Errores con código estable en `detail.codigo` y un mensaje para mostrar: `sin_sesion`, `token_invalido`,
  `sesion_vencida` (401, con `WWW-Authenticate: Bearer`); `sin_perfil`, `cuenta_suspendida` (403);
  `sin_conexion`, `sin_configuracion` (503). Una cuenta `pendiente_pago` sí entra; crear consultas lo
  revisa en el 3.3.
- `GET /api/perfil` devuelve el perfil de quien llama (id, nombre, correo, tipo de cuenta, rol, estado,
  organización, saldo, tipo de usuario y área máxima). Sirve para probar la sesión de punta a punta.
- Pruebas: 34 en `api/tests/` (token válido, sin sesión, vencido, nueve formas de token ajeno o falsificado,
  sin perfil, suspendida, pendiente, base o llaves caídas, caché y rotación de llaves, consulta del perfil).
  `tests/test_real.py` crea una cuenta `geoclick.prueba.api.*@mailinator.com`, inicia sesión, llama a la
  API y la borra; corre solo con `GEOCLICK_PRUEBA_REAL=1`.
- Dependencias nuevas: `pyjwt[crypto]` 2.15.1 y `cryptography` 50.0.2.

## Paso 3.0: esqueleto y Vercel Services

- `api/main.py` crea la app; `geoclick_api/` tiene la configuración (`config.py`), el acceso a Supabase
  (`database.py`), las dependencias (`deps.py`) y `health.py`. Solo existen rutas bajo `/api`
  (documentación en `/api/docs`).
- `GET /api/health` responde `{"estado", "base", "version"}` sin caché. `base` es `ok` si la API lee
  `parametro_precio` con la clave secreta; `sin_conexion` o `sin_configuracion` responden 503. `version` es el
  commit desplegado (`local` en el equipo).
- La configuración sale de las variables de entorno y, en local, de `api/.env.local`; el entorno manda.
- `vercel.json` en la raíz declara los servicios `web` (raíz `web/`, Vite, con la regla de SPA) y `api`
  (raíz `api/`, FastAPI, `main:app`); `/api/*` va a la API y el resto a la app. Se borró `web/vercel.json`.
- En el panel de Vercel: Framework Preset **Services**, Root Directory vacío, y las variables `SUPABASE_URL` y
  `SUPABASE_SECRET_KEY` (Sensitive). Las `VITE_*` del 2.6 siguen igual.
- Verificado en el sitio publicado: `/api/health` → 200 `{"estado":"ok","base":"ok","version":"b00b758"}`;
  `/api/nada` → 404 JSON; las rutas de la app (incluidas las profundas) siguen entregando la SPA; el bundle
  sigue en modo `api`, con la clave publicable y sin la secreta (la única aparición de `sb_secret_` es la
  comprobación de formato de supabase-js).
- Pruebas: 12 en `api/tests/` (salud con base simulada, configuración, `ping` con transporte simulado y una
  contra el Supabase real, que se salta sin `api/.env.local`). Avisa una deprecación de Starlette sobre
  `TestClient`; no afecta.

## Para más adelante

- **Catálogo de respaldo:** hoy CU-17 consulta solo Planetary Computer; la Tabla 28 pone Copernicus Data Space
  como respaldo. Se agrega con el circuit breaker de proveedores en el objetivo 4.
- `fastapi.testclient` avisa que Starlette pasará de `httpx` a `httpx2`; cambiar cuando salga la versión que lo
  exija.

- El informe supone Vercel **Pro** (funciones de hasta 800 s y 4 GB) para los workers del análisis
  histórico. Con el plan gratuito la API funciona; los límites se revisan en el objetivo 4 (o worker en AWS,
  como contempla la T09).
- Python: Vercel usa 3.12 (`api/.python-version`); en local hay 3.11. Para la API (Python puro) da igual;
  para la pila geoespacial del objetivo 4 conviene igualar versiones.
