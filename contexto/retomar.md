# Para retomar

Última sesión: 01-11-2026. Objetivos 1 a 6 terminados: cualquier consulta, incluido el Informe completo con el
análisis histórico, se crea en el sitio, se procesa sola y muestra sus capas y cifras reales. K1 cumple (12 consultas
de 25 km² entre 6 y 11,5 s); K9 y CP-14 también (Informe de 81 km² 2019–2026 en 31–112 s, ninguna invocación sobre 300 s).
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
| **Objetivo 4: `procesamiento/` + worker de consulta rápida** | ✅ 4.0 a 4.7 (`04-procesamiento/objetivo.md`) |
| **Objetivo 5: análisis histórico en el plan Hobby** | ✅ 5.0 a 5.6: Informe completo de 81 km² 2019–2026 en 31–112 s (K9, CP-14) |
| **Objetivo 6: reporte PDF, descargas, soporte y panel admin** | ✅ 6.0 a 6.6 (archivos 24 h, cifras para siempre) |
| **Objetivo 7: pruebas CP-01 a CP-16, carga, seguridad y monitoreo** | 7.0 ✅ (humo: CP-02, 04, 05, 09, 13, 15 y 16 en el sitio), 7.1 ✅ (CP-08: circuito de Open-Meteo), 7.3 ✅ (seguridad: 116 pruebas de ataque, CSP y cabeceras), 7.4 ✅ (UptimeRobot + vigilante `geoclick-vigilante`), 7.5 ✅ (GitHub Actions en verde), 7.6 ✅ (informe de pruebas: `07-pruebas/informe-pruebas.md`, Word local y versión en claude.ai). 7.2 pospuesto; monitoreo: UptimeRobot del autor + vigilante propio (7.4) |

Pruebas al cierre (02-11-2026), todas en verde también en GitHub Actions: 117 de base (`npm run db:test` en la
raíz), 148 unitarias y 93 de interfaz en `web/`, 80 de la API (`python -m uv run pytest` en `api/`; con
`GEOCLICK_PRUEBA_REAL=1` suma la de Supabase real), 104 de procesamiento sin red (`python -m uv run pytest -m "not red"`
en `procesamiento/`) y 22 con red. Cobertura del backend: API 87 %, procesamiento 87 % (CI exige 70 %). Asesor de
Supabase (`npx supabase db advisors --linked`): solo el aviso de contraseñas filtradas (plan Pro). Migraciones aplicadas: 32.

La CLI tiene sesión iniciada y el proyecto enlazado: `npx supabase db push --linked` sube las migraciones
nuevas y `npx supabase db query --linked "<sql>"` consulta la base remota (solo lecturas para verificar;
pasar el SQL directo en la línea, no desde un archivo temporal).

## Lo que sigue

- `referencias/` es la carpeta del autor para sus referencias (lo que sea zip, pdf o docx queda fuera de git).
  De ahí salió el fondo de relieve (`01-frontend/direccion-visual.md`).
- **Correo real (Gmail SMTP `geoclickoficial@gmail.com`):** recuperar la contraseña y verificar el correo al crear la
  cuenta funcionan en el sitio («Confirm email» activado; CP-01 completo). Las cuentas de prueba nuevas por la API admin
  se crean con `email_confirm: true`, así que no les afecta.
- **Objetivo 7** (`07-pruebas/objetivo.md`): 7.0 hecho (humo en producción con `humo_cuentas.py` + `shots/humo.cjs`
  en la carpeta temporal). Sin Docker en el equipo del autor: carga con Python y seguridad con revisiones propias.
  Monitoreo: página de estado del autor https://stats.uptimerobot.com/WXwNhVFoFJ (sus monitores se leen sin clave en
  `https://stats.uptimerobot.com/api/getMonitorList/WXwNhVFoFJ`): desde el 02-11-2026, 3 monitores HTTP(s) cada 5 min,
  portada, «api health» (`/api/health`) y «health» (`/worker/health`), todos al 100 %. La página pública no muestra las
  URLs; el autor las configuró. Cabeceras y CSP en `vercel.json`: una URL externa nueva en la app
  necesita entrar en la CSP. La base real tiene ahora dos
  perfiles del autor (su admin y una cuenta de usuario creada el 02-11): no se tocan.
- Conservación (6.6): archivos 24 h, cifras para siempre; `pg_cron` `geoclick-limpieza-vencidos` cada 15 min →
  `/worker/limpieza`. Para probarla en el sitio: vencer a mano (`update resultado set expira_en = now() - …`) y llamar
  `select privado.barrer_vencidos()`.
- Soporte (6.4): `/admin/incidencias`; para probar en el sitio hace falta una cuenta admin de prueba (`update perfil set
  rol = 'admin'` sobre una `geoclick.prueba.*`, que se borra al final).
- Reporte PDF (6.2): `POST /api/consultas/{id}/reporte` → worker `/worker/reporte` → `reportes/<consulta>.pdf` y
  `reporte` (30 días). La limpieza de pruebas (`limpiar_todo.py`) ya borra esos PDF.
- pg_net corta toda llamada al worker a los 3 s (paso 5.6): lo que hace cada llamada está en el log de Vercel, no en
  `net._http_response`. Línea de tiempo de una consulta: archivos de pgmq (`vt` − visibilidad, `archived_at`).
- Pruebas en el sitio: `informe_real.py` (secuencial / ráfaga), `sin_espera_real.py`, `shots/paso56.cjs` en la
  carpeta temporal de la sesión. Las cuentas nuevas se activan con el paquete x antes de comprar otro.
- La base guarda la caché de clima por celda (`privado.clima_celda`, 12 celdas) y las revisiones del vigilante
  (`privado.vigilancia`, 7 días): no son datos de prueba, se dejan.
- Limpieza tras pruebas reales: borrar primero las cuentas (arrastran sus consultas) y después `resultado` y
  los mensajes; al revés, la regla de `consulta_producto` impide borrar resultados en uso.
- Prueba de punta a punta de la API contra servicios reales (como en el 3.3): cuentas
  `geoclick.prueba.*@mailinator.com` creadas con `/auth/v1/admin/users` y la clave de `api/.env.local` (sin
  imprimirla), paquete x pagado con `crear_orden` + `confirmar_pago` como la persona, llamadas a la API con su
  token. Al terminar: borrar los mensajes de la cola por `message ->> 'consulta'` y luego las cuentas; la base
  debe quedar con el perfil admin del autor y su propia actividad (sus órdenes, movimientos y consultas: no se tocan), más
  las celdas de clima en caché. Borrar solo lo de las cuentas `geoclick.prueba.*`.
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
- San José de Maipo, aluviones e incendios: su reporte salió de una versión anterior del notebook; se mantiene el
  notebook actual (169,2 ha de cicatrices y 73,6 quemadas, reporte 173,3 y 99,4) y queda como hallazgo (autor, 01-11-2026).
- Dirección visual: taste-skill, modo app screens, estilo `framed-sheet` con la paleta turquesa del boceto.

## Cómo trabajar

- Un paso a la vez; al cerrar cada uno: pruebas en verde, capturas a 1440/768/390 revisadas, contexto
  actualizado, commit y push a `main` (Vercel despliega desde ahí).
- Comandos en `web/`: `npm run dev`, `npm test`, `npm run test:e2e`, `npm run build`, `npm run lint`.
- Comandos en la raíz: `npm run db:test` (migraciones + pruebas en PGlite), `npx supabase …` (CLI).
- API en `api/`: `python -m uv run pytest` y `python -m uv run uvicorn main:app` (uv, con `uv.lock` desde el 7.5). La clave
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
