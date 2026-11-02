# Objetivo 6: reporte PDF, descargas, soporte y panel de administración

Tarea del informe: **T13** (reportes PDF y panel de administración). Fuente: `CONTEXTO_PROTOTIPO_GEOCLICK.md` §4 (P3
incidencias, CU-06, CU-08 a CU-10), §5 (`reporte`, `incidencia`), §6.7 (reporte y archivos), §9 (K3, K4, K7) y
§10 (CP-10, CP-11).

**Estado: terminado (01-11-2026): pasos 6.0 a 6.6.**

## Decisiones (01-11-2026, autor)

- **PDF para toda consulta terminada, generado al pedirlo:** la primera vez que alguien pulsa «Descargar reporte
  PDF» se genera (unos segundos), se guarda en `reporte` y Storage por 30 días y se entrega firmado.
- **Gráficos con ReportLab, sin matplotlib:** mapas con las capas PNG ya generadas sobre la imagen Sentinel-2 y
  barras y líneas dibujadas con ReportLab; las mismas cifras y tablas del reporte del notebook. Así el worker queda
  lejos del límite de 500 MB de Vercel (hoy 412 MB).
- **Descargas: GeoTIFF y CSV por producto**, con URL firmadas. Sin ZIP.
- **El admin hace de soporte:** sin rol nuevo; su pantalla de soporte va junto a Catálogo y Estadísticas.

## Lo que ya existe

- **Datos:** cada producto guarda en Storage su `producto.json` (cifras), sus capas PNG en EPSG:4326 y sus archivos
  (GeoTIFF en UTM, CSV). Los históricos ya traen lo que el reporte del notebook muestra: años, meses, mayores lluvias
  y temperatura (CLIMA_HIST); detalle de quemas y escenas por temporada (ALUV, INCEN); escaneo de radar (CSV).
- **Base:** tablas `reporte` e `incidencia` con RLS (cada persona ve las suyas, el admin todas; solo el admin
  actualiza una incidencia); `confirmar_cierre_incidencia`.
- **Frontend conectado a Supabase:** organización (asignar créditos, topes), catálogo (activar productos, respaldo),
  reportar una incidencia y confirmar su cierre, estadísticas básicas.
- **Falta:** el PDF («Descargar reporte PDF» avisa que no existe todavía); bajar GeoTIFF y el resto de archivos;
  la pantalla de soporte para clasificar (P1–P4), responder y resolver; los KPI de consultas en Estadísticas
  (K1, K3, K4, K9 salen hoy vacíos); la limpieza de resultados vencidos (pendiente de diseño del paso 4.7).

## Propuesta de pasos

| Paso | Contenido | Hecho cuando |
|---|---|---|
| 6.0 ✅ | Diseño del reporte: secciones del notebook (resumen, terreno, inundaciones, aluviones e incendios, precipitaciones, temperatura, limitaciones, referencias, archivos) según los productos de la consulta; dónde y cuándo se genera; tamaño y tiempo | Índice y maqueta acordados con el autor |
| 6.1 ✅ | Generador del PDF en `procesamiento/` con ReportLab e IBM Plex Sans (tildes y ñ), desde lo guardado en Storage; mapas sobre la imagen Sentinel-2 y gráficos | PDF de Pichiquillaipe 81 km² con las secciones y cifras de su reporte |
| 6.2 ✅ | Entrega: la API lo genera la primera vez que se pide, lo guarda en `reporte` (30 días) y lo firma; el botón solo se ofrece con la consulta terminada | **CP-10**: el PDF trae área, productos, fuentes y fechas; capturas |
| 6.3 ✅ | Descargas: los GeoTIFF y CSV de cada producto (URL firmadas) | Archivos abren en QGIS; capturas |
| 6.4 ✅ | Soporte: pantalla del admin (hace de soporte) con todas las incidencias, prioridad P1–P4, respuesta y resolución; la persona ve la respuesta y confirma el cierre; K7 | Recorrido completo de una incidencia en el sitio |
| 6.5 ✅ | Estadísticas con datos reales: K1, K3, K4, K9 desde `consulta` y `consulta_producto`; estado de proveedores | Panel con cifras reales; **CP-11** (un no admin no modifica el catálogo) |
| 6.6 ✅ | Vencimiento (decisión del autor: archivos 24 h, cifras para siempre): limpieza programada sin romper las consultas que los usan (pendiente del 4.7) | Prueba de base y una corrida en el sitio |

Cada paso cierra como siempre: pruebas en verde, capturas a 1440/768/390 si cambia la interfaz, contexto al día y
commit + push a `main`.

## Paso 6.6: archivos 24 horas, cifras para siempre

- **Decisión del autor (01-11-2026):** guardar 24 horas y decirlo en las políticas de uso, con la recomendación de no
  perder la consulta: una mezcla. Los **mapas, GeoTIFF, CSV y el PDF** se borran 24 h después de terminar la consulta; las
  **cifras y tablas** (el `producto.json` de cada producto, unos KB) quedan para siempre; una consulta vencida se puede
  **repetir**. Costo aceptado: la caché también dura 24 h (K4 más difícil).
- **Base** (migración `…003000`): `resultado.expira_en` y `reporte.expira_en` a 24 h; `resultado.archivos_borrados_en`;
  `completar_tarea` renueva un resultado recalculado (24 h y archivos de nuevo) y **extiende 24 h** uno servido desde la
  caché, para que la consulta nueva tenga su plazo; `guardar_reporte` a 24 h; `tomar_resultados_vencidos` (los marca
  primero: la caché deja de servirlos y nadie más los toma) y `tomar_reportes_vencidos` (borra las filas), solo para el
  worker; `llamar_worker('limpieza')`; `privado.barrer_vencidos()` y `pg_cron` cada 15 minutos
  (`geoclick-limpieza-vencidos`), que llama solo si hay algo vencido. Así se resolvió el pendiente del 4.7: la fila de
  `resultado` no se borra (la consulta la sigue usando), solo sus archivos.
- **Worker:** `/worker/limpieza` (`geoclick_proc/limpieza.py`): toma los vencidos, lista cada carpeta en Storage y borra
  todo menos `producto.json`, y los PDF (de a 1.000 rutas). La caché (`cached`) sirve solo resultados con archivos y con
  al menos 10 minutos por delante. `Supabase.files_in` (listar una carpeta).
- **API:** lee `expira_en` y `archivos_borrados_en` de cada resultado; un producto vigente trae `filesUntil`; uno vencido
  trae sus cifras con `expired: true`, sin capas ni archivos (no se firma nada suyo). El reporte: si ya existía se sigue
  entregando; si no y los archivos vencieron, 410 `reporte_vencido` con la explicación.
- **Frontend:** Resultado dice «Los mapas, archivos y el reporte se guardan 24 horas: descárgalos antes del <fecha> a las
  <hora>»; vencida, «Los mapas y archivos de esta consulta vencieron… Las cifras y tablas siguen aquí» con **Repetir
  consulta** (abre Nueva consulta con la misma área, fechas, servicios y comparación; no cobra hasta enviarla); cada
  producto vencido dice «Mapas y archivos vencidos». Políticas de uso: sección «Conservación de los resultados» y la
  caché «en las últimas 24 horas»; preguntas frecuentes: «¿Cuánto tiempo se guardan mis resultados?».
- **En el sitio:** una consulta de Terreno, Imágenes y Clima con su PDF mostró «descárgalos antes del 02-11-2026 a las
  03:37»; vencida a mano y con el barrido real (`barrer_vencidos` → pg_net → worker), quedaron sus 7 resultados marcados
  y en Storage solo sus 7 `producto.json`; el PDF y su fila, borrados. La página mostró las cifras (terreno, cobertura,
  clima histórico, tablas CSV) sin mapas ni archivos, el reporte explicó que venció, y «Repetir consulta» abrió Nueva
  consulta con 24,9 km², los 3 servicios y 60 créditos. Capturas a 1440/768/390 revisadas.
- Pruebas: base 111 (4 nuevas: 24 h y extensión por caché, toma única y recálculo, reportes vencidos, barrido cada 15
  min), API 80 (2 nuevas), procesamiento 92 locales (2 nuevas), web 144 unitarias (polígono de ida y vuelta) y 82 de
  interfaz.

## Paso 6.5: estadísticas con datos reales

- `apiBackend.admin.stats` lee todas las consultas (el admin las ve por RLS) con sus productos y calcula K1, K3, K4 y K9
  con `computeKpis` (`web/src/domain/kpis.ts`); antes recibía una lista vacía. Consultas y créditos cobrados salen de la
  misma lectura. El estado de los proveedores ya se ve en Catálogo (paso 1.8, conectado en el 2), no se duplica.
- **K7:** una incidencia sin respuesta que aún está dentro de sus 24 h no cuenta como atrasada (cuenta al responderse o
  al vencer); el detalle dice cuántas siguen en plazo. Antes, una incidencia recién creada dejaba K7 en 0 % «No cumple».
- Textos: plurales («1 consulta con análisis histórico terminada»); K8 aclara que la celda en caché evita bajar los 45
  años; los indicadores medidos fuera (K2, K5, K6, `external`) dicen «Sin medir aquí» y uno propio sin datos, «Sin datos
  aún».
- **En el sitio** (cuenta admin de prueba promovida por SQL, borrada al final): con 3 consultas rápidas (una repetida) y
  una de Eventos, K1 9,7 s hasta 25 km², K3 100 %, K4 27 % (4 de 15 productos desde la caché: la repetida salió en
  0,5 s), K9 40,7 s; «Los 5 indicadores que mide la plataforma cumplen su meta». Capturas a 1440/768/390 revisadas.
- **CP-11 en el sitio:** una persona sin rol admin intentó desactivar NDVI con su token por PostgREST: 0 filas
  actualizadas (RLS «solo admin»), NDVI sigue activo. En el mock, CP-11 ya tenía su prueba.
- Pruebas: web 143 unitarias (K7 en plazo, indicadores externos) y las de interfaz de administración y accesibilidad.

## Paso 6.4: soporte (el admin)

- **Base** (migración `…002900`): `gestionar_incidencia(incidencia, prioridad, respuesta, resolver)`, solo para el admin
  (`sin_permiso` si no): clasificar deja la incidencia «en curso»; la **primera** respuesta fija `respondida_en` (lo que
  mide K7) y una posterior no lo mueve; «resuelta» exige una respuesta (`falta_respuesta`); una cerrada no se toca
  (`incidencia_cerrada`). La persona confirma el cierre como antes (`confirmar_cierre_incidencia`). La política
  «soporte gestiona» sigue, pero la app usa la función.
- **Frontend:** `/admin/incidencias` («Incidencias», junto a Catálogo y Estadísticas): todas las incidencias con quién
  las reportó (o «Alerta del monitoreo»), la consulta relacionada, el estado, la prioridad y cuánto lleva sin respuesta
  (en rojo sobre 24 h, la meta de K7) o en cuánto se respondió; filtros Pendientes / Resueltas y cerradas / Todas con
  sus cuentas; por incidencia, prioridad (P1 servicio caído, P2 función clave, P3 problema acotado, P4 duda o mejora),
  respuesta, «Guardar» y «Responder y marcar resuelta». `AdminApi.incidents` y `handleIncident` en los dos backends; el
  estado de incidencia es un componente compartido (`IncidentStatusPill`). Los tipos de la base se regeneraron
  (`npx supabase gen types typescript --linked --schema public`).
- **Mock:** una incidencia pendiente de ejemplo (`inc-0005`, de la integrante 1 de la organización).
- **En el sitio:** una persona reportó desde Soporte; una cuenta de prueba con rol admin (promovida por SQL solo para
  verificar) la vio con nombre y correo, la clasificó P3, la respondió y la marcó resuelta; la persona vio la respuesta
  y confirmó el cierre. En la base quedó cerrada, P3, respondida a los 3 s. Capturas a 1440/768/390 revisadas. Se
  corrigió el id completo (UUID) en la página de la persona: ahora 8 caracteres, como las consultas.
- Pruebas: base 107 (2 nuevas), web 142 unitarias (1 nueva) y 82 de interfaz (el recorrido de soporte y la página en la
  revisión de accesibilidad).

## Paso 6.3: descargas de GeoTIFF y CSV

- **API:** `deliveries` firma, en la misma solicitud que las capas, los archivos de cada producto (`files` de su
  `producto.json`) y los entrega como `files: [{name, url}]`; cada URL lleva `download=<nombre>`, así Storage lo
  entrega como adjunto con su nombre. `Database.sign` recibe ahora un mapa ruta → nombre (el PDF del 6.2 también).
- **Frontend:** `ProductResult.files`; bajo cada producto entregado, «Archivos:» con un enlace por archivo (junto a
  «Tabla CSV», que se sigue armando en el navegador desde las cifras).
- **GeoTIFF de temporadas:** las bandas de `cicatrices.tif` y `quemas.tif` llevan el nombre de su intervalo
  («2019–2020»…), que QGIS muestra (`salidas.geotiff(descriptions=…)`).
- **En el sitio:** Informe completo de 24,9 km² sobre Pichiquillaipe (43 s): los **13 archivos** bajan como adjuntos con
  su nombre y abren con GDAL/rasterio (lo mismo que usa QGIS): GeoTIFF en EPSG:32718 (UTM 18S) con su nodata
  (elevación y pendiente float32 a 30 m remuestreados a 20; cobertura, inundaciones y temporadas uint8; color real 3
  bandas a 10 m; NDVI −1 a 1; temporadas con 7 bandas) y CSV legibles (clima histórico 16.724 días; escaneo de radar 316
  pasadas). Desde la página, `elevacion.tif` bajó con su nombre. Capturas a 1440/768/390 revisadas.
- Pruebas: API 78 (firma con nombres, archivos en el producto), procesamiento 90 locales (bandas con nombre).

## Paso 6.2: la entrega del PDF

- **API** `POST /api/consultas/{id}/reporte` (`api/geoclick_api/reportes.py`): lee la consulta con el token de la
  persona (RLS: la de otro da 404, CP-13); si no terminó, 409 «El reporte se prepara cuando la consulta termina.»; si
  `reporte` tiene uno vigente lo firma; si no, llama al worker y lo firma. La URL firmada (1 hora) lleva
  `download=geoclick_<id>.pdf`: Storage lo entrega como adjunto con su nombre (un enlace de otro dominio ignora el
  atributo `download`). La API llama al worker del mismo despliegue (`https://<host>/worker/reporte`) con
  `WORKER_SECRET`, que ahora también lee (`Settings.worker_secret`); en Vercel ya lo tenía.
- **Worker** `POST /worker/reporte` (`geoclick_proc/entrega_reporte.py`): lee la consulta y sus productos, baja en
  paralelo (8) los `producto.json`, las capas y el escaneo de radar, arma el PDF (`reporte.py`), lo sube a
  `reportes/<consulta>.pdf` en el bucket `resultados` y lo registra con `guardar_reporte` (migración `…002700`: crea o
  renueva la fila, 30 días; solo el worker). `Supabase.download` nuevo.
- **Hallazgo:** el bucket solo admitía PNG, GeoTIFF, CSV y JSON; la primera subida falló con 415. Migración
  `…002800` agrega `application/pdf`.
- **Frontend:** «Descargar reporte PDF» sigue desactivado hasta que la consulta termina y muestra «Preparando el
  reporte…» mientras se genera; los mensajes de la API se muestran tal cual.
- **En el sitio:** Informe completo de 80,3 km² sobre Pichiquillaipe: antes de terminar, 409; al terminar, el primer
  pedido tardó **4,3 s** (13 páginas, 0,44 MB, con las cifras del informe) y el segundo **0,6 s** (ya guardado,
  vence el 01-12-2026); token inválido, 401. Una consulta de Terreno e Imágenes: el botón generó y bajó
  `geoclick_520b0332.pdf` en 1,9 s (4 páginas: solo sus secciones); capturas a 1440/768/390 revisadas. Se corrigió
  «0,0 km² de agua» en el resumen (el agua se nombra desde 0,05 km²).
- **De paso:** la prueba de interfaz del tope mensual de la organización dependía de la fecha (los datos de ejemplo son
  de octubre de 2026 y hoy es noviembre); ahora fija el reloj en el 31-10-2026.
- Pruebas: base 105 (2 nuevas y la del bucket), API 78 (10 nuevas en `test_reportes.py`), procesamiento 90 locales (3
  nuevas en `test_entrega_reporte.py`), web 141 unitarias y 79 de interfaz. La limpieza de pruebas borra también
  `reportes/<consulta>.pdf`.

## Paso 6.1: el generador

- `geoclick_proc/reporte.py`: `build_report(DatosReporte, read, generated)` arma el PDF desde lo que la consulta dejó
  en Storage: el `producto.json` de cada producto entregado, sus capas PNG y sus CSV (`read` trae los bytes de una
  ruta; en producción, de Storage). Cada sección aparece solo con sus productos; los no entregados se nombran en la
  portada con su motivo. Secciones: portada y resumen, terreno, imagen y NDVI (con la comparación de CU-05),
  inundaciones (eventos, mapa, agua anómala pasada por pasada desde `escaneo_radar.csv`, historial por mes), aluviones e
  incendios (tabla, mapa, detalle de quemas, escenas por temporada), clima del período, precipitaciones (cifras,
  totales anuales, climatología, retorno, mayores lluvias, últimos 25 años) y temperatura, limitaciones, referencias y
  archivos. Las limitaciones y referencias son las del reporte del notebook, filtradas por producto.
- **Fuente IBM Plex Sans** (aprobada por el autor junto con la maqueta): TTF estáticas de IBM con su licencia OFL en
  `geoclick_proc/fuentes/` (0,8 MB, con hashes).
- **Peso:** el fondo Sentinel-2 y las capas de rampa continua (NDVI, elevación) van en JPEG a 900 px como máximo, y el
  fondo se incrusta una sola vez; las capas por clases van en PNG; sin ASCII85. Pichiquillaipe 81 km² con los diez
  productos: **13 páginas, 0,44 MB, 0,7 s** (la primera versión pesaba 1,6 MB: el NDVI a 10 m en RGBA, 1,2 MB).
- ReportLab 4.4.4 y Pillow 13.0.0 suman ~23 MB al worker (~435 de 500 MB); pypdf 6.21.4 solo en desarrollo, para leer
  el texto del PDF en las pruebas.
- Pruebas: 6 locales (`test_reporte.py`: formato de números y fechas, CP-10 con área, productos, fuentes y fechas,
  secciones solo de los productos presentes, producto no disponible con su motivo, mapa de portada sin imagen). Una
  prueba encontró «más de 100 años» partido en dos líneas: la columna se ensanchó. `procesamiento/` suma 109 (87
  locales, 22 con red).

## Paso 6.0: diseño del reporte (aprobado por el autor, 01-11-2026)

Maqueta de 4 páginas con datos reales (Pichiquillaipe 81 km², 2019–2026, los diez productos calculados en local):
portada con resumen, terreno, inundaciones con aluviones e incendios, y precipitaciones. Se armó con ReportLab en
2,2 s; pesa 2,4 MB por la imagen satelital en PNG (en el generador irá en JPEG a la resolución de impresión, < 1 MB).

**Estilo:** el de la app: tinta `#264653`, acento `#1f7d72`, «Geo**Click!**» con el naranja de la marca, IBM Plex
Sans (OFL; trae tildes y ñ), cifras clave como en Resultado (etiqueta, valor grande, nota), tablas con líneas finas,
números con coma decimal y punto de miles, fechas dd-mm-aaaa. Encabezado con la marca y pie con la consulta, el área,
el período y la página. Mapas con la imagen Sentinel-2 de fondo, el polígono, el norte y una escala de 2 km; leyenda
bajo cada mapa (rampa con sus extremos, o muestras de color). Las capas con manchas chicas (inundaciones,
cicatrices, quemas) se engruesan solo para imprimir, como hacía el notebook.

**Índice** (cada sección aparece solo si la consulta tiene sus productos; un producto no disponible se nombra con
su motivo):

| Sección | Productos | Contenido |
|---|---|---|
| Portada y resumen | todos | Marca, título, consulta, área, período, fecha de generación; mapa de ubicación; resumen en viñetas; cifras clave; tabla de productos con fuente, fecha del dato y resolución; aviso «análisis preliminar y descriptivo» |
| Terreno | DEM, COB | Cifras; mapas de elevación y cobertura con leyendas; tablas de pendiente y cobertura |
| Imagen y NDVI | IMG, NDVI | Color real y NDVI con su leyenda y fecha; con comparación (CU-05), las dos fechas y el cambio |
| Inundaciones | INUND | Eventos (fecha, km², altura sobre el río); mapa; agua anómala por pasada (gráfico) e historial por mes |
| Aluviones e incendios | ALUV, INCEN | Tabla por temporada (cicatrices, manchas, quemado) y total; mapa; detalle de quemas (cobertura más afectada, elevación y pendiente); escenas por temporada |
| Clima del período | TEMP, PRECIP | Precipitación y temperatura mensuales (gráficos) |
| Precipitaciones | CLIMA_HIST | Cifras; totales anuales con la normal (gráfico); climatología mensual; períodos de retorno diario y de 3 días; mayores lluvias; tabla anual |
| Temperatura | CLIMA_HIST | Normal, tendencia, heladas, días ≥ 30 °C, máxima del registro |
| Limitaciones | según productos | Las del informe (§6.7): nieve húmeda y suelo saturado, loteos y canteras, cosecha forestal, mar y estuarios excluidos, celdas de 10–25 km del reanálisis |
| Referencias | según productos | Las del reporte del notebook que correspondan |
| Anexo: archivos | todos | Los archivos descargables de la consulta, con su tamaño |

**Generación (6.1–6.2):** el código vive en `procesamiento/` (`geoclick_proc/reporte.py`) y lee lo que la consulta
dejó en Storage (`producto.json`, capas PNG, CSV); la API lo pide al worker la primera vez y lo guarda en `reporte`.
ReportLab suma ~4 MB al worker (hoy 412 de 500 MB); las fuentes, ~0,8 MB.

**Revisión del autor (01-11-2026), sobre un reporte real (`referencias/geoclick_a6e5075a.pdf`):**
- Los mapas no tenían referencia geográfica: ahora llevan las coordenadas en grados en el marco (latitud a la
  izquierda, longitud abajo, pasos redondos de 0,001° a 1°) y la figura 1 dice «WGS 84».
- El norte y la escala quedaban en el borde, en negro y difíciles de leer: ahora van dentro del mapa, en recuadros
  blancos (norte con flecha arriba a la derecha; escala en dos tramos abajo a la izquierda, con un largo redondo de
  hasta el 30 % del ancho, de 100 m a 50 km).
- Las tablas llevan bordes y el encabezado con fondo.
- La leyenda de cobertura se salía de la página: ahora se reparte en las líneas que necesite y muestra todas las
  clases presentes.
- En el gráfico de agua anómala, «2018» y «2019» quedaban encimados (el período parte en noviembre) y el eje de un
  área sin inundaciones decía «0,00 0,00 0,01…»: de dos etiquetas que se tocan queda la posterior, y el eje va de 0 a
  un tope redondo (con todo en cero, de 0 a 1) con los decimales de su paso; el pie avisa si ninguna pasada mostró
  agua anómala.
- Figuras pequeñas y páginas medio vacías: cada mapa ocupa el ancho de la página (hasta 10 cm de alto), con su leyenda,
  fuente y pie juntos; los gráficos también van a todo el ancho; una sección ya no empieza siempre en página nueva, sino
  solo si no cabe su título con la primera figura. Las tablas de pendiente y cobertura van entre los dos mapas del
  terreno. El reporte de la consulta sigue en 11 páginas, pero llenas.
- Además: la fecha de «Mayores lluvias diarias» ya no se corta en dos líneas.
- Segunda revisión: se agrega el **mapa de pendiente** (las cinco clases del notebook, con su leyenda) junto al de
  cobertura, y una **marca de agua** en cada página: el símbolo del logo (curvas de nivel con el cursor), vectorial y
  aclarado, en el margen inferior derecho, al lado del número de página, fuera del contenido.
- Tercera revisión: el mapa **«Cauces, quebradas y masas de agua»** del notebook (celda 11, cuarto panel de los
  mapas de terreno), haya o no inundaciones: relieve sombreado al 70 %, red de drenaje (área aportante ≥ 0,1 km²) en
  azules por log10 de su cuenca, agua registrada alguna vez 1984–2021 (JRC) al 80 %, ríos y esteros (JRC) y mar. Lo
  entregan INUND y ALUV como capa `hidrografia` (también en el mapa de la app) y `hidrografia.tif` (las clases), con
  sus cifras dentro del polígono (km de red, km² de ríos, de agua y de mar). El reporte lo muestra una vez, en
  Inundaciones (o en Aluviones si no hay INUND). La red se ensancha a 40 m para que se lea; la cuenca se mide dentro de
  la grilla del área, así que un río grande que viene de fuera puede verse claro (igual que en el notebook).

## Fuera de este objetivo

- Contraste de quemas con CONAF y «Datos para Resiliencia» (autor: para después).
- Incidencias nacidas del monitoreo (`origen = monitoreo`) y la prueba de carga CP-12: objetivo 7.
- Correo de cierre de incidencias: depende del dominio para Resend (pregunta abierta); mientras tanto, aviso dentro
  de la app.
