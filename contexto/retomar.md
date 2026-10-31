# Para retomar

Última sesión: 31-10-2026. Objetivos 1 (frontend), 2 (Supabase) y **3 (API) terminados**: una consulta se crea
desde la interfaz y queda en cola con sus créditos reservados; falta procesarla (objetivo 4).
Sitio publicado en https://geoclick-three.vercel.app (app + API con Vercel Services), en `origin/main`, contra el
proyecto de Supabase `rnaoiwxdrccsqdhhplqb` (Postgres 17.6, PostGIS 3.3.7). La cuenta de administrador del
autor ya existe en la base real. Detalle en `03-api/objetivo.md` y `02-supabase/objetivo.md`.

## Dónde quedó el objetivo 3

| Paso | Estado |
|---|---|
| 3.0 Esqueleto FastAPI, `GET /api/health`, Vercel Services en el mismo proyecto | ✅ |
| 3.1 La API reconoce al usuario (token de Supabase y perfil), `GET /api/perfil` | ✅ |
| 3.2 Colas pgmq; reservar y encolar en la misma transacción | ✅ |
| 3.3 `POST /api/consultas` y `GET /api/consultas/{id}`, con disponibilidad en STAC | ✅ |
| 3.4 Frontend contra la API, con Realtime | ✅ |
| **Objetivo 4: `procesamiento/` + worker de consulta rápida** | **En curso**: 4.0 a 4.3 ✅; sigue 4.4 (`04-procesamiento/objetivo.md`) |

Pruebas al cierre: 80 de base (`npm run db:test` en la raíz), 139 unitarias y 79 de interfaz en `web/`, 63 de
la API (`.venv/Scripts/python -m pytest` en `api/`; con `GEOCLICK_PRUEBA_REAL=1` suma la de Supabase real).
Asesor de Supabase (`npx supabase db advisors --linked`): sin hallazgos de base; un aviso de Auth (protección
contra contraseñas filtradas desactivada, ver preguntas abiertas). Migraciones aplicadas: 19.

La CLI tiene sesión iniciada y el proyecto enlazado: `npx supabase db push --linked` sube las migraciones
nuevas y `npx supabase db query --linked "<sql>"` consulta la base remota (solo lecturas para verificar;
pasar el SQL directo en la línea, no desde un archivo temporal).

## Lo que sigue

- `referencias/` es la carpeta del autor para sus referencias (lo que sea zip, pdf o docx queda fuera de git).
  De ahí salió el fondo de relieve (`01-frontend/direccion-visual.md`).
- **Objetivo 4, paso 4.4:** el worker. Servicio `worker` de Vercel con raíz `procesamiento/` (FastAPI, endpoint
  protegido por secreto); toma tareas de `consultas_rapidas` mediante funciones SQL propias (`service_role` no
  ve `pgmq`); por tarea: revisar la caché (`resultado`, misma área, producto y fechas, 30 días), si no, correr
  `terrain_products`, `optical_products` o `climate_products`, subir PNG, GeoTIFF, CSV y JSON a un bucket privado
  de Storage, escribir `resultado` y `consulta_producto`, borrar el mensaje; al terminar la última tarea,
  `liquidar_consulta` con las tareas fallidas. Tabla 33 y circuit breaker en `proveedor`. Las pruebas de red de
  `procesamiento/` no deben correrse dos veces en un minuto (cuota de Open-Meteo).
- Prueba de punta a punta de la API contra servicios reales (como en el 3.3): cuentas
  `geoclick.prueba.*@mailinator.com` creadas con `/auth/v1/admin/users` y la clave de `api/.env.local` (sin
  imprimirla), paquete x pagado con `crear_orden` + `confirmar_pago` como la persona, llamadas a la API con su
  token. Al terminar: borrar los mensajes de la cola por `message ->> 'consulta'` y luego las cuentas; la base
  debe quedar con el perfil admin del autor, 1 orden y 1 movimiento.
- Para revisar las colas en la base real: `select * from pgmq.metrics_all()`. Si una prueba deja mensajes,
  borrarlos por `message ->> 'consulta'` antes de borrar la cuenta.
- **Correo (pregunta abierta):** Resend como servidor de correo de Supabase necesita un dominio verificado;
  con él se reactiva «Confirm email».

## Decisiones vigentes (detalle en `00-estado-y-decisiones.md`)

- Créditos por esfuerzo, por tarea: factor de área (×2 sobre 25 km²) y factor de período en tareas
  históricas (referencia 8 años, mínimo 0,5, máximo 1,5). Clima histórico va en Clima. Calibrado a la
  Tabla 10. Ver `01-frontend/creditos-y-pagos.md`.
- Entrega parcial: se devuelven los créditos de cada tarea que falla.
- Chile continental = tierra + 12 millas de mar, sin islas oceánicas ni países vecinos (Natural Earth).
- Pagos simulados con el mismo recorrido que Flow/Khipu; la cuenta nueva se activa al confirmar el pago.
- Cambio a usuario avanzado inmediato y sin costo, desde Créditos.
- Comparar períodos: casilla junto a Imágenes, sin costo extra; una sola leyenda para ambos mapas.
- Organizaciones: compras a la bolsa común; el administrador asigna y fija topes; los integrantes no compran.
- Portada: *El producto en acción*, con imágenes reales del reporte de San José de Maipo (`01-frontend/portada.md`).
- Logo: propuesta 02 «Clic sobre el terreno», cursor naranja sobre curvas en tinta, Sora solo en el nombre
  (`01-frontend/logo.md`).
- Dirección visual: taste-skill, modo app screens, estilo `framed-sheet` con la paleta turquesa del boceto.

## Cómo trabajar

- Un paso a la vez; al cerrar cada uno: pruebas en verde, capturas a 1440/768/390 revisadas, contexto
  actualizado, commit y push a `main` (Vercel despliega desde ahí).
- Comandos en `web/`: `npm run dev`, `npm test`, `npm run test:e2e`, `npm run build`, `npm run lint`.
- Comandos en la raíz: `npm run db:test` (migraciones + pruebas en PGlite), `npx supabase …` (CLI).
- API en `api/`: `.venv/Scripts/python -m pytest` y `.venv/Scripts/python -m uvicorn main:app`. La clave
  secreta está en `api/.env.local` (la pegó el autor): no leer ni imprimir ese archivo; las pruebas lo usan.
- Los pasos sin cambios de interfaz (2.0 a 2.4) no llevan capturas.
- Modo `api` en local: `npm run dev` en `web/` lee `web/.env.development.local` (fuera de git). Las pruebas
  contra Supabase usan correos `geoclick.prueba.*@mailinator.com` y se borran al terminar
  (`delete from auth.users where email like 'geoclick.prueba.%'`).
- Capturas: build + `npx vite preview --port 4173` y un script de Playwright con `channel: 'chrome'`
  fuera del repo (carpeta temporal de la sesión).
- Para entrar a la app con datos de ejemplo: botones "Entrar como…" en `/ingresar` (clave `geoclick2026`).
  Cuentas de ejemplo con nombre de rol: `usuario@example.cl`, `admin.org@consultoramaullin.example.cl`,
  `admin@example.cl`; integrantes `integrante1@…` e `integrante2@consultoramaullin.example.cl`.

## Pendientes anotados

- Límite de Chile en PostGIS (`procesamiento/limites/chile_continental.py`): paso 2.3.
- Funciones SQL de saldo para asignar créditos (bolsa −N y persona +N en una transacción) y para el tope
  mensual; `movimiento_credito` con `organizacion_id` para los movimientos de la bolsa.
- Gestión de incidencias por soporte (clasificar P1–P4, responder, resolver): objetivo 6.
- API: cotización con el número real de escenas; buscador de lugares vía Nominatim desde el servidor.
- Confirmar condiciones de uso de los mapas base de Esri sin clave.
- La carpeta `primera iteración/` ya está copiada en `web/` y fuera de git; se puede borrar.
