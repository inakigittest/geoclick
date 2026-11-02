# Estado y decisiones

Actualizado: 31-10-2026 (semana 11 del cronograma).

## Qué existe

- Informe ES2 entregado, notebook probado y dos reportes PDF de Pichiquillaipe (25 y 81 km²).
- **Repositorio** en GitHub: `inakigittest/geoclick`, rama `main`.
- **Boceto del frontend** (`primera iteración/`, copiado sin cambios a `web/` en el primer commit).
  Ver la evaluación en `01-frontend/objetivo.md`.
- **Supabase:** proyecto `rnaoiwxdrccsqdhhplqb` con las migraciones del objetivo 2; la base real parte vacía.
- **Vercel:** https://geoclick-three.vercel.app, publica cada push a `main`, conectado a Supabase. Con
  Vercel Services: la app y la API FastAPI (`/api/*`) en el mismo proyecto. Las consultas se crean de verdad
  y quedan en cola (objetivo 3); falta procesarlas (objetivos 4 y 5).
- **Cuenta de administrador del autor** creada en la base real (rol `admin`).

## Estructura del repositorio

```
web/                   frontend (React + Vite), objetivo 1
supabase/migrations/   SQL, objetivo 2
api/                   FastAPI para Vercel, objetivo 3
procesamiento/         paquete Python del notebook, objetivo 4 (notebooks/ ya versionados)
docs/                  manual de operación
contexto/              este contexto de trabajo
.claude/skills/        habilidades para Claude Code
```

El informe (`.docx`), los PDF y la carpeta `primera iteración/` quedan fuera de git (`.gitignore`).

## Decisiones tomadas

| Fecha | Decisión | Origen |
|---|---|---|
| 30-10-2026 | Un objetivo a la vez; el primero es el frontend | Autor |
| 30-10-2026 | Repositorio `geoclick` en la cuenta de GitHub del autor | Autor |
| 30-10-2026 | Se parte del boceto: se conservan Vite 8, React 19, react-leaflet 5, Tailwind v4, react-router-dom 7, iconoir y la paleta turquesa | Autor (boceto) |
| 30-10-2026 | El frontend usa datos de ejemplo detrás de interfaces (`web/src/services/contracts.ts`) para conectarse después sin rehacer pantallas | Propuesta |
| 30-10-2026 | **Créditos según el esfuerzo de la petición:** por tarea de procesamiento, con factor de área (informe) y factor de período para tareas históricas, calibrado a la Tabla 10. Ver `01-frontend/creditos-y-pagos.md` | Autor (pedido) + propuesta del modelo |
| 30-10-2026 | **Pago simulado** con el mismo recorrido que Flow/Khipu (orden → página de pago → confirmación → retorno), para cambiar a pasarela real sin tocar el front | Autor |
| 30-10-2026 | Dibujo del área con Geoman, polígono y rectángulo | Propuesta |
| 30-10-2026 | Dirección visual: modo app screens de taste-skill, estilo `framed-sheet` con la paleta turquesa del boceto | Propuesta |
| 30-10-2026 | Tres cuentas de ejemplo (usuario, admin de organización, admin) con un selector "ver como", visible solo con datos de ejemplo, para revisar todas las pantallas sin backend | Propuesta |
| 30-10-2026 | Botón principal en tinta oscura (`#264653`); el turquesa queda para los datos | Propuesta (taste-skill) |
| 30-10-2026 | **"Dentro de Chile continental"** = tierra chilena sin Rapa Nui, Salas y Gómez, Juan Fernández ni Desventuradas, más el mar territorial (12 millas), sin Argentina, Bolivia ni Perú; el área debe tocar tierra. Así se aceptan áreas costeras como Pichiquillaipe. Se toleran astillas fuera de hasta 1 % del área por la simplificación del límite | Propuesta |
| 30-10-2026 | Límite de Chile desde **Natural Earth 1:10m (dominio público)**, generado por `procesamiento/limites/chile_continental.py` en `web/src/data/chileContinental.json` (139 KB); el servidor usará el mismo en PostGIS | Propuesta |
| 30-10-2026 | El área del navegador (Turf, esfera) puede diferir ~0,4 % de la de PostGIS (elipsoide); justo en el tope de 25 u 81 km² decide el servidor | Hallazgo |
| 30-10-2026 | **Se acepta el factor de período** en el cobro de las tareas históricas; referencia de 8 años | Autor |
| 30-10-2026 | **El clima histórico (CLIMA_HIST) va en el servicio Clima** | Autor |
| 30-10-2026 | **La portada pública se mantiene y se rehace** según lo que debe tener una landing de GeoClick! (paso 1.9) | Autor |
| 30-10-2026 | Al confirmar, la consulta reserva sus créditos como movimiento `consumo`; las devoluciones de lo no entregado llegan con el paso 1.4 | Propuesta |
| 30-10-2026 | Período por defecto: últimos 8 años (precio de catálogo); atajos de 1 y 3 años y fechas libres desde 2015-07-01 | Propuesta |
| 30-10-2026 | **Entrega parcial: se devuelven los créditos de cada tarea que falla**; bajo el descuento del informe completo, su parte proporcional (`domain/settlement.ts`) | Autor |
| 30-10-2026 | **Se mantiene el mínimo 0,5 del factor de período** | Autor |
| 30-10-2026 | Resultados de ejemplo generados en el navegador a partir de un terreno sintético único por área (elevación → pendiente → NDVI → cobertura → eventos), con el mar tomado del límite de Chile; todo rotulado como ejemplo. La imagen en color real de ejemplo es Esri World Imagery | Propuesta |
| 30-10-2026 | En el mock, la imagen óptica no está disponible al sur de 46° S (nubosidad de Aysén), para mostrar la entrega parcial | Propuesta |
| 30-10-2026 | Reporte PDF de ejemplo escrito a mano (sin librería) con área, productos, fuentes, fechas, créditos y limitaciones; el real lo genera el worker con ReportLab (objetivo 6) | Propuesta |
| 30-10-2026 | Contratos nuevos: `EventsApi` (IEventos, Realtime) y `StorageApi` (IAlmacén, URL firmadas) | Propuesta |
| 30-10-2026 | Alta de cuenta: se crea **pendiente de pago**; al confirmarse el paquete x se cargan 100 créditos, se activa, se envía la bienvenida y se abre la sesión. Si el pago se rechaza o vence, la cuenta no se activa | Informe (P1), implementado |
| 30-10-2026 | Quien crea una cuenta de organización queda como su `admin_org` | Propuesta |
| 30-10-2026 | Contraseña de al menos 8 caracteres; "correo o contraseña incorrectos" igual para correo desconocido y clave errada | Propuesta |
| 30-10-2026 | La pasarela simulada se presenta como simulador, sin marca de Flow ni de Khipu | Propuesta |
| 31-10-2026 | **Portada:** dirección *El producto en acción* con fragmentos reales de la app; imágenes del propio reporte de Pichiquillaipe (quedan públicas en el sitio); FAQ y políticas reescritas según el informe | Autor (autorizó la corrida de la skill) |
| 31-10-2026 | Los scripts de design-taste-frontend no corren sin una regla de permiso en la configuración; la autorización en el chat no basta | Hallazgo |
| 31-10-2026 | **Organizaciones:** sus compras (y el paquete x del alta) van a la bolsa común; el administrador asigna desde ahí, también a sí mismo, y fija topes mensuales. Sus integrantes no compran: piden créditos | Propuesta (informe CU-19) |
| 31-10-2026 | **Catálogo:** un servicio se ofrece solo si todos sus productos están activos; Nueva consulta y la API lo respetan | Propuesta |
| 31-10-2026 | **Soporte:** cada persona ve sus incidencias; la prioridad la asigna soporte; la persona confirma el cierre de una resuelta. La gestión de incidencias por soporte queda para el objetivo 6 | Propuesta |
| 31-10-2026 | **Estadísticas:** K1, K3, K4, K7, K8 y K9 se calculan con los registros de la plataforma; K2 (UptimeRobot), K5 y K6 (beta) se muestran como medidos fuera. K7 cuenta 24 h corridas por ahora | Propuesta |
| 31-10-2026 | **Comparar períodos** se pide en Nueva consulta junto a Imágenes (o el informe completo), sin costo extra (Tabla 10); la escena anterior es la despejada más reciente de una ventana de 60 días que termina 1, 3 o 5 años antes, u otra fecha | Autor (recomendación aceptada) |
| 31-10-2026 | La comparación muestra NDVI y color real lado a lado, con mapas sincronizados y una sola leyenda (CP-09); el NDVI medio y la pérdida o ganancia de vegetación se calculan solo en tierra | Propuesta |
| 31-10-2026 | **Cambio de tipo de usuario** (normal ↔ avanzado) inmediato y sin costo, desde Créditos; el aviso de CP-04 enlaza ahí | Propuesta |
| 31-10-2026 | Los planes mensuales se compran un mes a la vez mientras el pago sea simulado; la renovación automática queda para la pasarela real | Propuesta |
| 31-10-2026 | Historial de las cuentas de ejemplo: cada consulta antigua define área, servicios y fecha, y de ahí salen su precio y su movimiento de consumo | Propuesta |
| 31-10-2026 | **Portada con San José de Maipo:** las imágenes y cifras del caso real pasan del reporte de Pichiquillaipe al de San José de Maipo (264 km², presentado como prueba del método más allá del tope de 81 km²). Los ejemplos de la app siguen en Pichiquillaipe | Autor |
| 31-10-2026 | **Logo: propuesta 02 «Clic sobre el terreno»**, con curvas en la tinta de la app, cursor y «Click!» en naranja #D2552E (solo marca), palabra en Sora 700; el nombre conserva el «!» (`01-frontend/logo.md`) | Autor (pidió elegir) |
| 31-10-2026 | La escena satelital del inicio de la portada es fija (sin deriva) | Autor |
| 31-10-2026 | **Paso 1.10:** axe y teclado quedan como pruebas permanentes; los vértices de Geoman salen del tabulador (el teclado edita por coordenadas); la hoja de la app es enfocable; naranja de marca #C04B26; pantallas de la app con carga diferida; imágenes de la portada en WebP (`01-frontend/revision-final.md`) | Propuesta |
| 31-10-2026 | **Objetivo 2:** pasos 2.0 a 2.6 confirmados por el autor (`02-supabase/objetivo.md`) | Autor |
| 31-10-2026 | Migraciones probadas sin Docker en PGlite (Postgres + PostGIS en WebAssembly) con un esquema `auth` imitado; la prueba en el Postgres 17 real es al subirlas al proyecto | Propuesta |
| 31-10-2026 | Esquema: `producto.creditos` se reemplaza por tareas con esfuerzo base y una fila de parámetros de precio; agregados `orden_pago`, `perfil.estado`, `perfil.correo`, `consulta.cotizacion`; `area_km2` generada con PostGIS; RLS activado sin políticas hasta 2.1 | Propuesta (sigue la decisión del 30-10 sobre créditos por esfuerzo) |
| 31-10-2026 | **RLS (paso 2.1):** catálogo público; cada persona lee lo suyo; `admin_org` su equipo y la bolsa; `admin` todo; ninguna escritura de saldo por la API; el integrante de una organización no ve la bolsa ni al resto del equipo; proveedores solo para `admin` (`02-supabase/objetivo.md`) | Propuesta (informe, Anexo A) |
| 31-10-2026 | Las migraciones se suben al proyecto `rnaoiwxdrccsqdhhplqb` con `supabase db push` al cerrar cada paso; el asesor de Supabase debe quedar sin hallazgos | Propuesta |
| 31-10-2026 | **Cuentas de ejemplo con nombre de rol**, sin nombres de personas: Usuario, Admin. de organización, Admin. de GeoClick!, Integrante 1 y 2 (`usuario@example.cl`, `admin.org@…`, `admin@example.cl`, `integrante1@…`, `integrante2@consultoramaullin.example.cl`); la barra lateral no repite el rol cuando es el nombre | Autor |
| 31-10-2026 | **Funciones de saldo (paso 2.2):** RPC transaccionales para alta, órdenes y confirmación de pago, bolsa y topes, tipo de usuario, cierre de incidencias; reserva y liquidación solo por la API (rol de servicio). Los datos de referencia se adelantan del 2.4; el 2.4 queda para las cuentas de ejemplo | Propuesta |
| 31-10-2026 | Mientras no haya pasarela real, toda orden es `simulado` y la persona puede confirmar sus propias órdenes simuladas; con Flow/Khipu, confirma solo la API tras verificar la firma | Propuesta |
| 31-10-2026 | **Chile continental en PostGIS (paso 2.3):** la base usa el mismo límite que el navegador, generado desde `chileContinental.json`; mismos rechazos (`fuera_de_chile` con 1 % de tolerancia, `sin_tierra`), medidos sobre el elipsoide | Propuesta |
| 31-10-2026 | **Sitio publicado (paso 2.6):** Vercel con raíz `web`, variables `VITE_*` no sensibles (son públicas por diseño), Site URL de Supabase apuntando a Vercel | Autor (creó el proyecto) |
| 31-10-2026 | **Frontend contra Supabase (paso 2.5):** `VITE_DATOS=api` en el build publicado y en `npm run dev` local; el build de pruebas sigue con el mock. Crear y procesar consultas queda sin conectar hasta la API (objetivo 3), con un aviso al confirmar | Propuesta |
| 31-10-2026 | «Confirm email» desactivado en Supabase mientras se usa su correo gratuito (pocos envíos por hora); **Resend** como servidor de correo, con dominio verificado, después del 2.6, y entonces se reactiva | Autor |
| 31-10-2026 | Las marcas de tiempo se muestran con la fecha y hora de Chile (`America/Santiago`), no la del navegador ni UTC | Propuesta |
| 31-10-2026 | **Cuentas de ejemplo solo en el modo de datos de ejemplo**; la base real parte vacía y el autor crea su cuenta de administrador (registro normal + `update perfil set rol = 'admin'`) | Autor (opción 1 de 3) |
| 31-10-2026 | **Objetivo 3:** la API va en el mismo proyecto de Vercel con Vercel Services; la clave secreta solo en Vercel (Sensitive) y en `api/.env.local`; las consultas quedan en cola hasta el objetivo 4 (`03-api/objetivo.md`) | Autor |
| 31-10-2026 | Vercel Services: preset **Services** y Root Directory vacío en el panel; los builds de cada servicio van en `vercel.json`, no en el panel | Hallazgo |
| 31-10-2026 | **Sesión en la API (paso 3.1):** el token de Supabase se verifica en la API con la llave pública ES256 del proyecto (JWKS en caché), sin secreto compartido; luego se lee el perfil. Errores con `detail.codigo` estable (`sin_sesion`, `token_invalido`, `sesion_vencida`, `sin_perfil`, `cuenta_suspendida`); una cuenta suspendida no entra y una pendiente de pago sí (`03-api/objetivo.md`) | Propuesta |
| 31-10-2026 | **Colas (paso 3.2):** pgmq 1.5.1 con `consultas_rapidas` y `consultas_historicas`; un mensaje por tarea de la cotización en la cola de su grupo, enviado por un trigger en la misma transacción que la reserva; las roles de la API no tienen acceso al esquema `pgmq` (`03-api/objetivo.md`) | Propuesta |
| 31-10-2026 | **CU-17 (paso 3.3):** antes de cobrar, la API busca en Planetary Computer al menos una escena en el período por tarea satelital (Sentinel-2 L2A con nubes de tesela < 80 % para imagen reciente y aluviones/incendios; Sentinel-1 RTC para inundaciones; Sentinel-2 en la ventana de comparación). Sin escenas: 422 con `sin_imagenes` y no se cobra; catálogo caído tras un reintento: 503 y no se cobra. Elegir la escena despejada sobre el área es del worker | Propuesta |
| 31-10-2026 | **API de consultas (paso 3.3):** `POST /api/consultas` revisa primero en la base (`revisar_consulta`), luego STAC, luego reserva; `GET /api/consultas/{id}` lee con el token de la persona para que decida la RLS (la de otro = 404, igual que inexistente). Respuestas con la forma de `Query` del frontend; saldo y tope = 402, cuenta inactiva = 403, problemas = 422 con `issues` (`03-api/objetivo.md`) | Propuesta |
| 02-11-2026 | **Vigilante propio (7.4):** `pg_cron` cada 5 min revisa `/api/health` y `/worker/health` por pg_net; dos fallas seguidas abren una incidencia P1 de origen «monitoreo» y la cuota de Open-Meteo sobre el 80 % una P2; una abierta por causa. UptimeRobot (cuenta del autor) es la medida de K2 | Propuesta |
| 02-11-2026 | **Seguridad (7.3):** 116 pruebas de ataque con tokens reales sin hallazgos; cabeceras de seguridad con CSP estricta (scripts solo propios, sin incrustar el sitio) publicada primero en modo informe y luego obligatoria; quedan aceptados: confirmar las propias órdenes simuladas (prototipo), `rut_disponible` público y la protección de contraseñas filtradas (plan Pro) | Propuesta |
| 01-11-2026 | **Monitoreo (7.4):** UptimeRobot (cuenta del autor, monitores de `/api/health`, portada y `/worker/health` cada 5 min) más el vigilante propio con `pg_cron` que abre incidencias de origen «monitoreo»; sin Docker en el equipo del autor, carga con Python y seguridad con revisiones propias (ZAP opcional con su instalador de Windows) | Autor |
| 01-11-2026 | **Escenas Sentinel-2 dañadas en la fuente** (consulta adfbf92 del autor): la S2C del 29-10-2026, tesela T19HCA, trae SCL bueno y bandas de 0–255 en vez de miles; pasó el filtro de nubes y el color real salió negro (NDVI 0). Ahora una escena necesita reflectancia donde su SCL dice despejado (`optico.readable`): la imagen reciente pasa a la fecha siguiente y en las temporadas secas cuenta como nublada, para no arrastrar la mediana | Hallazgo |
| 01-11-2026 | **Página en blanco tras una actualización** (adfbf92): la pestaña abierta antes del despliegue no conocía la capa `hidrografia` y la leyenda rompió la app. Ahora una leyenda desconocida se muestra sin colores (`legendFor`) y un `ErrorBoundary` muestra «Algo falló al mostrar esta página» con Recargar e Ir al inicio en vez de dejarla en blanco | Hallazgo |
| 01-11-2026 | **Mapa «Cauces, quebradas y masas de agua»** (el del notebook, celda 11) como capa `hidrografia` de INUND y ALUV, con o sin eventos, en la app y en el reporte; también el mapa de pendiente y la marca de agua con el símbolo del logo en el reporte (`06-reporte-admin/objetivo.md`) | Autor |
| 01-11-2026 | **Reporte PDF, revisión del autor:** mapas a todo el ancho con coordenadas en el marco (WGS 84), norte y escala dentro del mapa sobre blanco, tablas con bordes, leyendas que se reparten en líneas, ejes sin etiquetas encimadas ni repetidas, y secciones que siguen en la misma página si caben (`06-reporte-admin/objetivo.md`) | Autor |
| 01-11-2026 | **Correo real con Gmail SMTP** (`geoclickoficial@gmail.com`, contraseña de aplicación solo en Supabase) en vez de Resend, que exigía comprar un dominio. Con él se activaron recuperar la contraseña (`/recuperar-clave` → `/restablecer-clave`) y **«Confirm email»**: el enlace lleva a `/confirmar-cuenta` y de ahí al pago del paquete x; Ingresar con el correo confirmado y sin pagar ofrece pagarlo. Reemplaza la fila del 31-10 sobre Resend. CP-01 probado en el sitio | Autor |
| 01-11-2026 | **Textos públicos:** la pregunta frecuente «¿Esta versión usa datos reales?» y «Qué es este servicio» (políticas) decían que los resultados eran de ejemplo; ahora el sitio publicado dice que se calculan con datos reales y que solo los pagos son simulados, y la copia con datos de ejemplo lo sigue avisando (`isMockData`) | Autor (pidió corregirlo) |
| 01-11-2026 | **Conservación (paso 6.6):** mapas, archivos y PDF se guardan **24 horas**; las cifras y tablas de cada producto, **para siempre**; una consulta vencida se puede repetir; va en las políticas de uso y en las preguntas frecuentes. La caché dura 24 h (servir desde ella extiende el plazo). Limpieza por el worker cada 15 min (`pg_cron`). Reemplaza los 30 días del informe (§5: `resultado.expira_en`, `reporte.expira_en`) | Autor |
| 01-11-2026 | **Estadísticas (paso 6.5):** K1, K3, K4 y K9 con las consultas reales; K7 no cuenta como atrasada una incidencia aún dentro de sus 24 h; «Sin medir aquí» solo para K2, K5 y K6 (se miden fuera) y «Sin datos aún» para los propios sin datos. CP-11 verificado en el sitio (RLS) | Propuesta |
| 01-11-2026 | **Soporte (paso 6.4):** el admin atiende las incidencias en `/admin/incidencias` con `gestionar_incidencia`: la primera respuesta fija `respondida_en` (K7), «resuelta» exige respuesta, una cerrada no se toca; prioridades P1 servicio caído, P2 función clave, P3 problema acotado, P4 duda o mejora | Propuesta |
| 01-11-2026 | **Entrega del PDF (paso 6.2):** `POST /api/consultas/{id}/reporte` (solo consultas terminadas y legibles por RLS); la API pide al worker que lo genere la primera vez (`/worker/reporte`, con `WORKER_SECRET`), queda en `reportes/<consulta>.pdf` y en `reporte` por 30 días, y se entrega con URL firmada como adjunto. El bucket `resultados` admite ahora PDF | Propuesta |
| 01-11-2026 | **Reporte PDF (pasos 6.0–6.1):** el autor aprobó la maqueta y la tipografía de la app, **IBM Plex Sans**, en vez de DejaVu (también trae tildes y ñ); estilo de la app, una sección por grupo de productos, limitaciones y referencias del notebook | Autor |
| 01-11-2026 | **Objetivo 6** (`06-reporte-admin/objetivo.md`): PDF para toda consulta terminada, generado al pedirlo y guardado 30 días; gráficos con ReportLab (sin matplotlib, por el límite de 500 MB); descargas de GeoTIFF y CSV por producto (sin ZIP); el admin hace de soporte (sin rol nuevo) | Autor |
| 01-11-2026 | **pg_net no espera al worker (paso 5.6):** pg_net 0.20 envía sus llamadas por lotes y espera el lote entero; con tres Informes a la vez, las tareas de dos consultas partieron 53 s tarde detrás de una tarea de temporadas (y los barridos de pg_cron también). Ahora toda llamada al worker corta a los 3 s (migraciones 26 y 27): en Vercel la función sigue corriendo y guarda su resultado (comprobado: Eventos completo en 40 s, cada tarea una sola vez). Lo que hace cada llamada, con sus fases, queda en el log de Vercel; `net._http_response` ya no lo trae (la línea de tiempo se reconstruye desde los archivos de pgmq: inicio = `vt` − visibilidad, fin = `archived_at`) | Hallazgo / Propuesta |
| 01-11-2026 | **K9 y CP-14 (paso 5.6):** Informe completo de 81 km² 2019–2026: seis de a una en 31–58 s; tres a la vez en 57–112 s (con la corrección de pg_net todas las tareas parten en los primeros 10 s). Invocación más larga: 57,9 s sola, ~111 s con tres a la vez, porque Fluid compute reparte una instancia de 1 vCPU entre invocaciones. Holgado frente a 300 s y 10 min; la carga mayor se mide en el objetivo 7 (CP-12) | Medición |
| 01-11-2026 | **Clima histórico (paso 5.5):** caché por celda del modelo (decisión del autor) en `privado.clima_celda` (migración 25): una consulta liviana a Open-Meteo (1 día, lluvia) dice la celda, que no siempre es la más cercana (Open-Meteo elige por elevación: en San José de Maipo, a 0,1°); si la celda falta se bajan 1981–hoy una vez, y si está desactualizada solo su cola (repitiendo los últimos 30 días, que ERA5T revisa). Ante un 429 se espera 65 s, como el notebook, antes de pasar a NASA POWER (sin caché). Los cálculos del notebook, con su redondeo a 1 decimal antes de la tendencia y de Gumbel. El retorno sobre 100 años se muestra «más de 100 años». La caché queda en la base (dato compartido, sin datos personales) | Autor (caché) / Propuesta |
| 01-11-2026 | **Aluviones e incendios (paso 5.4):** las reglas del notebook sin cambios (§6.5, celdas 13 y 17), un compuesto por temporada seca con sus 5 días menos nublados y las ~40 escenas leídas en paralelo (20 hilos) en una invocación: 36 s en Vercel para 81 km² 2019–2026. Sobre el polígono pedido. Con menos de dos temporadas con imágenes, ALUV e INCEN quedan no disponibles y se devuelven. Además de la tabla por temporada, se entregan el total (unión, como el reporte), las manchas por intervalo, el detalle de quemas (cobertura más afectada, elevación y pendiente medianas) y un GeoTIFF con una banda por intervalo | Propuesta |
| 01-11-2026 | Hallazgo: el reporte de San José de Maipo salió de una versión anterior del notebook. Sus temporadas y sus cicatrices se reproducen exactas sin la exclusión de agua conocida (JRC, cobertura 80) y de NDWI que el notebook agregó después; sus quemas no se reproducen con ninguna combinación de las reglas actuales. Se sigue el notebook actual, que da exactos los dos reportes de Pichiquillaipe; con él San José de Maipo da 169,2 ha de cicatrices y 73,6 ha quemadas (reporte: 173,3 y 99,4). **El autor decidió (01-11-2026) mantener el notebook actual y dejar estas cifras como hallazgo**; las del reporte quedan como referencia histórica | Autor (hallazgo) |
| 31-10-2026 | **Inundaciones (paso 5.3):** las reglas del notebook sin cambios (§6.4) y las 316 pasadas leídas en paralelo (24 hilos) en una invocación: 35 s en Vercel para 81 km² 2019–2026. Sobre el polígono pedido (los reportes, sobre la grilla completa). Sin ríos o sin pasadas, INUND queda no disponible y se devuelven sus créditos. La capa de frecuencia se entrega solo si hubo eventos; el GeoTIFF y el escaneo de cada pasada (CSV) siempre | Propuesta |
| 31-10-2026 | **Paso 5.0 (medición):** el radar completo (316 fechas) se lee en Vercel en 13–18 s en paralelo; cada tarea histórica cabe en una invocación y no se reduce el radar ni se divide en partes (quedan de respaldo); scipy entra al paquete (412 MB) | Propuesta (con números) |
| 31-10-2026 | **Objetivo 5:** análisis histórico en el plan Hobby, dividido en partes de menos de 300 s que corren en paralelo más un cierre (el informe suponía Vercel Pro, 800 s); hidrología propia con numpy/scipy (pysheds no cabe en 500 MB); contraste con incendios registrados para después; clima histórico con caché por celda; radar con ~100 pasadas si la medición lo justifica, sin perder los meses lluviosos (`05-historico/objetivo.md`) | Autor |
| 31-10-2026 | **K1 (paso 4.7):** tokens SAS de Planetary Computer compartidos en Supabase y renovados cada 10 minutos por pg_cron (el anónimo permite ~10 por minuto y luego espera 52 s); bandas leídas en paralelo con la revisión de nubes; subida en paralelo; GDAL con tiempo máximo de 20 s. K1 cumple: 12 consultas de 25 km² entre 6,0 y 11,5 s; 81 km² en 8,1 s | Autor (pidió el paso) |
| 31-10-2026 | Pendiente: un `resultado` usado por una consulta no se puede borrar (FK `set null` contra la regla de `listo`); decidir con la limpieza de vencidos | Hallazgo |
| 31-10-2026 | **Resultados (paso 4.6):** la API firma las capas de cada producto por una hora y entrega sus cifras; la tabla CSV se arma en el navegador con las mismas tablas del modo de ejemplo; funciones de Vercel en `gru1` (informe). K1 medido: mediana ~12 s, P95 16,2 s (no cumple ≤ 15 s todavía) | Propuesta |
| 31-10-2026 | **Activación (paso 4.5):** pg_net llama al worker una vez por tarea rápida al encolar y pg_cron barre cada minuto; URL y `WORKER_SECRET` en Vault; el secreto también en Vercel (Sensitive) y en `api/.env.local` | Autor (eligió pg_net + pg_cron) |
| 31-10-2026 | **Worker (paso 4.4):** se incluye `libexpat.so.1` de AlmaLinux 9 en el paquete, porque GDAL la espera del sistema y Vercel no la trae (`procesamiento/geoclick_proc/vendor/README.md`) | Autor |
| 31-10-2026 | Worker: caché por SHA-256 de producto + polígono + fechas relevantes (30 días); hasta 3 intentos por tarea; la última tarea liquida; bucket privado `resultados` | Propuesta |
| 31-10-2026 | **Clima del período (paso 4.3):** centroide del polígono; Open-Meteo y NASA POWER de respaldo con el reintento de la Tabla 33; serie mensual para la pantalla y diaria en CSV. Hallazgo: Open-Meteo pondera por días y variables, y el clima histórico (objetivo 5) necesitará caché o plan pagado | Propuesta |
| 31-10-2026 | **Imagen y NDVI (paso 4.2):** la escena más reciente del período con ≥ 90 % del polígono despejado (SCL), entre las de nubes de tesela < 30 % | Autor |
| 31-10-2026 | Imagen y NDVI a 10 m; NDVI transparente bajo nubes; la resolución informada de cada producto es la mayor entre la del dato y la de entrega | Propuesta |
| 31-10-2026 | **Objetivo 4:** el worker de consulta rápida es un servicio aparte de Vercel (`worker`, raíz `procesamiento/`); se activa con pg_net al encolar y un barrido de pg_cron cada minuto; Python 3.12 en local con uv (`04-procesamiento/objetivo.md`) | Autor |
| 31-10-2026 | **Frontend con la API (paso 3.4):** crear y leer una consulta por la API; historial desde Supabase bajo RLS; estado por Realtime sobre `consulta` y `consulta_producto` (cada cambio recarga la consulta por la API); Vite reenvía `/api` a la API publicada en local; los ids de consulta se muestran con 8 caracteres | Propuesta |
| 31-10-2026 | Las pruebas de base cargan el SQL oficial de pgmq 1.5.1 en PGlite en vez de `create extension` (PGlite no la trae; pgmq es SQL puro) | Propuesta |
| 31-10-2026 | **Fondo de relieve** (curvas de nivel del autor, `referencias/patrones_relieve.zip`): el mosaico claro, en WebP (50 KB, `web/public/fondos/relieve-claro.webp`), es el fondo del sitio público y del marco de la app (`bg-relief`). Datos, mapa, tablas y formularios siguen sobre blanco; el ítem activo de la barra lateral pasa a blanco; el pie de página queda transparente con una línea arriba. Los patrones oscuros quedan sin usar (no hay modo oscuro) | Autor (eligió dónde) |
| 30-10-2026 | Mock con varias cuentas y sesión: tres cuentas de ejemplo (contraseña `geoclick2026`, visible solo con datos de ejemplo); las cuentas nuevas duran hasta recargar la página; cada cuenta ve solo sus consultas y movimientos | Propuesta |

## Preguntas abiertas para el autor

- **Dominio propio para el correo:** Resend solo envía a cualquier destinatario desde un dominio verificado
  (`*.vercel.app` no sirve). ¿Se compra uno (`.cl` o `.com`) o el correo queda para más adelante?
- **Contraseñas filtradas:** el asesor de Supabase avisa que está desactivada la revisión de contraseñas contra
  HaveIBeenPwned (Authentication → Sign In / Providers → Email, opción de contraseñas filtradas). Supabase
  la ofrece desde el plan Pro; con el plan gratuito queda como aviso.

## Pendientes para otros objetivos

- **Objetivo 2:** tabla `orden_pago` (no está en el modelo del informe) con `proposito` (`alta`/`recarga`);
  estado de la cuenta (`perfil.estado`: `pendiente_pago`/`activa`, o crear el `perfil` recién al confirmar
  el pago); RUT único en `organizacion` validado también en la base; parámetros de precio en la base
  (tabla `producto` o nueva tabla `tarea`) para que la API y el front usen los mismos.
- **Objetivo 3:** endpoint de cotización con el número real de escenas del catálogo STAC.

## Pendientes del frontend

- **Mapas base Esri** (`World_Imagery`, `World_Boundaries_and_Places`, `World_Street_Map`) se usan sin
  API key; confirmar sus condiciones de uso o migrar a ArcGIS Location Platform con key (Tabla 45).
- **Buscador de lugares:** todavía usa la lista local del boceto. Nominatim exige User-Agent propio,
  1 solicitud/s y caché, así que conviene llamarlo desde la API (objetivo 3).
- **Peso de la pantalla del mapa:** 192 KB comprimidos (Leaflet, Geoman, Turf y el límite). Revisar en
  el paso 1.9 (por ejemplo, cargar el límite recién al dibujar).
- **Pasar a usuario avanzado** (CP-04): el mensaje lo ofrece; el flujo para hacerlo va en el paso 1.6.
