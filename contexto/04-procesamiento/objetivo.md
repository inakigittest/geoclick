# Objetivo 4: paquete `procesamiento/` y worker de consulta rápida

Tareas del informe: **T09** (cola, workers y caché), **T10** y **T11** (productos rápidos).
Fuente: `CONTEXTO_PROTOTIPO_GEOCLICK.md` §3 (arquitectura y riesgos 1, 3 y 4), §4 (P2 pasos 7 y 8, Tabla 33),
§6 (lo que hace el notebook), §7 (parámetros) y §8 (resultados de referencia).

## Alcance

Una consulta de **Terreno** (DEM, COB), **Imágenes** (IMG, NDVI, y la comparación de CU-05) o **Clima del
período** (TEMP, PRECIP) pasa de «En cola» a «Completada» con sus capas reales en el mapa, cada una con fecha y
fuente (CP-06), NDVI con leyenda −1 a 1 (CP-07), cobrando solo lo entregado. Meta K1: percentil 95 ≤ 15 s con
25 km² y ≤ 30 s con 81 km².

Fuera de este objetivo: las tareas históricas (`radarHistory`, `opticalSeasons`, `climateHistory`; objetivo 5)
y el reporte PDF (objetivo 6). Mientras tanto, sus mensajes esperan en `consultas_historicas`.

## Decisiones (31-10-2026, autor)

- **El worker es un servicio aparte de Vercel** (`worker`, raíz `procesamiento/`, con sus propias dependencias
  geoespaciales), en el mismo proyecto y dominio. La API sigue liviana.
- **Activación con pg_net + pg_cron:** Supabase llama al worker apenas se encola la consulta (pg_net, después
  del commit) y cada minuto hace un barrido de respaldo (pg_cron). Un secreto compartido protege la llamada.
- **Python 3.12 en local con uv**, igual que Vercel; no toca el Python 3.11 del equipo.

## Decisiones del informe que se aplican aquí

- Vercel en `gru1` (São Paulo), junto a Supabase `sa-east-1`. Hoy el proyecto corre en `iad1`: se cambia en 4.6.
- Leer solo la porción del área desde los COG de Planetary Computer, firmando cada URL justo antes de leerla.
- Archivos en Storage privado (30 días) y URL firmadas; la caché es `resultado` (misma área, producto y fechas).
- Reintento y circuit breaker de la Tabla 33; sin proveedores, el producto queda `no_disponible` y se devuelven
  sus créditos.
- Plan Hobby: funciones de hasta 300 s y 2 GB, paquete Python de 500 MB (documentación de Vercel, 24-08-2026).
  Alcanza para la consulta rápida; el análisis histórico (objetivo 5) necesitará Pro (800 s).

## Pasos

| Paso | Contenido | Hecho cuando |
|---|---|---|
| 4.0 ✅ | Base del paquete: área (polígono → UTM, grilla de 20 m), lectura parcial de COG de Planetary Computer con URL firmadas, parámetros del notebook en un solo lugar; Python 3.12 con uv | Lee el DEM de Pichiquillaipe 25 km² y da 0 a 184 m (§8) |
| 4.1 ✅ | Terreno (DEM, COB): elevación, pendiente y clases, cobertura por clase; PNG EPSG:4326 + límites y GeoTIFF | Cifras de Pichiquillaipe y San José de Maipo iguales a las del informe |
| 4.2 ✅ | Imagen y NDVI: la escena despejada más reciente del período, y la de comparación (CU-05) | Color real y NDVI con su fecha en un área de prueba |
| 4.3 ✅ | Clima del período (TEMP, PRECIP): Open-Meteo, NASA POWER de respaldo | Serie diaria y mensual; precipitación de Pichiquillaipe coherente con el informe |
| 4.4 ✅ | Worker: toma tareas de la cola, caché, Storage, estado por producto, liquida al terminar la última; Tabla 33 | Pruebas de entrega completa, parcial con devolución y desde la caché |
| 4.5 ✅ | Activación: pg_net al encolar + barrido con pg_cron cada minuto; secreto compartido | Una consulta recién creada se procesa sola |
| 4.7 ✅ | Bajar K1: medir fases en Vercel y acortar la tarea óptica (autor, 31-10-2026) | P95 ≤ 15 s con 25 km² y ≤ 30 s con 81 km² en el sitio publicado |
| 4.6 ✅ | La API entrega capas (URL firmadas) y datos; Resultado los muestra; Vercel en `gru1` | En el sitio publicado: consulta completa con capas reales; medición de K1; capturas |

## Paso 4.7: K1 bajo 15 s

- **Medir primero** (`geoclick_proc/cronometro.py`): cada tarea informa sus fases en la respuesta del worker,
  que Supabase guarda en `net._http_response`. En Vercel, la tarea óptica: catálogo 0,7 s, búsqueda 1,6 s,
  nubes 2,7–3,5 s, bandas 3,4–5,3 s, capas 0,6 s, subida 1,0–2,8 s.
- **Cambios** (todos medidos antes y después):
  - las bandas de la fecha más nueva se leen **mientras** se revisan las nubes (casi siempre es la elegida);
  - todos los archivos de una tarea se suben a la vez (subida de 1–2,8 s a 0,2–0,6 s);
  - el cliente del catálogo se reusa en la instancia; la búsqueda pide 24 escenas y más solo si ninguna sirve;
  - GDAL corta una lectura colgada a los 20 s (5 s para conectar) y la reintenta.
- **Hallazgo: el límite de tokens de Planetary Computer.** Tras unos 10 pedidos por minuto, su API de tokens SAS
  responde 429 con `retry-after: 52`, y planetary-computer espera; eso daba tareas de 50 a 70 s. Como cada
  token sirve ~45 min para todo un contenedor, las instancias del worker **los comparten en Supabase**
  (migración `…002100`: `privado.token_sas`, `tokens_sas()` y `guardar_token_sas()`, solo `service_role`), y
  `pg_cron` los **renueva por adelantado** cada 10 minutos fuera de las consultas (migración `…002200`:
  `POST /worker/tokens` renueva los de Sentinel-2, DEM y WorldCover con menos de 20 minutos de vida;
  `llamar_worker` ahora recibe la ruta).
- **K1 en el sitio publicado** (`gru1`, sin caché, Terreno + Imágenes, `consulta.tiempo_resp_ms`):

  | 25 km² | Arica | Antofagasta | Copiapó | La Serena | Valparaíso | Santiago | Rancagua | Talca | Concepción | Temuco | Valdivia | Puerto Montt |
  |---|---|---|---|---|---|---|---|---|---|---|---|---|
  | antes (4.6) | | | | 13,2 | 16,2 | 12,7 | | | 10,4 | 11,5 | | 10,6 |
  | después | 7,6 | 11,5 | 6,2 | 9,8 | 6,5 | 8,2 | 6,5 | 10,2 | 6,5 | 9,7 | 10,6 | 6,0 |

  **K1 cumple**: las 12 bajo 15 s (máximo 11,5 s, mediana ~8 s). Con 81 km² (cuenta avanzada): Santiago 8,1 s y
  Concepción 8,1 s, bajo 30 s.
- Pruebas: 96 de base (4 nuevas), 60 de `procesamiento/` (51 locales, 9 con red). Todo lo de prueba se borró.
- **Pendiente de diseño (hallado al limpiar):** `consulta_producto.resultado_id` es `on delete set null`, pero un
  producto `listo` o `desde_cache` debe tener resultado: un `resultado` usado por alguna consulta no se puede
  borrar. Cuando se borren los resultados vencidos (30 días), habrá que decidir qué pasa con esos productos
  (por ejemplo, un estado «vencido» o permitir el nulo); se resuelve con la limpieza programada.

## Paso 4.6: los resultados en pantalla, y K1

- **API** (`api/geoclick_api/resultados.py`): `GET /api/consultas/{id}` lee, para cada producto entregado, su
  `producto.json` del bucket privado (con la clave secreta, después de leer la consulta con el token de la
  persona: la RLS ya prueba que es suya) y **firma sus capas por una hora** en una sola solicitud a Storage.
  Cada producto suma `dataDate`, `source`, `resolutionM`, `data`, `layers` (con `url` firmada, límites, leyenda,
  rango y clases), `comparison` y `message`. Si un `producto.json` no se lee, el producto queda solo con su
  estado; si la firma falla, llegan las cifras sin mapas. Los GeoTIFF aún no se exponen.
- **Frontend**: la pantalla Resultado ya muestra las capas reales sin cambios (la API responde con la forma de
  `Query`). «Tabla CSV» en modo `api` arma la tabla desde las cifras entregadas, con las mismas tablas del modo
  de ejemplo (`web/src/domain/tables.ts`, movidas desde el mock). Textos corregidos: la nota «Imagen de ejemplo
  de Esri» solo aparece con datos de ejemplo, y «Descargar reporte PDF» explica que el reporte todavía no existe
  (objetivo 6) y ofrece las tablas, en vez de pedir que se intente de nuevo.
- **Región:** `"regions": ["gru1"]` en `vercel.json`: la API y el worker corren en São Paulo, junto a Supabase
  (`x-vercel-id`: `gru1::gru1`), como fija el informe.
- **Verificado en el sitio publicado** con una cuenta temporal: capa de color real cargada desde la URL firmada
  de Storage (565 × 471 px), NDVI con su leyenda −1 a 1, pendiente, cobertura con sus clases y elevación; cada
  una con fuente y fecha («Sentinel-2 L2A · captura del 14-10-2026 · 10 m»); `terreno_resumen.csv` descargado.
  Capturas a 1440, 768 y 390 revisadas, sin desborde.
- **K1** (consulta rápida de 25 km², Terreno + Imágenes, sin caché, `consulta.tiempo_resp_ms`, en `gru1`):

  | La Serena | Valparaíso | Santiago | Concepción | Temuco | Puerto Montt |
  |---|---|---|---|---|---|
  | 13,2 s | **16,2 s** | 12,7 s | 10,4 s | 11,5 s | 10,6 s |

  Cinco de seis bajo 15 s, mediana unos 12 s; con seis muestras el P95 es la peor (16,2 s): **K1 (≤ 15 s) aún no
  se cumple**. Por tarea (respuestas del worker): Terreno 5,3 a 7,4 s; Imagen y NDVI 10,3 a 12,8 s; el resto
  (cola, llamada, arranque, liquidación) 2 a 4 s. El cuello de botella es la tarea óptica.
- Pruebas: 68 de la API (5 nuevas), 140 unitarias en `web/` (1 nueva), 79 de interfaz. Todo lo de prueba se borró
  (6 consultas, 24 resultados, 84 archivos, 12 mensajes archivados, la cuenta).

## Paso 4.5: la activación

- Migración `…002000_activacion_worker.sql`: activa `pg_net` (0.20.4) y `pg_cron` (1.6.4).
  `privado.llamar_worker` lee la URL y el secreto de **Vault** y hace un `net.http_post` a `/worker/rapida`
  con `X-Worker-Secret` (sale después del commit: una reserva que se deshace no llama a nadie; espera hasta
  290 s); sin configuración no llama. `privado.encolar_consulta` ahora llama **una vez por tarea rápida**, así
  las tareas de una consulta corren en invocaciones separadas, en paralelo. `privado.barrer_cola_rapida` llama
  si hay una tarea rápida visible; `pg_cron` la corre cada minuto (`geoclick-barrido-cola-rapida`).
  `public.configurar_worker(url, secreto)` (solo `service_role`) crea o reemplaza los dos secretos de Vault.
- **El secreto `WORKER_SECRET`** (64 caracteres) se generó en `api/.env.local` sin mostrarse; el autor lo copió a
  Vercel (Sensitive, Production y Preview) y un script lo guardó en Vault leyéndolo del archivo.
- Pruebas de base: PGlite no trae Vault, pg_net ni pg_cron; `supabase-stub.sql` los imita registrando las
  llamadas y los trabajos. 5 pruebas nuevas (sin configurar no llama; solo https y secreto largo, solo
  `service_role`; una llamada por tarea rápida con el secreto y ninguna por las históricas; una reserva
  rechazada no llama; el barrido solo con tareas visibles y su horario). 92 en total.
- **Verificado en el sitio publicado**, sin llamar al worker a mano: Terreno + Imágenes de 3,4 km² en Santiago →
  `procesando` a los 3,7 s, dos llamadas en paralelo (Terreno 7,1 s, Imágenes 10,7 s), **completada** con 50
  créditos y `tiempo_resp_ms` 17.749 (incluye el arranque en frío del worker y Vercel aún en `iad1`; K1 se mide
  en 4.6). Todo lo de prueba se borró.
- Incidente: Vercel no recibió el aviso de un push (`1ee6ca3` estaba en GitHub y no se desplegó); un commit
  vacío lo volvió a disparar. Si el sitio no muestra la versión nueva tras unos minutos, revisar
  **Deployments** en Vercel.

## Paso 4.4: el worker

- **Base** (migración `…001900_worker.sql`, todo solo para `service_role`): bucket privado `resultados` en
  Storage (20 MB por archivo; PNG, TIFF, CSV, JSON; sin políticas: solo el servidor lee); `tomar_tareas`
  (lee de pgmq con tiempo de ocultamiento y pasa la consulta a `procesando`); `archivar_tarea` (el mensaje
  queda en `pgmq.a_<cola>`); `completar_tarea` (guarda productos y caché y, cuando no queda ningún producto
  pendiente, liquida: se devuelve cada tarea cuyos productos quedaron todos `no_disponible`; bloquea la fila de
  la consulta para que dos tareas que terminan juntas no se salten la liquidación; idempotente);
  `registrar_proveedor` (circuit breaker de la Tabla 33: 3 fallos seguidos → bloqueado 5 minutos).
- **`geoclick_proc/worker.py`**: una tarea a la vez hasta vaciar la cola o gastar 240 s. Por tarea: caché
  (`resultado.clave_cache` = SHA-256 de producto + polígono + las fechas de las que depende: Terreno no depende
  de las fechas, Imágenes también de la comparación; vigente 30 días); si no, calcula con 4.1–4.3, sube a
  Storage `<clave>/<capa>.png`, los GeoTIFF/CSV y `<clave>/producto.json` (fuente, fecha, resolución, datos,
  capas con límites y rutas, comparación, mensaje: lo que la API leerá en 4.6) y completa la tarea. Error de
  proveedor: el mensaje vuelve tras 120 s, hasta 3 intentos; después `no_disponible` («El proveedor de datos no
  respondió; no se cobró»). Circuito abierto de Planetary Computer: `no_disponible` (aún sin respaldo).
- **Servicio `worker` de Vercel** (raíz `procesamiento/`, `main.py`): `GET /worker/health` y `POST
  /worker/rapida` con `X-Worker-Secret` (sin `WORKER_SECRET` configurado responde 503). Lo geoespacial se
  importa al procesar, no al arrancar.
- **`libexpat.so.1` incluida** (autor, 31-10-2026): GDAL en las ruedas de rasterio la espera del sistema y el
  entorno Python de Vercel (Amazon Linux 2023) no la trae; el worker fallaba al importar. Copia de
  `expat-2.5.0-6.el9_8.7` de AlmaLinux 9 (glibc 2.34; las de Debian 12/13 exigen 2.36), MIT, con origen y
  hashes en `procesamiento/geoclick_proc/vendor/README.md`; `geoclick_proc/__init__.py` la carga antes que
  rasterio. Alternativa descartada por ahora: el worker como contenedor Docker.
- **Verificado de punta a punta** (worker en local contra Supabase, Storage y Planetary Computer reales, consulta
  creada en la API publicada): Terreno + Imágenes de 3,4 km² en Santiago → completada, 50 créditos, 20,6 s
  (7,7 s Terreno + 12,0 s Imágenes, una tras otra); la misma consulta otra vez → desde la caché en 1,7 s, mismo
  precio. En Vercel, `/worker/health` → `procesamiento: ok`. Todo lo de prueba se borró (14 archivos, 4
  resultados, 4 mensajes archivados, la cuenta).
- Pruebas: 87 de base (7 nuevas), 51 de `procesamiento/` (42 locales, 9 con red).

## Paso 4.3: Clima del período

- `geoclick_proc/clima.py`: serie diaria en el **centroide del polígono** (para el cuadrado del notebook es su
  punto central) desde Open-Meteo (ERA5/ERA5-Land, modelo predeterminado, `timezone=America/Santiago`) y, si no
  responde o no trae valores, NASA POWER (MERRA-2; −999 = sin dato). Termina 6 días antes de hoy.
- Reintento de la Tabla 33 (8 s; uno tras 1 s ante timeout, 5xx o 429) en vez de los 4 reintentos con esperas
  de hasta 65 s del notebook, que bajaba 45 años de una vez. La espera es un parámetro: 30 años tardan más de 8 s.
- Productos **TEMP** (media mensual de `temperature_2m_mean`, °C) y **PRECIP** (suma mensual, mm) como
  `MonthlySeries`; cada uno con su serie diaria en CSV con BOM (`temperatura_diaria.csv` con media, máxima y
  mínima; `precipitacion_diaria.csv`). Fecha del dato: el último día con lluvia. Sin proveedores: `no_disponible`.
- **Reproduce los promedios 1991–2020 del informe**: Pichiquillaipe 3.277 mm y 10,7 °C, San José de Maipo
  686 mm (este último verificado una vez; las pruebas solo piden uno, ver abajo). Un año de serie: 1,2 s.
- **Hallazgos:**
  - Open-Meteo pondera cada solicitud por sus días y variables: dos pedidos de 30 años con 4 variables en el
    mismo minuto superan el límite gratuito («Minutely API request limit exceeded»). Un período de la consulta
    rápida pesa poco; el clima histórico (objetivo 5, unos 45 años) cabría apenas uno por minuto: habrá que
    guardar en caché por celda del modelo o usar el plan pagado que el informe prevé para la operación comercial.
  - El respaldo NASA POWER puede diferir mucho: en Pichiquillaipe dio 1.278 mm al año contra 3.277 de ERA5.
    Cada producto declara su fuente, así que el resultado no se presenta como si fuera el mismo.
- Pruebas: 37 (25 locales, 12 con datos reales).

## Paso 4.2: Imagen y NDVI

- `geoclick_proc/optico.py`. **Escena (autor, 31-10-2026):** la fecha más reciente del período cuyos píxeles
  despejados (SCL en {2, 4, 5, 6, 7}) cubren **≥ 90 % del polígono**, entre las escenas con nubes de tesela
  < 30 %. Se revisa el SCL a 20 m de 8 fechas a la vez, de la más nueva a la más vieja, hasta 24 fechas; si
  ninguna llega, IMG y NDVI quedan `no_disponible` («Sin imágenes despejadas en esas fechas; no se cobró»).
- **IMG:** color real B04/B03/B02, estiramiento p2–p98 sobre los píxeles despejados (`rgb_uint8` del notebook).
  **NDVI:** (B08 − B04)/(B08 + B04) con la leyenda BrBG −1 a 1; las nubes, sombras y nieve quedan transparentes
  (no tienen NDVI). Reflectancia con el desfase de la línea base 04.00, como `cargar_s2`.
- **A 10 m** (resolución nativa de esas bandas; el notebook usaba 20 m porque analizaba). Propuesta.
- **Comparación (CU-05):** la escena despejada de la ventana anterior, con las mismas reglas y escalas; cada
  producto lleva `comparison` y NDVI trae `NdviChangeData` (medias y km² con caída o alza > 0,1, solo en
  píxeles despejados en ambas fechas y sin agua, SCL 6). Si la ventana anterior no tiene escena, se entrega la
  reciente con el aviso «Sin imagen despejada en el período de comparación».
- **Resolución informada** en todos los productos: la mayor entre la del dato y la de entrega (DEM 30 m,
  cobertura 20 m, imagen y NDVI 10 m). Propuesta.
- Rendimiento: lectura con 8 hilos (`odc.stac.load(pool=8)`, también en Terreno) y búsqueda de una sola página
  (50 escenas). Óptico: 7,6 a 10 s desde Chile (antes 13 a 16 s); Terreno: unos 6 s en frío, 0,3 s con la
  conexión ya abierta. K1 se mide en Vercel (4.6). Color real: unos 750 KB por PNG para 32 km² a 10 m; si
  pesa en los tiempos, se evalúa WebP.
- Verificado con datos reales: Santiago (3,4 km², último año → 14-10-2026), Pichiquillaipe en invierno
  (21-07-2026) y el valle del Maipo comparado con 2023 (15-10-2023 → 14-10-2026: NDVI medio 0,44 → 0,48,
  6,8 km² ganaron y 1,2 perdieron vegetación).
- Pruebas: 27 (20 locales, 7 con datos reales).

## Paso 4.1: Terreno

- `geoclick_proc/terreno.py`: `load_terrain` lee DEM (bilineal) y WorldCover 2.0.0 (vecino más cercano) en
  paralelo sobre la grilla de 20 m; pendiente como el notebook; `terrain_summary` y `cover_summary` arman las
  tablas `terreno_resumen`, `pendiente_clases` (cortes [0, 5, 15, 25, 35, 90)) y `cobertura`.
  **Sobre el polígono dibujado**; sin máscara, sobre toda la grilla, como el notebook.
- `terrain_products` entrega los dos productos del frontend: **DEM** (`TerrainData` + `areaKm2` y `steepKm2`;
  capas de elevación, con su rango, y de pendiente) y **COB** (`CoverData`; capa con las clases presentes),
  con fuente, resolución de origen (30 y 10 m), fecha del dato (2021-04-22 y 2021-12-31, del catálogo) y
  GeoTIFF en UTM con deflate (`elevacion.tif`, `pendiente.tif`, `cobertura.tif`), sin dato fuera del polígono.
- `geoclick_proc/salidas.py`: `Producto` y `Capa` (la forma de `ProductResult` y `RasterLayer`); cada capa se
  reproyecta a EPSG:4326, se pinta y queda transparente fuera del polígono; límites `[[sur, oeste], [norte,
  este]]` para el `ImageOverlay` de Leaflet.
- `geoclick_proc/leyendas.py`: los colores de `web/src/domain/legends.ts` (viridis, BrBG, WorldCover, clases de
  pendiente); una prueba lee `legends.ts` y falla si se desalinean.
- **Reproduce los tres reportes al metro**: Pichiquillaipe 25 y 81 km² y San José de Maipo (superficie,
  elevación, pendiente mediana, km² sobre 25°, las cinco clases de pendiente y cada clase de cobertura).
  San José de Maipo imprime su bbox con 4 decimales; su tamaño es el cuadrado del notebook de radio 8 km y el
  redondeo fija el centro en (−33,642, −70,352) con ±0,00003°: con ese cuadrado coincide exacto.
- Tiempos: 3 a 5 s por área (lectura desde Planetary Computer, Europa), 0,2 s para armar productos. Capas de
  un polígono de 32 km²: 22 a 56 KB en PNG; GeoTIFF de 13 a 285 KB.
- Pruebas: 18 (13 locales, 5 con datos reales), `python -m uv run pytest` en `procesamiento/`.

## Paso 4.0: la base del paquete

- `procesamiento/pyproject.toml` con Python 3.12 (`.python-version`) y `uv.lock`: las mismas versiones en local
  y en Vercel. Dependencias directas fijadas: numpy 2.5.4, xarray 2026.9.0, odc-stac y odc-geo 0.5.3,
  pystac-client 0.9.1, planetary-computer 1.0.0, rasterio 1.5.2, pyproj 3.8.0, shapely 2.2.0 (69 paquetes con
  las transitivas; 251 MB instalados en Windows, bajo el límite de 500 MB).
- uv 0.13.6 instalado con `pip --user`; Python 3.12.16 de uv, aparte del 3.11 del equipo.
- `geoclick_proc/parametros.py`: los parámetros de §7 en un solo lugar.
- `geoclick_proc/area.py`: `Area` desde el GeoJSON del polígono (o el cuadrado del notebook, `Area.square`,
  para los casos de referencia); zona UTM del centro; grilla de 20 m sobre el bbox (`crear_grilla`); máscara
  del polígono sobre la grilla (centro de celda dentro).
- `geoclick_proc/stac.py`: catálogo sin firmar, firma justo antes de leer, `load_static` (`cargar_estatico`)
  con lectura parcial de los COG y la configuración de GDAL para la nube de odc-stac.
- Pruebas (`python -m uv run pytest` en `procesamiento/`; `-m "not red"` sin internet): zona UTM de
  Pichiquillaipe (32718) y San José de Maipo (32719), tamaño del cuadrado, grilla de 20 m que cubre 26,5 km²,
  máscara de un cuadrado y de su mitad, solo polígonos válidos; y con datos reales: **el DEM de Pichiquillaipe
  25 km² da 0 a 184 m sobre 26,5 km², como la Tabla 30** (4,8 s desde Chile).
- Las advertencias de obsolescencia de odc-geo y planetary-computer (código de terceros) se filtran en pytest.

## Para más adelante

- K1 con carga: la prueba CP-12 (20 consultas simultáneas, P95 ≤ 15 s) es del objetivo 7; los tokens
  compartidos ya evitan el 429 de Planetary Computer, pero la concurrencia de Vercel y del catálogo no se midió.
- WebP en vez de PNG para el color real (750 KB a 1 MB por capa) si el tiempo de carga en el navegador lo pide.
- Limpieza programada de resultados vencidos (ver «Pendiente de diseño» en el paso 4.7).
- Exponer los GeoTIFF para descargar (URL firmadas), junto con el reporte PDF del objetivo 6.
- Catálogo de respaldo (Copernicus Data Space) para Planetary Computer.

