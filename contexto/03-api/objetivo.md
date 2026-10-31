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
| 3.2 | Cola con pgmq (Supabase Queues): una cola rápida y otra histórica; reservar y encolar en la misma transacción | Pruebas de base: reservar deja la consulta y su mensaje, o ninguna de las dos cosas |
| 3.3 | `POST /api/consultas` (validación, disponibilidad en STAC, reserva y encolado) y `GET /api/consultas/{id}` | CP-03, CP-04, CP-05 y CP-13 contra la API; mismos rechazos y precios que la interfaz |
| 3.4 | El frontend crea consultas con la API; historial y estado desde Supabase, con Realtime | Recorrido en el sitio publicado: la consulta queda en cola, aparece en Historial y descuenta del saldo |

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

- El informe supone Vercel **Pro** (funciones de hasta 800 s y 4 GB) para los workers del análisis
  histórico. Con el plan gratuito la API funciona; los límites se revisan en el objetivo 4 (o worker en AWS,
  como contempla la T09).
- Python: Vercel usa 3.12 (`api/.python-version`); en local hay 3.11. Para la API (Python puro) da igual;
  para la pila geoespacial del objetivo 4 conviene igualar versiones.
