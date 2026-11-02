# Objetivo 7: pruebas CP-01 a CP-16, carga, seguridad y monitoreo

Tareas del informe: **T14** (pruebas unitarias y de integración, continuas) y **T15** (QA: sistema, carga y seguridad).
Fuente: `CONTEXTO_PROTOTIPO_GEOCLICK.md` §10 (KPI, OLA-01, Tabla 53 y herramientas) y §3 (monitoreo con UptimeRobot).

**Estado (02-11-2026): terminado salvo 7.2 (CP-12, carga), pospuesto por el autor.** Informe de pruebas: `informe-pruebas.md`
(y `informe-pruebas.docx`, local, fuera de git; versión comentable en https://claude.ai/artifact/XeNtWXBxXTNswsEts6Ecgo).

## Lo que ya existe

- **Pruebas automatizadas:** 111 de base (PGlite: saldos, RLS, colas, worker, vencimiento), 80 de la API, 114 de
  procesamiento (92 locales y 22 con datos reales), 144 unitarias y 82 de interfaz en `web/` (Playwright con datos de
  ejemplo, incluida una revisión de accesibilidad con axe).
- **Verificaciones en el sitio** hechas paso a paso: K1 (4.7), K9 y CP-14 (5.6), reporte (6.2), descargas (6.3),
  soporte (6.4), estadísticas y CP-11 (6.5), vencimiento (6.6).
- **No hay:** integración continua (GitHub Actions), medición de cobertura, prueba de carga, escaneo de seguridad ni
  monitoreo externo. En este equipo no están instalados Docker (para OWASP ZAP) ni k6.

## Casos de prueba (Tabla 53): dónde están

| CP | Caso | Hoy | Falta |
|---|---|---|---|
| CP-01 | Registro válido: cuenta y correo | Base, interfaz; **en el sitio con correo real** (01-11-2026): confirmación de correo por Gmail SMTP, enlace, pago del paquete x, cuenta activa | — |
| CP-02 | Contraseña incorrecta: error y sin token | Interfaz (mock), API; **en el sitio (7.0)**: «Correo o contraseña incorrectos.», sin sesión en el navegador | — |
| CP-03 | 3 km² en Chile: consulta pendiente | API, interfaz; en el sitio (3.3) | — |
| CP-04 | Normal con 30 km²: rechazo y oferta de avanzado | Base, API, interfaz; **en el sitio (7.0)**: «pasa a usuario avanzado» y la API 422 `area_excede_tipo` con `upgradeTo: avanzado` | — |
| CP-05 | Fuera de Chile: rechazo | Base, API, interfaz; **en el sitio (7.0)**: Mendoza, «fuera de Chile continental» y la API 422 `fuera_de_chile` | — |
| CP-06 | Imagen con fecha de captura y fuente | Interfaz; en el sitio (4.2, 4.6) | — |
| CP-07 | NDVI: leyenda −1 a 1 y fecha | Interfaz; en el sitio (4.6) | — |
| CP-08 | Open-Meteo caído: NASA POWER, con la fuente | Unitarias (respaldo y circuito); **en el sitio (7.1)**: con el circuito de Open-Meteo abierto, Clima en 13,2 s desde NASA POWER y la pantalla lo dice | — |
| CP-09 | Comparar dos períodos: misma escala y leyenda | Interfaz (mock); **en el sitio (7.0)**: escenas reales del 15-10-2023 y 14-10-2026, dos mapas y una sola leyenda NDVI de −1 a 1 | — |
| CP-10 | PDF con área, productos, fuentes y fecha | Unitaria; en el sitio (6.2) | — |
| CP-11 | Sin rol admin no modifica el catálogo | Base, interfaz; en el sitio (6.5) | — |
| CP-12 | 20 consultas rápidas simultáneas de 25 km²: P95 ≤ 15 s | — | La prueba de carga (7.2) |
| CP-13 | A pide la consulta de B: rechazo por RLS | Base, API; **en el sitio (7.0)**: «Consulta no encontrada» y la API 404, igual que una inexistente | — |
| CP-14 | Histórico de 81 km² 2019–2026: ≤ 10 min | En el sitio (5.6): 31–112 s, ninguna invocación sobre 300 s | — |
| CP-15 | Avanzado, Terreno en 60 km²: cobra 40 | Unitaria (cotización), interfaz; **en el sitio (7.0)**: «Consultar por 40 créditos» y «Se cobraron 40 créditos.» | — |
| CP-16 | `admin_org` asigna 300 con tope 200 | Base, interfaz; **en el sitio (7.0)**: bolsa 1.100 → 800 y persona +300 (movimientos −300 y +300), Informe de 160 y luego «te quedan 40 créditos» con Consultar deshabilitado | — |

## Propuesta de pasos

| Paso | Contenido | Hecho cuando |
|---|---|---|
| 7.0 ✅ | **Humo en producción:** un recorrido de Playwright contra el sitio publicado, con cuentas de prueba que se borran al final, para los CP que faltan comprobar en el sitio (02, 04, 05, 09, 13, 15, 16); la matriz de arriba con la evidencia de cada uno | Matriz CP-01…CP-16 completa, cada caso con su prueba o su verificación |
| 7.1 ✅ | **CP-08, proveedor caído:** el circuito de la Tabla 33 también para Open-Meteo (hoy solo Planetary Computer); con Open-Meteo bloqueado en `proveedor` (como lo dejaría el circuito, o a mano desde la base), el clima sale de NASA POWER y la pantalla lo dice | Consulta de clima en el sitio con la fuente «NASA POWER» |
| 7.2 | **CP-12, carga:** 20 consultas rápidas de 25 km² a la vez, en áreas distintas (sin caché), con un script (k6 o Python asíncrono); P95 de `tiempo_resp_ms`, fases del worker y errores; si no cumple, ajustar (concurrencia de Fluid compute, lecturas en paralelo) | P95 ≤ 15 s con 20 a la vez, o el ajuste y su medición |
| 7.3 ✅ | **Seguridad:** prueba de RLS «de ataque» con el token de una persona contra cada tabla, vista y función expuesta; búsqueda de secretos en el repositorio y en el JavaScript publicado; asesor de Supabase; cabeceras HTTP de seguridad (CSP, HSTS, X-Frame-Options) en `vercel.json`; OWASP ZAP en modo pasivo contra el sitio | Sin hallazgos altos; los demás anotados con su decisión |
| 7.4 ✅ | **Monitoreo (K2, OLA-01):** UptimeRobot cada 5 min sobre `/api/health`; un vigilante propio con `pg_cron` que, si el health check falla dos veces seguidas o la cuota de Open-Meteo pasa el 80 % (K8), abre una incidencia de origen «monitoreo» (P1/P2) que el admin ve en Incidencias | Una caída simulada abre su incidencia; K2 medido |
| 7.5 ✅ | **Regresión y cobertura:** GitHub Actions en cada push: pruebas de base, API, procesamiento sin red y `web/` (lint, unitarias, build, Playwright con datos de ejemplo); cobertura del backend ≥ 70 % (pytest-cov) | CI en verde en `main`; cobertura medida |
| 7.6 ✅ | **Cierre:** informe de pruebas para la tesis (matriz CP, KPI medidos, carga, seguridad, monitoreo) | Documento revisado por el autor |

## Respuestas del autor (01-11-2026)

- **CP-12 (carga): pospuesta.** El autor pregunta si se puede hacer en local para no perjudicar la página; se le
  explicó que en local se mide el equipo y no Vercel, y que sin usuarios reales una tanda corta contra producción no
  perjudica a nadie. Queda para cuando el autor decida.
- **Nuevo pedido:** botón «¿Olvidaste tu contraseña?» en Ingresar, que funcione de verdad, y verificar el correo al
  crear la cuenta. Ambos necesitan enviar correos a cualquier dirección: el correo de Supabase por defecto solo llega
  a los integrantes del proyecto, y Resend sin dominio verificado solo envía a la dirección del dueño. Opciones
  presentadas: dominio propio con Resend, o Gmail por SMTP con una contraseña de aplicación (sin comprar dominio).
- Monitoreo: se le explicó la diferencia entre UptimeRobot y el vigilante propio, y otras opciones; esperando su
  elección.

- **Herramientas (01-11-2026):** Docker no se puede instalar en el equipo del autor (versión de Windows incompatible).
  Sin k6 ni OWASP ZAP en Docker: la carga (CP-12, pospuesta) con un script de Python asíncrono y la seguridad (7.3)
  con revisiones propias (RLS «de ataque», cabeceras, secretos en el repositorio y en el JavaScript publicado, asesor
  de Supabase). ZAP queda opcional con su instalador de Windows, que no necesita Docker.

- **Monitoreo (01-11-2026):** UptimeRobot más el vigilante propio (opción recomendada). El autor creó su cuenta de
  UptimeRobot; los monitores los crea él, sin compartir claves: `GET /api/health` (responde 503 si la base no
  contesta), la portada y `GET /worker/health`, cada 5 minutos, con aviso a su correo y una página de estado
  pública cuya URL sirve de evidencia de K2. **Hecho (02-11-2026):** https://stats.uptimerobot.com/WXwNhVFoFJ con 3
  monitores (portada, «api health» y «health» del worker), 100 % desde su creación.

## Paso 7.0: humo en producción (01-11-2026) ✅

`shots/humo.cjs` (Playwright, Chrome) contra https://geoclick-three.vercel.app con tres cuentas
`geoclick.prueba.humo*@mailinator.com` creadas por `humo_cuentas.py` (A persona normal, B persona avanzada, O
organización avanzada con el paquete x y 10x en su bolsa); al final se borraron las cuentas, sus 3 consultas, 12
resultados (ninguno compartido con cuentas reales), 48 archivos de Storage, 8 mensajes archivados y la organización.

| CP | Resultado en el sitio | Tiempo |
|---|---|---|
| CP-02 | «Correo o contraseña incorrectos.», sigue en Ingresar, sin `auth-token` en el navegador | 2,8 s |
| CP-04 | «pasa a usuario avanzado» sin servicios; la API: 422 `area_excede_tipo`, `limitKm2: 25`, `upgradeTo: avanzado` | 2,4 s |
| CP-05 | Mendoza: «fuera de Chile continental»; la API: 422 `fuera_de_chile` (12,45 km² fuera) | 1,9 s |
| CP-15 | Pichiquillaipe 60 km², Terreno: «Consultar por 40 créditos», completada, «Se cobraron 40 créditos.» | 9,2 s |
| CP-09 | Santiago 3,4 km², imágenes con 3 años antes: Antes 15-10-2023, Después 14-10-2026, dos mapas, una leyenda NDVI −1…1 | 11,7 s |
| CP-13 | A abre la consulta de B: «Consulta no encontrada»; `GET /api/consultas/{id}` con el token de A: 404 | 1,6 s |
| CP-16 | Tope 200 y 300 asignados en Organización: bolsa 1.100 → 800, persona 300 con «0 de 200»; Informe de 160; luego imágenes de 60: «Supera el tope mensual… te quedan 40 créditos» y Consultar deshabilitado. En la base: movimientos −300 (bolsa) y +300 (persona), consumo −160, `creditos_mes` 160 | 7,1 s |

Sin errores de página. Con esto la matriz queda completa salvo CP-08 (7.1) y CP-12 (7.2, pospuesta).

## Paso 7.5: integración continua y cobertura (02-11-2026) ✅

- **GitHub Actions** (`.github/workflows/`), un flujo por parte y solo cuando cambian sus archivos (el repositorio es
  privado: 2.000 minutos gratis al mes; los cambios de `contexto/` no gastan), con cancelación de corridas viejas y
  ejecución manual:
  - `base.yml`: migraciones y 117 pruebas en PGlite (instala la raíz y `web/` sin scripts: reutiliza la cotización y
    la validación de área de `web/src`, que importan Turf).
  - `api.yml`: 80 pruebas con `uv run --frozen` y `--cov-fail-under=70`.
  - `procesamiento.yml`: 104 pruebas sin red con `--cov-fail-under=70` (las 22 «red» se corren a mano).
  - `web.yml`: lint, 148 unitarias, build y 93 de Playwright con los datos de ejemplo (Chromium propio en CI); si falla,
    sube el reporte de Playwright.
- **Cobertura del backend** (pytest-cov 7.0.0 como dependencia de desarrollo): API **87 %**, procesamiento **87 %**
  (sin las pruebas con red; lo menos cubierto: los clientes de Supabase y STAC y la lectura de datos reales, que se
  verifican en el sitio).
- La API pasó a `uv` con `uv.lock`, como procesamiento; Vercel la publicó igual (comprobado: `/api/health` con la base «ok»).
- **Primera corrida (954388a):** los cuatro flujos en verde (confirmado por el autor).

## Paso 7.4: monitoreo (02-11-2026) ✅

- **Externo:** UptimeRobot, cuenta del autor, página de estado pública https://stats.uptimerobot.com/WXwNhVFoFJ con la
  portada, `/api/health` (la API y su base: 503 si la base no contesta) y `/worker/health`, cada 5 minutos, aviso a su
  correo. Es la medida de K2 (disponibilidad).
- **Propio** (migración 32, `20261102003100_vigilante.sql`): `pg_cron` `geoclick-vigilante` cada 5 min →
  `privado.vigilar()`, que (1) lee en `net._http_response` las respuestas de la ronda anterior (sin respuesta a los 2
  minutos cuenta como falla), (2) con **dos fallas seguidas** de la misma revisión abre una incidencia **P1** de origen
  «monitoreo» que dice qué falló y su último resultado, (3) con la cuota estimada de Open-Meteo del día sobre el **80 %**
  de 10.000 llamadas (K8, contada como en Estadísticas) abre una **P2**, y (4) pide `/api/health` y `/worker/health` con
  pg_net (5 s: pg_net espera su lote entero, paso 5.6), junto a la URL del worker en Vault. Una sola incidencia abierta
  por causa; la de cuota, una al día. Registro en `privado.vigilancia` (7 días; fuera del alcance de la API).
- **Pruebas:** 6 de base nuevas (117): las URLs y el horario; un sitio sano y una falla sola no abren nada; dos fallas
  seguidas abren una P1 que no se repite; sin respuesta a los 2 minutos es falla; la cuota sobre el 80 % abre una P2 al día;
  solo el sistema lo ejecuta. El stub de pg_net suma `http_get` y `_http_response`.
- **En el sitio:** la primera ronda real (01:20) se leyó en la siguiente con HTTP 200 en ambas. Caída simulada (dos
  revisiones fallidas del worker marcadas «caída simulada»): una falla con una revisión real exitosa entre medio no abrió
  nada (correcto); dos seguidas abrieron la P1, que soporte vio en Incidencias como «Alerta del monitoreo», «P1 · Servicio
  caído», a 1440, 768 y 390 sin desbordes. Luego se borraron la incidencia, las revisiones simuladas y la cuenta admin de
  prueba.

## Paso 7.3: seguridad (02-11-2026) ✅

Sin Docker (OWASP ZAP queda opcional): auditoría de permisos, ataque con tokens reales, búsqueda de secretos, asesor
de Supabase y cabeceras HTTP. **Sin hallazgos altos.**

**1. Permisos en la base (lectura del catálogo de Postgres).** RLS activo en las 17 tablas. Supabase da a `anon` y
`authenticated` permisos de tabla amplios por defecto: lo que protege es RLS. Escrituras: catálogo (`producto`,
`paquete`, `servicio`, `servicio_tarea`, `tarea`, `tipo_usuario`, `parametro_precio`, `proveedor`) solo con
`privado.es_admin()`; `perfil`: cada persona, su fila y solo la columna `nombre`; `incidencia`: crear las propias de
origen «usuario» (columnas `perfil_id, origen, descripcion, consulta_id`) y gestionar solo el admin. Funciones: las del
worker (`tokens_sas`, `tomar_tareas`, `completar_tarea`, `registrar_proveedor`, `configurar_worker`, `guardar_reporte`,
`reservar_consulta`, `liquidar_consulta`, caché de clima, vencimientos) no las ejecuta `anon` ni `authenticated`; las
públicas son cálculos (`cotizar`, `anios_periodo`, `rut_valido`, `rut_disponible`); todas fijan `search_path`.

**2. Ataque con tokens reales** (`ataque.py` en la carpeta temporal; cuentas `geoclick.prueba.ataque*` borradas al
final): **116 pruebas, todas con el resultado esperado.**

| Grupo | Qué se intentó | Resultado |
|---|---|---|
| Lectura (35) | A lee las 17 tablas y ve solo lo suyo y el catálogo, nunca datos de B; sin sesión, solo el catálogo; GraphQL sin sesión, 0 consultas | Sin fugas |
| Escalada (16) | A cambia su `rol`, `saldo_creditos`, `tipo_usuario_id`, `estado`, `organizacion_id`, `tope_mensual`; el nombre de B; inserta movimientos, órdenes, consultas, resultados, reportes, organizaciones; marca pagada su orden; borra movimientos o la consulta de B | 403 (42501) o 0 filas; solo su `nombre` cambia (control) |
| Catálogo (8) | Sin rol admin, cambios sin efecto (el mismo valor) en 6 tablas del catálogo, crear un proveedor, cambiar el estado de un proveedor | 0 filas o 403 |
| Incidencias (6) | Crear de origen «monitoreo», a nombre de B, sobre la consulta de B, con estado y respuesta; resolver o priorizar la propia | 403 o 0 filas; crear la propia sí (control) |
| Funciones (26) | Confirmar la orden pendiente de B (su saldo no cambia); asignar créditos, fijar tope, gestionar incidencias, tipo «admin», cerrar ajena; las 10 del worker con y sin sesión | Rechazo con mensaje, o 401/403 |
| Archivos (8) | Listar el bucket, bajar o firmar un resultado de B, URL pública, subir un archivo | Lista vacía y 400 (bucket privado) |
| API y worker (15) | API sin sesión, token inventado con rol `service_role`, reporte ajeno; los 5 endpoints del worker sin secreto y con uno inventado | 401 / 404 |
| Alta (1) | Crear la cuenta con `rol: admin` y saldo en los metadatos | Queda `usuario`, 0 créditos, pendiente de pago |

**3. Secretos.** Repositorio y todo su historial: ningún `.env` real versionado (solo `*.env.example`); las apariciones de
`sb_secret_`, `WORKER_SECRET=` y `SUPABASE_SECRET_KEY=` son documentación o valores falsos de prueba (`sb_secret_x`,
`s3cret`, `del_primero`). JavaScript publicado (21 archivos, 1,3 MB): sin clave secreta, `service_role` ni secreto del
worker; solo la clave publicable (pública por diseño) y la URL del proyecto; sin mapas de fuentes publicados.

**4. Asesor de Supabase:** un aviso, ya conocido: protección contra contraseñas filtradas (HaveIBeenPwned) desactivada;
en Supabase es del plan Pro. Mitigación vigente: 8 caracteres mínimo y verificación del correo.

**5. Cabeceras HTTP** (`vercel.json`, para sitio, API y worker): `Content-Security-Policy` (scripts solo propios;
imágenes propias, `data:`, `blob:`, Esri y Supabase; conexiones a Supabase por HTTPS y WSS; `frame-ancestors 'none'`,
`object-src 'none'`, `base-uri` y `form-action` propios; estilos en línea permitidos porque React y Leaflet los usan),
`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
`Permissions-Policy` (cámara, micrófono, pago y USB apagados; ubicación solo propia, para «Mi ubicación") y
`Cross-Origin-Opener-Policy: same-origin`; HSTS ya venía de Vercel. La CSP se publicó primero en modo informe y se recorrió
el sitio (`shots/csp.cjs`: páginas públicas, ingreso, mapa y ubicación, consulta con imágenes y comparación, capas, CSV,
PDF, comparar, historial, créditos y compra simulada, soporte): 0 avisos (se comprobó que el detector sí los capta);
luego obligatoria, el mismo recorrido: 0 bloqueos y 0 errores; el sitio ya no se deja incrustar en otra página.

**Hallazgos que quedan, con su decisión:**
- *Medio, aceptado por diseño del prototipo:* una persona confirma sus propias órdenes simuladas (`confirmar_pago`); con
  Flow o Khipu la confirmación la hace solo la API tras verificar la firma (decisión del 31-10-2026).
- *Bajo:* `rut_disponible` dice sin sesión si un RUT ya tiene organización (lo necesita el formulario de alta).
- *Bajo:* protección de contraseñas filtradas desactivada (plan gratuito de Supabase).

## Paso 7.1: CP-08, Open-Meteo caído (01-11-2026) ✅

- **Circuito de la Tabla 33 también para el clima.** Antes, el respaldo a NASA POWER ocurría dentro de cada consulta
  (tras esperar a que Open-Meteo fallara), y el estado de Open-Meteo en `proveedor` no se movía. Ahora el worker, en las
  tareas de clima, lee qué circuitos están abiertos (Open-Meteo y NASA POWER) y se los pasa al cálculo en
  `clima.CIRCUITO` (un `ContextVar`, como `ALMACEN`): un proveedor con el circuito abierto no se consulta. Lo que respondió
  cada uno queda en `Circuito.respuestas` y el worker lo registra con `registrar_proveedor`: 3 fallas seguidas abren el
  circuito 5 minutos; una respuesta lo cierra. Una respuesta sin valores no cuenta como caída. Vale para la serie del
  período (`daily_series`) y para el clima histórico (`history_series`, que con Open-Meteo abierto va directo a NASA POWER).
- **Pruebas:** 4 nuevas (104 locales): con el circuito abierto no se pregunta a Open-Meteo y responde NASA POWER; una
  caída de Open-Meteo (503) queda anotada; el histórico también lo salta; el worker pasa el circuito y registra las
  respuestas.
- **En el sitio:** con Open-Meteo como lo dejaría el circuito (`no_disponible`, 3 fallos, bloqueado 10 min), una cuenta de
  prueba pidió Clima en Rancagua (3,3 km²): completada en 13,2 s; Temperatura, Precipitación y Clima histórico dicen
  «NASA POWER (MERRA-2) · 27-10-2026» en la pantalla y sus resultados quedaron con el proveedor NASA POWER. Luego se
  restauró Open-Meteo (`operativo`) y se borró la cuenta, su consulta, 3 resultados y 8 archivos.

## Recuperar la contraseña (pedido del autor, 01-11-2026)

- **Correo por Gmail (SMTP)**, decisión del autor: cuenta `geoclickoficial@gmail.com`, con su contraseña de aplicación
  pegada por el autor en Supabase (puerto 465), la URL de vuelta `/restablecer-clave` y la plantilla «Reset Password»
  en español (`correos.md`).
- **Programado y probado con datos de ejemplo:** «¿Olvidaste tu contraseña?» en Ingresar → `/recuperar-clave` (pide el
  correo; la misma respuesta exista o no la cuenta) → el enlace del correo abre `/restablecer-clave` (contraseña nueva y
  repetida, 8 caracteres como mínimo; si el enlace venció o ya se usó, lo dice y ofrece otro) → Ingresar con «Guardamos tu
  contraseña nueva». En el backend real: `resetPasswordForEmail` con vuelta a `/restablecer-clave`, `getSession` (supabase-js
  lee el enlace al arrancar) y `updateUser`, y luego se cierra la sesión. En el mock, la página muestra el enlace del correo.
- **En el sitio:** con una cuenta de prueba en Mailinator, el correo llegó en 6–7 s, desde `geoclickoficial@gmail.com`
  (servidores de Google), en español, con el enlace de vuelta a `/restablecer-clave`; se eligió la contraseña nueva, se
  ingresó con ella y el mismo enlace, usado otra vez, dijo que venció. La primera vez la página falló: el salto a una
  sección (`ScrollToHash`) usaba el token del enlace (`#access_token=…`) como selector; ahora solo acepta ids de sección,
  con su prueba. En la bandeja el remitente aparece como «Geo click» (el nombre de la cuenta de Google).
- **Verificar el correo al crear la cuenta (CP-01), activado y probado en el sitio:** crear la cuenta muestra «Revisa tu
  correo» (con reenvío); el enlace abre `/confirmar-cuenta` («Correo confirmado», **Ir al pago**: la orden se crea al
  pulsar); Ingresar sin confirmar dice «Confirma tu correo…» con **Reenviar el enlace**; con el correo confirmado y sin
  pagar ofrece **Pagar el paquete x** (antes había que crear la cuenta de nuevo; también sirve tras un pago rechazado);
  un correo ya registrado, que Supabase oculta con la confirmación activa (sin identidades), se detecta y se retoma.
  Contrato: `signUp` devuelve la orden o `{ checkEmail: true }`; `continueSignUp`, `resendConfirmation`,
  `hasLinkSession` (antes `hasRecoverySession`); `AuthFailure` suma `correo_sin_confirmar`. En el sitio, con Mailinator:
  «Revisa tu correo»; ingresar sin confirmar lo pidió (el reenvío inmediato respondió «Espera un minuto», el límite de
  Supabase); el correo llegó en español desde `geoclickoficial@gmail.com` con vuelta a `/confirmar-cuenta`; «Correo
  confirmado» → Ir al pago → aprobado → «Cargamos 100 créditos»; luego ingresó. Pruebas: web 146 unitarias y 92 de
  interfaz (el pago retomado tras un rechazo, el enlace vencido, la página nueva en accesibilidad).
- Pruebas: web 145 unitarias (1 nueva) e interfaz (el recorrido completo, el enlace vencido y las dos páginas en la
  revisión de accesibilidad).

## Preguntas para el autor

1. **CP-12:** ¿la prueba literal (20 consultas a la vez, en 3 tandas) o la del informe con k6 (20 usuarios virtuales
   durante 10 minutos)? La segunda crea cientos de consultas: gasta cuota de Planetary Computer y de Vercel Hobby y deja
   muchos datos que limpiar.
2. **Monitoreo:** UptimeRobot necesita una cuenta gratuita a tu nombre (no hay que compartir claves conmigo: te guío para
   crear el monitor). ¿UptimeRobot más el vigilante propio, o solo el vigilante propio?
3. **CP-01 (correo):** ¿compramos un dominio para Resend (y se reactiva «Confirm email»), o CP-01 queda parcial con la
   cuenta creada y el correo pendiente?
4. **Herramientas:** para OWASP ZAP hace falta Docker o Java, y para k6 su instalador. ¿Instalo k6 y ZAP en este equipo,
   o hago la carga con un script de Python y el escaneo de seguridad con revisiones propias (cabeceras, secretos, RLS)?
