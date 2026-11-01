# Objetivo 6: reporte PDF, descargas, soporte y panel de administración

Tarea del informe: **T13** (reportes PDF y panel de administración). Fuente: `CONTEXTO_PROTOTIPO_GEOCLICK.md` §4 (P3
incidencias, CU-06, CU-08 a CU-10), §5 (`reporte`, `incidencia`), §6.7 (reporte y archivos), §9 (K3, K4, K7) y
§10 (CP-10, CP-11).

**Estado: propuesta confirmada por el autor (01-11-2026); sigue el paso 6.0.**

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
| 6.0 | Diseño del reporte: secciones del notebook (resumen, terreno, inundaciones, aluviones e incendios, precipitaciones, temperatura, limitaciones, referencias, archivos) según los productos de la consulta; dónde y cuándo se genera; tamaño y tiempo | Índice y maqueta acordados con el autor |
| 6.1 | Generador del PDF en `procesamiento/` con ReportLab y DejaVu (tildes y ñ), desde lo guardado en Storage; mapas sobre la imagen Sentinel-2 y gráficos | PDF de Pichiquillaipe 81 km² con las secciones y cifras de su reporte |
| 6.2 | Entrega: la API lo genera la primera vez que se pide, lo guarda en `reporte` (30 días) y lo firma; el botón solo se ofrece con la consulta terminada | **CP-10**: el PDF trae área, productos, fuentes y fechas; capturas |
| 6.3 | Descargas: los GeoTIFF y CSV de cada producto (URL firmadas) | Archivos abren en QGIS; capturas |
| 6.4 | Soporte: pantalla del admin (hace de soporte) con todas las incidencias, prioridad P1–P4, respuesta y resolución; la persona ve la respuesta y confirma el cierre; K7 | Recorrido completo de una incidencia en el sitio |
| 6.5 | Estadísticas con datos reales: K1, K3, K4, K9 desde `consulta` y `consulta_producto`; estado de proveedores | Panel con cifras reales; **CP-11** (un no admin no modifica el catálogo) |
| 6.6 | Vencimiento a 30 días de `resultado` y `reporte`: limpieza programada sin romper las consultas que los usan (pendiente del 4.7) | Prueba de base y una corrida en el sitio |

Cada paso cierra como siempre: pruebas en verde, capturas a 1440/768/390 si cambia la interfaz, contexto al día y
commit + push a `main`.

## Fuera de este objetivo

- Contraste de quemas con CONAF y «Datos para Resiliencia» (autor: para después).
- Incidencias nacidas del monitoreo (`origen = monitoreo`) y la prueba de carga CP-12: objetivo 7.
- Correo de cierre de incidencias: depende del dominio para Resend (pregunta abierta); mientras tanto, aviso dentro
  de la app.
