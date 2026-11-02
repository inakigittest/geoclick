# Informe de pruebas del prototipo GeoClick!

02-11-2026 · Iñaki Azúa Contreras

Versión editable y comentable: https://claude.ai/artifact/XeNtWXBxXTNswsEts6Ecgo (la copia para entregar es el Word).

## Resumen y alcance

El prototipo cumple 15 de los 16 casos de prueba de la Tabla 53, comprobados en el sitio publicado, y los 5 indicadores
que mide la propia plataforma (K1, K3, K4, K8 y K9). Queda pendiente CP-12, la prueba de carga con 20 consultas
simultáneas, que el autor decidió posponer.

El informe cubre las tareas T14 (pruebas unitarias y de integración, continuas) y T15 (QA: sistema, carga y seguridad)
del cronograma. Las pruebas se hicieron entre el 31-10-2026 y el 02-11-2026 sobre el sitio publicado
https://geoclick-three.vercel.app (Vercel, región gru1, plan Hobby) y el proyecto de Supabase del prototipo (Postgres
17.6 con PostGIS, pgmq, pg_cron y pg_net).

Además de los casos de prueba, se revisó la seguridad (116 pruebas de ataque, sin hallazgos altos), se puso en marcha
el monitoreo (UptimeRobot y un vigilante propio) y se automatizó la regresión con GitHub Actions. La cobertura del
backend es de 87 %, sobre la meta de 70 %.

## Herramientas y entorno de prueba

Las pruebas automatizadas suman 564 casos en cuatro partes (542 sin las 22 que leen datos reales de Planetary
Computer), y las pruebas en el sitio usan scripts propios con cuentas desechables.

| Parte | Herramienta | Pruebas | Qué cubren |
| --- | --- | --- | --- |
| Base de datos | Vitest + PGlite (Postgres en memoria con PostGIS) | 117 | Migraciones, saldos y movimientos, RLS, colas, worker, vencimientos, vigilante |
| API | pytest | 80 | Sesión, consultas, disponibilidad en STAC, resultados, reporte |
| Procesamiento | pytest | 104 sin red y 22 con red | Terreno, óptico, clima, hidrología, inundaciones, temporadas, reporte PDF, worker |
| Interfaz | Vitest y Playwright (con axe para WCAG 2.2 AA) | 148 unitarias y 93 de interfaz | Dominio, recorridos completos con datos de ejemplo, accesibilidad |

Las pruebas en el sitio publicado se hicieron con Playwright (Chrome) y scripts de Python contra la API y Supabase.
Cada prueba usó cuentas `geoclick.prueba.*@mailinator.com` creadas para la ocasión. Al terminar se borraron las
cuentas, sus consultas, resultados, archivos y mensajes de cola, tras comprobar que ningún resultado lo compartía una
cuenta real.

No se usó Docker: el equipo del autor no lo admite. En su lugar, la seguridad se revisó con pruebas propias y la carga
queda para un script de Python asíncrono.

## Casos de prueba (Tabla 53)

Quince casos cumplen en el sitio publicado; CP-12 queda pendiente. Cada caso tiene además su prueba automatizada donde
aplica.

| ID | Caso | Resultado esperado | Evidencia en el sitio | Estado |
| --- | --- | --- | --- | --- |
| CP-01 | Registro válido | Cuenta creada y correo enviado | Correo de confirmación por Gmail SMTP en español; el enlace confirma, se paga el paquete x y la cuenta queda activa (01-11-2026) | Cumple |
| CP-02 | Contraseña incorrecta | Error y sin token | «Correo o contraseña incorrectos.» y ninguna sesión guardada en el navegador | Cumple |
| CP-03 | Polígono de 3 km² en Chile | Consulta pendiente | La API crea la consulta en estado pendiente y la encola | Cumple |
| CP-04 | Usuario normal con 30 km² | Rechazo y oferta de avanzado | «Pasa a usuario avanzado»; la API responde 422 `area_excede_tipo` con `upgradeTo: avanzado` | Cumple |
| CP-05 | Polígono fuera de Chile | Rechazo | Área en Mendoza: «fuera de Chile continental»; la API responde 422 `fuera_de_chile` | Cumple |
| CP-06 | Imagen de un área válida | Capa con fecha de captura y fuente | Leyenda «Sentinel-2 L2A · captura del … · 10 m» | Cumple |
| CP-07 | NDVI | Leyenda de −1 a 1 y fecha | Leyenda de −1 a 1 con la fecha de captura | Cumple |
| CP-08 | Open-Meteo caído (simulado) | NASA POWER, con la fuente | Con el circuito de Open-Meteo abierto, Clima termina en 13,2 s y dice «NASA POWER (MERRA-2)» | Cumple |
| CP-09 | Comparar dos períodos | Misma escala y leyenda | Escenas del 15-10-2023 y 14-10-2026, dos mapas y una sola leyenda de NDVI | Cumple |
| CP-10 | Descargar el PDF | Área, productos, fuentes y fecha | El reporte trae área, productos con fuente y fecha del dato, y fecha de generación | Cumple |
| CP-11 | Sin rol admin modifica el catálogo | Rechazo | La RLS deja 0 filas cambiadas; la pantalla de catálogo no se ofrece | Cumple |
| CP-12 | 20 consultas rápidas simultáneas | P95 ≤ 15 s | No ejecutada | Pendiente |
| CP-13 | A pide la consulta de B | Rechazo por RLS | «Consulta no encontrada» y la API responde 404, igual que una consulta inexistente | Cumple |
| CP-14 | Histórico de 81 km², 2019–2026 | ≤ 10 min y ninguna función sobre 800 s | Informe completo en 31–112 s; la invocación más larga duró 111 s (límite del plan: 300 s) | Cumple |
| CP-15 | Avanzado, Terreno en 60 km² | Cobra 40 créditos | «Consultar por 40 créditos» y «Se cobraron 40 créditos.» | Cumple |
| CP-16 | `admin_org` asigna 300 con tope de 200 | Bolsa −300, persona +300 y bloqueo al tope | Bolsa de 1.100 a 800 y persona +300; tras gastar 160, la consulta de 60 se bloquea («te quedan 40 créditos») | Cumple |

En CP-16 la persona que recibe los créditos es la misma administradora de la organización, porque el prototipo aún no
permite sumar integrantes en la base real.

## Indicadores de aceptación (K1 a K9)

Los cinco indicadores que mide la plataforma cumplen su meta; K2 empezó a medirse el 02-11-2026 y K5, K6 y K7 dependen
de la beta con usuarios (T16).

| KPI | Meta | Medido | Fuente | Estado |
| --- | --- | --- | --- | --- |
| K1 Consulta rápida | P95 ≤ 15 s (25 km²) y ≤ 30 s (81 km²) | 12 consultas de 25 km² entre 6,0 y 11,5 s; 81 km² en 8,1 s | `consulta.tiempo_resp_ms` en el sitio | Cumple |
| K2 Disponibilidad | ≥ 99 % mensual | 100 % desde el 02-11-2026 en los 3 monitores | UptimeRobot, cada 5 min | En medición |
| K3 Consultas completas | ≥ 95 % | 100 % | `consulta.estado` (panel de estadísticas) | Cumple |
| K4 Aciertos de caché | ≥ 20 % | 27 % (4 de 15 productos; la repetida respondió en 0,5 s) | `consulta_producto` con estado `desde_cache` | Cumple |
| K5 Primera consulta de un usuario nuevo | ≤ 2 min y ≤ 4 pasos | Con teclado, 4 pasos en la prueba de interfaz | Prueba beta | Falta la beta |
| K6 Usabilidad | SUS ≥ 68 | — | Cuestionario SUS en la beta | Falta la beta |
| K7 Primera respuesta a incidencias | ≥ 90 % en ≤ 24 h | Sin incidencias reales aún; el flujo de soporte y su medición están probados | Tabla `incidencia` | Sin datos |
| K8 Cuotas externas | Open-Meteo ≤ 80 % de 10.000 al día; Nominatim ≤ 1 por segundo | Open-Meteo: 10 llamadas estimadas el 02-11-2026 (0,1 %); Nominatim: 0, el buscador usa una lista local | Vigilante propio | Cumple |
| K9 Análisis histórico | P95 ≤ 10 min | Informe completo de 81 km² en 31–58 s de a una y 57–112 s con tres a la vez | `consulta.tiempo_resp_ms` en el sitio | Cumple |

Las mediciones de K1 y K9 se hicieron con pocas consultas a la vez. Su comportamiento con 20 consultas simultáneas es
justamente lo que mide CP-12.

## Seguridad

La revisión no encontró hallazgos altos: las 116 pruebas de ataque con tokens reales dieron el resultado esperado.

**Permisos en la base.** RLS está activo en las 17 tablas. Una persona solo cambia la columna `nombre` de su perfil y
crea incidencias propias de origen «usuario»; el catálogo lo modifica solo el admin. Las 16 funciones del worker y del
sistema, como la que entrega las credenciales de Planetary Computer, no las ejecuta ni un visitante ni una persona con
sesión.

**Ataque con tokens reales.** Dos cuentas de prueba (A y B) y un visitante sin sesión intentaron:

| Grupo | Pruebas | Qué se intentó | Resultado |
| --- | --- | --- | --- |
| Lectura | 35 | Leer las 17 tablas como A y sin sesión; leer consultas por GraphQL | A ve solo lo suyo y el catálogo; sin sesión, solo el catálogo |
| Escalada | 16 | Cambiarse el rol, el saldo, el tipo o el tope; crear movimientos, órdenes o consultas; marcar pagada una orden | Rechazo 403 o 0 filas |
| Catálogo | 8 | Cambiar productos, paquetes, servicios, parámetros y proveedores sin ser admin | 0 filas o rechazo |
| Incidencias | 6 | Crearlas a nombre de otro o como «monitoreo»; resolver o priorizar la propia | Rechazo o 0 filas |
| Funciones | 26 | Confirmar la orden de otra persona, asignar créditos, gestionar incidencias, llamar funciones del worker | Rechazo; el saldo ajeno no cambia |
| Archivos | 8 | Listar el bucket, bajar o firmar resultados ajenos, subir archivos | Lista vacía y rechazo (bucket privado) |
| API y worker | 15 | Llamar sin sesión, con un token inventado o sin el secreto del worker | 401 o 404 |
| Alta | 1 | Crear una cuenta con rol admin y saldo en los datos de registro | Queda usuario, sin créditos y pendiente de pago |

**Claves.** Ni el repositorio, con todo su historial, ni el JavaScript publicado (21 archivos, 1,3 MB) contienen la
clave secreta de Supabase ni el secreto del worker. Solo aparece la clave publicable, que es pública por diseño.

**Asesor de Supabase.** Un único aviso: la protección contra contraseñas filtradas está desactivada, porque es una
función del plan Pro.

**Cabeceras HTTP.** Se agregó una política de contenido (CSP) que solo permite scripts propios, junto con
`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` y `Cross-Origin-Opener-Policy`;
HSTS ya venía de Vercel. La CSP se publicó primero en modo informe y se recorrió el sitio completo sin avisos; ya
activa, el mismo recorrido dio 0 bloqueos y el sitio no se deja incrustar en otra página.

## Monitoreo y disponibilidad

El sitio queda vigilado por dos vías independientes, y una caída simulada abrió su incidencia P1 como define OLA-01.

**UptimeRobot** (cuenta del autor) revisa cada 5 minutos la portada, `/api/health` (la API y su base de datos, que
responde 503 si la base no contesta) y `/worker/health` (el procesamiento), y avisa por correo. Su página de estado
pública, https://stats.uptimerobot.com/WXwNhVFoFJ, es la medida de K2.

**El vigilante propio** corre dentro de la base con pg_cron cada 5 minutos:

1. Lee las respuestas de la ronda anterior; una revisión sin respuesta a los 2 minutos cuenta como falla.
2. Si `/api/health` o `/worker/health` falla dos veces seguidas, abre una incidencia P1 de origen «monitoreo» que dice
   qué falló y su último resultado.
3. Si las llamadas estimadas a Open-Meteo del día pasan el 80 % del límite (K8), abre una incidencia P2.
4. Pide de nuevo ambas revisiones con pg_net.

Abre una sola incidencia por causa, para no repetirla mientras se atiende. Tiene 6 pruebas automatizadas.

**Caída simulada en el sitio (02-11-2026).** La primera ronda real leyó HTTP 200 en la API y el worker. Luego se
registraron revisiones fallidas del worker marcadas como simuladas: una falla con una revisión real exitosa entre medio
no abrió nada, que es lo correcto, y dos fallas seguidas abrieron la P1. Soporte la vio en Incidencias como «Alerta del
monitoreo», prioridad «P1 · Servicio caído». Después se borraron la incidencia y las revisiones simuladas.

## Regresión y cobertura

GitHub Actions corre las pruebas en cada cambio y la primera corrida dejó los cuatro flujos en verde; la cobertura del
backend es de 87 %, sobre la meta de 70 %.

| Flujo | Qué corre | Cuándo | Cobertura |
| --- | --- | --- | --- |
| Base de datos | Migraciones y 117 pruebas en PGlite | Cambios en `supabase/` o en el dominio de `web/src` que reutiliza | — |
| API | 80 pruebas | Cambios en `api/` | 87 % (exige ≥ 70 %) |
| Procesamiento | 104 pruebas sin red | Cambios en `procesamiento/` | 87 % (exige ≥ 70 %) |
| Web | Lint, 148 unitarias, build y 93 pruebas de Playwright | Cambios en `web/` | — |

Cada flujo corre solo cuando cambian sus archivos y cancela las corridas viejas, porque el repositorio es privado y el
plan gratuito de GitHub da 2.000 minutos al mes. También se puede correr a mano. Las 22 pruebas que leen datos reales
de Planetary Computer quedan fuera de la CI y se corren a mano.

Lo menos cubierto del backend son los clientes que hablan con Supabase y con el catálogo STAC, que se verifican en el
sitio publicado y no en pruebas unitarias.

## Defectos encontrados y corregidos

Las pruebas encontraron 10 defectos, todos corregidos; los de comportamiento quedaron con una prueba automatizada que
evita que vuelvan, y los de tiempo se midieron de nuevo en el sitio.

| Fecha | Defecto | Corrección |
| --- | --- | --- |
| 02-11-2026 | La página quedaba en blanco si el sitio se actualizaba con ella abierta y llegaba una capa que esa versión no conocía | La leyenda acepta capas desconocidas y un aviso con «Recargar la página» reemplaza cualquier pantalla que falle |
| 01-11-2026 | Imagen satelital negra: una escena Sentinel-2 dañada en el proveedor pasaba el filtro de nubes | Se exige reflectancia real donde la escena dice estar despejada; si no, se usa la fecha siguiente |
| 01-11-2026 | El enlace de recuperar contraseña rompía la página, que trataba el token del enlace como una sección | El salto a secciones solo acepta identificadores de sección |
| 01-11-2026 | Reporte PDF: mapas sin coordenadas, norte y escala difíciles de leer, leyenda fuera de la página y etiquetas encimadas | Mapas a todo el ancho con coordenadas, norte y escala sobre fondo blanco, leyendas en varias líneas y ejes sin etiquetas encimadas |
| 01-11-2026 | K7 marcaba «No cumple» con una incidencia recién creada | Una incidencia dentro de sus 24 horas ya no cuenta como atrasada |
| 01-11-2026 | El bucket de resultados rechazaba los PDF (error 415) | El bucket admite PDF |
| 01-11-2026 | Con tres informes a la vez, algunas tareas partían 53 s tarde: pg_net espera su lote entero de llamadas | Toda llamada al worker se corta a los 3 s y el worker sigue trabajando en Vercel |
| 01-11-2026 | Una prueba de interfaz dependía de la fecha del día | La prueba fija su reloj |
| 31-10-2026 | El catálogo STAC cortaba la conexión en algunas búsquedas | Búsquedas con reintento |
| 31-10-2026 | K1 no cumplía: P95 de 16,2 s en consultas de 25 km² | Credenciales de Planetary Computer compartidas y lecturas en paralelo: máximo 11,5 s |

## Pendientes y riesgos aceptados

Quedan pendientes la prueba de carga y las mediciones que dependen de usuarios reales.

| Tema | Situación | Decisión |
| --- | --- | --- |
| CP-12, carga con 20 consultas simultáneas | No ejecutada; el plan Hobby reparte una instancia de 1 vCPU entre invocaciones, y con tres informes a la vez la más lenta subió de 58 a 112 s | Pospuesta por el autor; se hará con un script de Python asíncrono contra el sitio |
| K2, disponibilidad mensual | Medición iniciada el 02-11-2026 | Se informa con un mes de datos de UptimeRobot |
| K5, K6 y K7 | Necesitan usuarios reales | Se miden en la beta con 5 a 8 usuarios (T16) |
| Confirmar las propias órdenes de pago simuladas | Riesgo medio: una persona puede aprobar su orden simulada | Aceptado en el prototipo; con Flow o Khipu la confirmación la hará solo la API tras verificar la firma |
| Consulta pública de RUT | Riesgo bajo: sin sesión se sabe si un RUT ya tiene organización | Aceptado: lo necesita el formulario de alta |
| Contraseñas filtradas | Riesgo bajo: sin comparación con HaveIBeenPwned | Aceptado por el plan gratuito de Supabase; se exige un mínimo de 8 caracteres y la verificación del correo |
| OWASP ZAP | No se ejecutó (requería Docker) | Reemplazado por las 116 pruebas de ataque, la revisión de claves y la CSP; ZAP queda opcional con su instalador para Windows |
