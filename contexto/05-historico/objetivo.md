# Objetivo 5: análisis histórico en partes de menos de 300 s

Tareas del informe: **T09** (cola y workers) y **T12** (productos históricos).
Fuente: `CONTEXTO_PROTOTIPO_GEOCLICK.md` §3 (riesgo 2), §6.2 (hidrología), §6.4 (INUND), §6.5 (ALUV, INCEN),
§6.6 (CLIMA_HIST), §7 (parámetros), §8 (resultados de referencia) y §10 (K9, CP-14).

## Alcance

Las tareas `radarHistory` (INUND), `opticalSeasons` (ALUV, INCEN) y `climateHistory` (CLIMA_HIST), hoy en espera
en `consultas_historicas`, se procesan en el plan **Hobby** de Vercel: ninguna invocación pasa de ~240 s (límite
300 s), el análisis completo cumple **K9** (P95 ≤ 10 min) y **CP-14** (81 km², 2019–2026), y se reproducen las
cifras del notebook (§8).

Fuera de este objetivo: el contraste de quemas con incendios registrados (CONAF y cicatrices de «Datos para
Resiliencia»; autor, 31-10-2026: para después) y el reporte PDF (objetivo 6).

## Decisiones (31-10-2026, autor)

- **Plan Hobby, trabajo en partes.** El informe supone Vercel **Pro** (800 s por función); el autor prefiere
  adaptar las consultas a 300 s. Cada tarea histórica se divide en partes que corren en paralelo, cada una en
  su invocación, y una parte de cierre junta los resultados. K9 mide el total, no cada invocación.
- **Hidrología propia con numpy y scipy**, sin pysheds: pysheds arrastra numba y llvmlite (~165 MB) y el worker
  pasaría los 500 MB de Vercel. Se valida contra las cifras de los reportes.
- **Contraste con incendios registrados: para después.**
- **Clima histórico con caché por celda** del modelo (ERA5): la serie de una celda sirve a cualquier área dentro
  de ella y se actualiza solo lo nuevo; así se respeta la cuota gratuita de Open-Meteo.
- **Radar con menos imágenes (idea del autor):** hasta ~100 pasadas en vez de ~316, si la medición lo justifica
  y sin perder eventos: se conservarían todas las de los meses lluviosos (mayo a agosto) y se espaciarían las de
  los meses secos. Se decide con números en 5.0 y se valida en 5.3 (el evento del 29-05-2026 debe seguir).
  **Resuelto en 5.0:** no hace falta; las 316 fechas se leen en menos de 20 s.

## Pasos

| Paso | Contenido | Hecho cuando |
|---|---|---|
| 5.0 ✅ | Medir: costo de una fecha de radar, de una temporada óptica y de la hidrología, en local y en Vercel; tamaño del paquete con scipy en Linux | Tamaño de las partes (y la reducción del radar) decidido con números |
| 5.1 ✅ | Base hidrológica: agua JRC, mar, ríos, relleno de depresiones, D8, acumulación, HAND, quebradas, dominio de aluvión, zona inundable | Tabla de terreno de los reportes: agua, ríos, mar, largo de quebradas |
| 5.2 ✅ | Cola histórica: worker `/worker/historica` (una invocación por tarea), activación con pg_net y barrido; partes solo si una tarea pasara de ~240 s (ver 5.0) | Una tarea histórica encolada se procesa sola, en paralelo con las demás |
| 5.3 ✅ | Inundaciones (las ~316 fechas, en paralelo, en una invocación) | Pichiquillaipe 81 km²: 1 evento, 0,32 km² el 29-05-2026; 25 km²: ninguno |
| 5.4 ✅ | Aluviones e incendios por temporada seca | Pichiquillaipe: 18,5 y 6,5 ha (25 km²); 135,9 y 71,6 ha (81 km²); San José de Maipo, hallazgo (versión anterior del notebook) |
| 5.5 ✅ | Clima histórico con caché por celda | Máxima 133 mm (08-04-1990, 26 años), −107 mm por década (p = 0,03), +0,12 °C por década, 2,1 heladas al año |
| 5.6 ✅ | En el sitio: resultados en Resultado, K9 y CP-14 | 81 km² 2019–2026 en ≤ 10 min, ninguna invocación sobre 300 s; capturas |

## Paso 5.6: K9 y CP-14 en el sitio

- **Informe completo** (las seis tareas), 81 km² (cuadrados de 80,1 a 80,3 km²), 2019-01-01 a 2026-10-15, 159
  créditos cada uno:

  | Prueba | Consultas | Tiempo de respuesta (`tiempo_resp_ms`) |
  |---|---|---|
  | De a una | Pichiquillaipe, San José de Maipo, Concepción, Temuco, La Serena, Valdivia | 44,8 / 31,5 / 36,7 / 43,6 / 41,6 / 58,2 s; todas completas |
  | Tres a la vez (antes de corregir pg_net) | Rancagua, Chillán, Osorno | 91,5 / 53,2 / 89,6 s |
  | Tres a la vez (corregido) | Los Ángeles, Puerto Montt, Curicó | 111,6 / 98,3 / 57,3 s; todas completas |

  **K9 cumple** (P95 ≤ 10 min: la más lenta, 112 s). **CP-14 cumple**: invocación más larga 57,9 s de a una
  (temporadas en Valdivia; por tarea, radar 44 s, temporadas 58, imagen 15, terreno 9, clima histórico 6, clima 5)
  y ~111 s con tres a la vez; ninguna con error ni reintento.
- Chillán quedó parcial: INUND no disponible por no tener ríos mapeados (regla del notebook), con devolución de
  43 créditos; ALUV e INCEN, listos.
- **Hallazgo: pg_net retenía la cola.** pg_net envía por lotes y espera el lote entero: en la primera ráfaga las
  tareas de dos consultas partieron 53 s tarde, detrás de la tarea de temporadas de la tercera (y también los
  barridos de pg_cron). Una consulta rápida creada mientras corre una histórica habría esperado lo mismo (K1).
  **Corrección** (migraciones `…002500` y `…002600`): toda llamada al worker corta a los 3 s; en Vercel la
  función sigue y guarda su resultado. Comprobado: una consulta Eventos completa en 39,9 s con la llamada cortada
  a los 3 s y cada tarea tomada una sola vez, y una consulta de Terreno lanzada 2 s después en 6,4 s. En la segunda
  ráfaga todas las tareas partieron en los primeros 10 s.
- Con tres a la vez, radar y temporadas duran 2–3 veces más (96–111 s): Fluid compute corre varias invocaciones en la
  misma instancia de 1 vCPU. Queda para la prueba de carga (objetivo 7, CP-12).
- El worker escribe en su log lo que hizo cada llamada, con sus fases (`main.logged`), porque `net._http_response`
  ya no lo trae. La línea de tiempo también sale de los archivos de pgmq (inicio = `vt` − visibilidad, fin =
  `archived_at`).
- Capturas del Resultado completo (las 8 capas cargan; secciones de terreno, clima, inundaciones y temporadas) a
  1440/768/390 revisadas.
- Pruebas: 103 de base (1 nueva, 1 del 4.5 actualizada).

## Paso 5.5: clima histórico

- `geoclick_proc/clima_historico.py`: la celda 20 a 22 del notebook sobre el registro diario desde 1981 en el centroide:
  años con ≥ 360 días; por año total, días con lluvia (≥ 1 mm), > 10 y > 30 mm, máxima diaria y de 3 días; normal
  1991–2020 (o promedio si hay menos de 20 años); climatología mensual (media, mediana, P10, P90); Sen y Mann-Kendall;
  Gumbel diario y de 3 días (2 a 100 años); las 15 mayores lluvias separadas por más de 3 días; temperatura (normal,
  tendencia, heladas, días ≥ 30 °C, máxima). Como el notebook, la tabla anual se redondea a 1 decimal (y la de
  temperatura a 2) antes de la tendencia y de Gumbel. Sin pandas.
- **Caché por celda del modelo** (`privado.clima_celda`, migración `…002400`, funciones `clima_celda` y
  `guardar_clima_celda` solo para el worker): una consulta de un día dice la celda de Open-Meteo, que no siempre es la
  más cercana (elige por elevación: en San José de Maipo, a 0,1° del punto); si falta se bajan 1981–hoy (16.724 días,
  ~1,8 s) y si está desactualizada solo la cola, repitiendo los últimos 30 días. El worker pone su almacén en un
  `ContextVar` (`clima.ALMACEN`) alrededor de cada tarea, como los tokens; vive en `clima.py` para que la cola rápida no
  importe scipy. Ante un 429 se esperan 65 s (también en la consulta de la celda) antes de NASA POWER, sin caché.
- **Validación:**
  - **Pichiquillaipe: exacto** a los dos reportes: 45 años completos; normal 3.277 mm, mediana 3.238; 2002 con 4.134 mm
    y 1998 con 2.132; 203 días con lluvia; máxima 132,9 mm el 08-04-1990 con retorno de 26 años; −107,1 mm por
    década (p = 0,03); la tabla de periodos de retorno diaria y de 3 días completa; 10,7 °C, +0,12 °C por década,
    2,1 heladas al año, máxima 29,8 °C el 19-01-2013.
  - **San José de Maipo** (reporte de la versión anterior): la misma normal (686), mediana (666), años extremos, días
    con lluvia (82) y tendencia (−66,9 mm, p = 0,01). Su máxima del 04-07-1984 es hoy 132,4 mm en Open-Meteo (134,7 en
    el reporte, retorno de más de 100 años en ambos); la tabla de retorno se mueve 0,2 mm a lo más.
- **Producto CLIMA_HIST** (tarea `climateHistory`, registrada): `ClimateHistoryData` más el registro, años, meses,
  mayores lluvias y la temperatura completa (para el reporte PDF); `clima_diario_historico.csv` y
  `precipitacion_anual.csv`. Sin dos años completos: no disponible, con devolución (`SIN_CLIMA`).
- **Frontend:** el retorno se muestra como el notebook («más de 100 años», «menos de 2 años»,
  `formatReturnPeriod`); la temperatura es opcional en el tipo.
- **En el sitio:** una consulta Clima de 23 km² sobre Pichiquillaipe quedó completada en 6,4 s, con CLIMA_HIST igual al
  reporte (tarea: celda 0,8 s, descarga 1,8 s, cálculo 0,1 s). Otra área en la misma celda: 2,0 s, sin descarga.
  Capturas a 1440/768/390 revisadas. La celda queda guardada en la base.
- Pruebas: 3 de base (102), 7 locales de `test_clima_historico.py` y 1 del worker, 1 de `web/` (141), 2 de referencia
  con red. `procesamiento/` suma 103 (81 locales, 22 con red).

## Paso 5.4: aluviones e incendios

- `geoclick_proc/temporadas.py`: las celdas 13 y 17 del notebook con sus mismos umbrales. Por cada año del período,
  la temporada seca (enero a marzo, cortada en la fecha final); Sentinel-2 con nubes de tesela < 30 %, los 5 días
  menos nublados; reflectancia con el desfase de la línea base 04.00, solo píxeles despejados y sin nieve (SCL 2, 4,
  5, 6, 7), apilados en float16 como el notebook y mediana. Entre temporadas consecutivas (si una no tiene imágenes,
  el intervalo salta sobre ella): agua conocida (mar, ríos, JRC, cobertura 80) y NDWI > 0 fuera; **cicatriz** con
  ΔNDVI < −0,10, Δbrillo > 0,02, dominio de aluvión, fuera de zona urbana, bajo 2.500 m y manchas de 4 píxeles;
  **quema** con dNBR > 0,27, ΔNDVI < −0,10, NDVI previo ≥ 0,3, apertura morfológica y manchas de 1 ha.
- Búsquedas de las 8 temporadas y lectura de las ~40 escenas **en paralelo**. La búsqueda STAC con reintentos
  pasó a `stac.search_items` (la usan también las inundaciones).
- **Validación con los reportes** (2019-01-01 a 2026-10-15, grilla completa):
  - **Pichiquillaipe 25 y 81 km²: exactos.** Las mismas 5 escenas por temporada (fechas desde/hasta), y por
    intervalo las mismas hectáreas de cicatrices, número de manchas y hectáreas quemadas; totales 18,52/6,52 ha y
    135,92/71,64 ha (reporte: 18,5/6,5 y 135,9/71,6); el detalle de cada quema (% del área, cobertura más afectada
    con su %, elevación y pendiente medianas) igual al reporte.
  - **San José de Maipo:** las mismas temporadas y escenas. El reporte salió de una versión anterior del notebook:
    sus cicatrices se reproducen **exactas** (hectáreas y manchas en los 7 intervalos) sin la exclusión de agua
    conocida y NDWI que el notebook agregó después; sus quemas no se reproducen con ninguna combinación de las
    reglas actuales (se probaron todas: agua por partes, NDWI, NDVI mínimo, apertura, zona urbana, cota). Con el
    notebook actual: 169,2 ha de cicatrices y 73,6 ha quemadas (reporte 173,3 y 99,4). **Decisión del autor
    (01-11-2026): se mantiene el notebook actual y estas cifras quedan como hallazgo**; las del reporte, como
    referencia de la versión anterior.
- **Productos** (tarea `opticalSeasons`, registrada en el worker): ALUV e INCEN con `SeasonData` (`seasons` por
  intervalo; ALUV con `patches`), `totalHa` (unión de los intervalos, como el reporte), `composites` (escenas y
  fechas de cada temporada) e INCEN con `burns` (el detalle de cada quema). Capas «Cicatrices de aluvión o
  remoción» y «Áreas quemadas» si hay algo; `cicatrices.tif` y `quemas.tif` con una banda por intervalo (255 fuera
  del polígono). Con menos de dos temporadas con imágenes: no disponibles, con devolución (`SIN_TEMPORADAS`).
- **En el sitio:** una consulta Eventos de 80,3 km² sobre Pichiquillaipe, 2019–2026, quedó **completada en 44,5 s**
  con los 98 créditos cobrados: radar en 34,1 s y temporadas en 36,4 s, cada una en su invocación y en paralelo
  (temporadas: búsqueda 1,7 s, lectura de escenas 24,0 s, cambios 2,7 s). Sobre el polígono (un poco menor que la
  grilla) da 132,5 ha de cicatrices y 62,0 quemadas. Capas y tabla por temporada revisadas a 1440/768/390.
- Pruebas: 5 locales de las reglas (`test_temporadas.py`), 1 del worker y la de colores; 4 de referencia con red
  (los dos reportes de Pichiquillaipe exactos, San José de Maipo, y los productos sobre el polígono).
  `procesamiento/` suma 94 (74 locales, 20 con red).

## Paso 5.3: inundaciones

- `geoclick_proc/inundaciones.py`: las funciones del notebook (§6.4 y celda 7) con sus mismos umbrales
  (`parametros.py`): búsqueda Sentinel-1 RTC y órbita con más pasadas; VV en dB con mediana 3 × 3; referencia de
  verano (enero a marzo, hasta 12 pasadas); escaneo de **todas** las pasadas a 100 m (agua anómala en la llanura,
  % de terreno alto y de llanura oscurecidos, % con dato); sospecha de nieve; hasta 6 eventos separados por 10 días;
  cada evento mapeado a 20 m (agua nueva, pendiente < 5°, HAND ≤ 15 m, manchas de 5 píxeles o más).
- Lectura **en paralelo (24 hilos)**: la referencia, el escaneo y los mapas de evento. La búsqueda STAC reintenta
  hasta 3 veces (el catálogo cortó una vez la conexión a mitad de la paginación).
- **Validación con los tres reportes** (2019-01-01 a 2026-10-15, grilla completa como el notebook):

  | Área | Pasadas | Eventos | Fecha mayor del escaneo |
  |---|---|---|---|
  | Pichiquillaipe 81 km² | 316 (órbita 164) | 1: 29-05-2026, 0,315 km², 4,21 m sobre el río | 0,26 km², 6,378 % alto, 35,135 % llanura |
  | Pichiquillaipe 25 km² | 316 | ninguno | 29-05-2026 con sospecha de nieve (9,583 % alto, 17,241 % llanura) |
  | San José de Maipo | 347 (órbita 83) | ninguno | 0 km² en todas |

- **Producto INUND** (tarea `radarHistory`, registrada en `worker.TAREAS` y `worker.CALCULOS`): `FloodData`
  (`radarPasses`, eventos con fecha, km² y altura sobre el río), capa «Inundaciones por punto» (1, 2, 3 o más; solo
  si hubo eventos), `inundaciones.tif` (frecuencia, 255 fuera del polígono) y `escaneo_radar.csv` (una fila por
  pasada). Sin ríos o sin pasadas: no disponible, con devolución (`SIN_RADAR`). El módulo se importa al usarlo, para
  que scipy no alargue el arranque en frío de la cola rápida.
- **En el sitio:** una consulta Eventos de 80,3 km² sobre Pichiquillaipe pasó por la cola histórica sola. INUND
  quedó listo con lo mismo del informe (316 pasadas, 1 evento de 0,32 km² el 29-05-2026) en **35,2 s en una
  invocación** (lectura 4,0 s; hidrología 2,3; búsqueda 3,5; referencia 2,8; escaneo 16,1; eventos 4,8; capas y
  subida 0,4). La capa carga desde Storage y pinta 783 píxeles (≈ 787 celdas de 20 m). ALUV e INCEN siguen
  en cola hasta 5.4. Capturas a 1440/768/390 revisadas; se corrigió «1 detectadas» → «1 detectada».
- Pruebas: 6 locales de las reglas (`test_inundaciones.py`, con un valle sintético que tiene una inundación y una
  fecha con nieve), 3 del worker y la de colores de la leyenda; 4 de referencia con red (los tres reportes y el
  producto sobre el polígono, ~3 min). `procesamiento/` suma 84 (68 locales, 16 con red).
- Limpieza: la de pruebas reales ahora también borra los mensajes de `consultas_historicas`.

## Paso 5.2: la cola histórica

- **Solo se toma lo que se sabe calcular.** `tomar_tareas` acepta `p_tarea` (lectura condicional de pgmq,
  `message @> {"tarea": …}`). El worker histórico pide, en orden, las tareas que tiene registradas
  (`worker.historical_tasks()`: las de `HISTORICAS` con cálculo en `CALCULOS`); **el registro parte vacío** y lo
  llenan 5.3 a 5.5. Así una tarea sin cálculo no se toma, no suma intentos y no se devuelve por un motivo falso.
- **Una tarea por invocación** (`/worker/historica`, `drain_historical`), oculta 330 s: más de lo que puede
  vivir una función (300 s), para que ninguna otra invocación la tome mientras corre. Se archiva en su cola.
- **Activación** (migración `…002300`): al encolar, una llamada a `/worker/historica` por tarea histórica (y a
  `/worker/rapida` por tarea rápida); `pg_cron` barre la cola histórica cada minuto
  (`geoclick-barrido-cola-historica`). Mientras haya tareas sin cálculo, el barrido llama cada minuto y el
  worker responde enseguida sin tocar nada.
- Verificado en producción: `/worker/historica` → 200 `{"tareas":[]}`; tres trabajos de `pg_cron` activos. El
  recorrido con una tarea real se verifica con la primera que se registre.
- Pruebas: 99 de base (3 nuevas y una del 4.5 actualizada: ahora las históricas sí llaman), 60 de `procesamiento/`
  locales (3 nuevas).

## Paso 5.1: la base hidrológica

- `geoclick_proc/hidrologia.py`: la cadena de pysheds 0.5 en numpy y scipy, **con sus mismas reglas**, leídas de
  su código: relleno de depresiones por *priority-flood* desde el borde; resolución de planos de Barnes (2015)
  como la hace pysheds (solo celdas interiores pueden ser plano; **el borde de la grilla cuenta como drenaje**,
  por eso el mar plano que toca el borde drena hacia él; bordes bajos y altos y gradientes por niveles; ε = 1e-5);
  D8 por pendiente en metros con su orden de desempate (N, NE, E, SE, S, SW, W, NW); acumulación; pendiente media
  aguas arriba; HAND sobre el DEM ya inflado y **sin el borde** (`_pop_rim`: el borde ni drena ni deja pasar).
- `geoclick_proc/base_hidrologica.py`: la celda 4 del notebook: mar (`separar_mar`), ríos (`mascara_rio`, con
  respaldo de 20 píxeles), área aportante, HAND (sin ríos, sobre los cauces mayores; con ríos, los vacíos con la
  celda de río más cercana), distancia al río, quebradas (0,1 a 50 km²), zona inundable (≤ 3 km del río) y dominio
  de aluvión (quebradas + 150 m, pendiente aguas arriba ≥ 8°). DEM, cobertura y JRC se leen a la vez.
- **Validación:** pysheds se instaló solo para comparar (`uv run --with pysheds==0.5`, fuera del proyecto). En
  Pichiquillaipe 25 y 81 km² y San José de Maipo: **100 % de las celdas con la misma área aportante**, las mismas
  quebradas, la misma pendiente aguas arriba y HAND idéntico (mismas celdas con dato: 24,9 %, 21,3 % y 81,8 %).
  La primera versión (planos sin salida sin resolver) daba 12,5 km de quebradas en vez de 49,16 en la costa:
  la regla del borde era la diferencia.
- **Tabla de terreno de los reportes, exacta:** agua registrada, ríos, mar, largo de quebradas y zona urbana
  (por ejemplo, San José de Maipo: 1,47 km², 0,976 km², 0, 458,06 km y 1,57 km²).
- Tiempo de la hidrología: 0,7 s (25 km²), 2,3 s (81 km²), 4,5 s (264 km²). scipy entró al paquete; Vercel lo
  desplegó sin problemas (`/worker/health` → `procesamiento: ok`).
- Pruebas: 6 unitarias (relleno, valle, plano con salida en el borde, HAND sin el borde, hidrología, mar y
  laguna) y 3 de referencia con datos reales; `procesamiento/` suma 69 (57 locales, 12 con red).

## Paso 5.0: lo que cuesta, medido

Pichiquillaipe 81 km², 2019-01-01 a 2026-10-15 (el caso de referencia), en local y en Vercel (`gru1`, 1 vCPU), con
un endpoint temporal `/worker/medicion` que se quitó al cerrar el paso.

| Pieza | Local | Vercel |
|---|---|---|
| Búsqueda Sentinel-1 RTC (699 escenas, 3 órbitas; la 164 tiene 316 fechas) | 3,9 s | 3,4–4,3 s |
| Escaneo de las 316 fechas a 100 m, de a una (como el notebook) | 1,45 s por fecha ≈ 458 s | — |
| Escaneo de las 316 fechas a 100 m, en paralelo | 36 s (16 hilos) | **17,7 s (16 hilos), 12,9 s (32)** |
| Un mapa de evento a 20 m | 3,4 s | — |
| Una temporada óptica (5 escenas × 6 bandas a 20 m) | 5,6 s | 5,5–6,1 s |
| Hidrología propia en numpy (relleno priority-flood, D8, acumulación; 214.832 celdas) | 1,5 + 0,03 + 0,2 s | — |
| Paquete instalado en Linux | 300 MB; **412 MB con scipy** (límite 500) | — |

**Conclusiones (31-10-2026):**
- El notebook tardaba porque leía de a una fecha. En paralelo, **el radar completo (316 fechas) se lee en menos de
  20 s**: no hace falta reducirlo a ~100 pasadas, y así no se arriesga perder eventos. Se usan todas.
- **Cada tarea histórica cabe en una sola invocación** (estimado: inundaciones ~1 min con hidrología, referencia
  y mapas; aluviones e incendios ~1 min con 8 temporadas; clima ~10 s), y las tres corren en paralelo: K9 quedaría
  en un par de minutos. El trabajo en partes queda como respaldo si una tarea real se acerca a 240 s.
- La primera medición en Vercel tardó 63,7 s por el 429 del token de Sentinel-1, que no estaba compartido: la
  renovación de tokens (4.7) ahora incluye **Sentinel-1 RTC** (`sentinel1euwestrtc/sentinel1-grd-rtc`) y **JRC**
  (`ai4edataeuwest/jrcglobalwater`).
- scipy entra al paquete (filtro de mediana, manchas, distancia al río, estadística del clima): 412 MB.
