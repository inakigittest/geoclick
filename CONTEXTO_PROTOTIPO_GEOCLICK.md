# GeoClick! — Contexto para construir el prototipo funcional (Vercel + Supabase)

Archivo de contexto para una sesión nueva de desarrollo. Resume lo que el informe ES2 (`AzúaES2.docx`) definió para el
prototipo y lo que hace el notebook de pruebas (`evaluacion_area_Pichiquillaipe_*.ipynb`). Responder en español.

Cada parte indica su origen:
- **[Informe]** decidido en el informe ES2; no cambiar sin avisar al autor, porque el informe ya se entregó con eso.
- **[Notebook]** lo que el código probado hace hoy; es la referencia del procesamiento.
- **[Propuesta]** sugerencia para implementar; se puede cambiar.

---

## 1. Qué es GeoClick! y qué debe hacer el prototipo

GeoClick! es una plataforma web para consultar información geoespacial de un área que el usuario dibuja en un mapa, sin
saber SIG. Proyecto de Título de Iñaki Azúa Contreras (Ingeniería en Informática, INACAP), una sola persona, 16 semanas,
Kanban. **[Informe]**

- **Desarrollo:** comenzó el 14-08-2026; la semana 1 va del 17 al 21-08 y la semana 16 termina el 04-12-2026. **[Informe]**
- **El prototipo es la plataforma en Vercel + Supabase.** El notebook solo sirvió para probar el método con datos reales;
  su código pasa a los workers. No llamar "prototipo" al notebook. **[Informe]**
- **Cobertura:** solo Chile continental. **[Informe]**
- **"Evaluación preliminar":** describe lo que ocurrió y las condiciones del área; no estima probabilidades futuras. **[Informe]**

**Fuera del alcance de la primera versión [Informe]:**
- Pronósticos o probabilidades de inundación, aluvión o incendio.
- Geología, suelos u obras de defensa.
- Datos para diseño de obras: el reanálisis subestima los extremos locales; para eso se usan estaciones DGA o DMC, o CR2MET.
- Áreas mayores a 81 km² o fuera de Chile continental.

### Productos [Informe, Tabla 29]

| Código (tabla `producto`) | Producto | Grupo | Dato | Meta de tiempo (percentil 95) |
|---|---|---|---|---|
| IMG | Imagen satelital reciente (color real con fecha) | Consulta rápida | Sentinel-2 L2A | ≤ 15 s hasta 25 km²; ≤ 30 s hasta 81 km² |
| NDVI | NDVI (leyenda −1 a 1) | Consulta rápida | Sentinel-2 L2A | Igual |
| DEM | Elevación y pendiente (capas y clases) | Consulta rápida | Copernicus DEM GLO-30 | Igual |
| COB | Cobertura de suelo (capa y superficie por clase) | Consulta rápida | ESA WorldCover v200 | Igual |
| TEMP / PRECIP | Temperatura y precipitación del período (serie diaria y mensual) | Consulta rápida | ERA5/ERA5-Land vía Open-Meteo | Igual |
| INUND | Inundaciones: fechas y superficie con agua anómala | Análisis histórico | Sentinel-1 RTC + JRC + DEM | ≤ 10 min hasta 81 km² |
| ALUV / INCEN | Cicatrices de aluvión o remoción y áreas quemadas por temporada, contrastadas con incendios registrados | Análisis histórico | Sentinel-2 entre temporadas secas + DEM; CONAF | ≤ 10 min |
| CLIMA_HIST | Normal 1991–2020, extremos, periodos de retorno, heladas, días cálidos y tendencia | Análisis histórico | ERA5-Land vía Open-Meteo | ≤ 10 min |
| (reporte) | PDF, GeoTIFF por capa y tablas CSV | Ambos | Resultados anteriores | Incluido en cada grupo |

- **Consulta rápida:** usa una imagen o un dato puntual y responde en segundos.
- **Análisis histórico:** recorre varios años de imágenes, se procesa en segundo plano y avisa al usuario al terminar.

---

## 2. Modelo de negocio que el prototipo debe respetar [Informe]

- **Créditos prepagados a $130.** Cada producto consultado descuenta créditos y solo se cobra lo entregado. Los créditos no
  vencen; si un servicio falla, sus créditos se devuelven; un área ya calculada se entrega desde la caché al mismo precio.
- **Creación de cuenta:** se compra el paquete x, que carga 100 créditos. Cuando se acaban, el usuario elige qué paquete
  comprar.

**Tipos de usuario (Tabla 9)**

| Tipo | Área máxima | Créditos |
|---|---|---|
| normal | 25 km² | Precio del catálogo |
| avanzado | 81 km² | Precio del catálogo hasta 25 km²; el doble entre 25 y 81 km² |

- **Organizaciones:** tienen usuarios normales y avanzados. Su `admin_org` compra paquetes para una bolsa común, asigna
  créditos y fija topes mensuales.
- **Validación del RUT:** solo se pide a las cuentas de organización (CU-14).

**Catálogo en créditos (Tabla 10)**

| Servicio | Hasta 25 km² | De 25 a 81 km² |
|---|---|---|
| Clima | 10 | 20 |
| Terreno | 20 | 40 |
| Imágenes Sentinel-2, NDVI y comparación | 30 | 60 |
| Eventos (inundaciones, aluviones, incendios) | 50 | 100 |
| Informe completo | 80 | 160 |

**Paquetes y planes**

| Paquete o plan | Créditos | Precio |
|---|---|---|
| x | 100 | $13.000 |
| 10x | 1.000 | $130.000 |
| 100x | 10.000 | $1.300.000 |
| Plan Departamento | 5.000 al mes | $150.000 |
| Plan Laboratorio | 1.000 al mes | $30.000 |
| Plan Estudiante | 100 al mes | $2.990 |

Los planes académicos son la única excepción al precio: $30 por crédito.

**Pagos:**
- Flow (tarjeta) para personas y estudiantes.
- Khipu (transferencia) para organizaciones y academia.
- Una orden sin pago en 15 minutos se anula.
- **[Propuesta]** En el prototipo, empezar con el modo de pruebas (sandbox) de Flow o con un pago simulado.

> **Decisión pendiente [Propuesta]:** el catálogo cobra por *servicio* (Clima, Terreno, …), pero la tabla `producto`
> tiene `creditos` por *producto* (IMG, NDVI, DEM…). Hay que definir cómo se reparten los créditos de cada servicio entre
> sus productos, o agregar una tabla `servicio`. Confirmarlo con el autor antes de programar el cobro.

---

## 3. Arquitectura [Informe]

**Capas (Figura 13, Tabla 42)**

| Capa | Software | Infraestructura |
|---|---|---|
| Presentación | React (Vite), Leaflet, react-leaflet, Esri Leaflet (mapas base), supabase-js | CDN de Vercel; WCAG 2.2 AA |
| Aplicación: API | FastAPI + Pydantic | Función de Vercel, 2 GB / 1 vCPU |
| Aplicación: workers | FastAPI, httpx, ReportLab | Funciones de Vercel de hasta 4 GB y 800 s; una para consulta rápida y otra para análisis histórico |
| Datos | PostgreSQL + PostGIS, pgmq (Supabase Queues), Storage, Auth, Realtime | Supabase Pro, cómputo Micro (1 GB RAM), región sa-east-1 |
| Integración | Adaptadores Python a cada proveedor, con interfaz común | Dentro de los workers |

**Regla de la corrección de la ES1:** la capa de datos no invoca a la integración; el worker orquesta ambas.

**Componentes e interfaces (Tabla 38)**

| Componente | Provee | Requiere |
|---|---|---|
| Frontend | — | IConsultaAPI, IAuth, IEventos, IAlmacén |
| API de consultas | IConsultaAPI | IAuth, IRepositorio, ICola |
| Worker | — | ICola, IRepositorio, IAlmacén, IProveedorDatos |
| Adaptadores | IProveedorDatos | — |
| Generador PDF | Reporte | — |

En Supabase, Auth provee IAuth, Postgres provee IRepositorio, Queues provee ICola, Storage provee IAlmacén y Realtime
provee IEventos.

**Regiones y límites**
- Vercel `gru1` (São Paulo) y Supabase `sa-east-1`.
- Una función de Vercel Pro dura como máximo **800 s** y cada respuesta puede pesar hasta **4,5 MB**. Por eso la API solo
  devuelve estados y URL firmadas.

**Tráfico estimado (Tabla 39)**
- El área viaja como GeoJSON (RFC 7946), con menos de 10 KB.
- Cada capa ráster de 81 km² pesa unos 0,7 MB.
- Los datos de Planetary Computer están en Europa Occidental: hay que **leer solo la porción del área desde los COG**,
  nunca descargar escenas completas.

**Otros elementos de infraestructura**
- Dominio geoclick.cl en NIC Chile; el certificado TLS lo entrega Vercel.
- Monitoreo con UptimeRobot cada 5 minutos sobre `/api/health`, que también prueba la base de datos.
- Repositorio en GitHub con Actions.
- Configuración de Vercel en `vercel.json`.
- Migraciones SQL versionadas, aplicadas solo desde CI.
- Secretos solo en variables de entorno, con un `.env.example` sin valores.

**Para la operación comercial (no para el prototipo):** se evalúa migrar todo a AWS (cómputo m7i en us-west-2, junto a
Earth Search).

### Riesgos técnicos que conviene revisar primero [Propuesta]

1. **Tamaño del paquete de las funciones Python en Vercel.** La pila geoespacial del notebook es pesada: rasterio/GDAL,
   xarray, odc-stac, scipy, pysheds, geopandas, matplotlib y reportlab. Vercel limita el tamaño de cada función
   (históricamente 250 MB descomprimida; verificar en la documentación vigente). Opciones:
   - separar workers por grupo, para que la consulta rápida no cargue pysheds, geopandas ni matplotlib;
   - quitar dependencias que no se usan;
   - si no cabe, usar el worker en AWS que ya contempla la tarea T09 ("Cola, workers (Vercel y AWS) y caché").
2. **El análisis histórico tarda 10 a 15 minutos en el notebook**, y el límite es 800 s (13,3 min). La meta del informe
   es **2 a 7,5 minutos** (KPI K9 ≤ 10 min). Cómo lograrlo:
   - dividir el análisis por producto en tareas separadas de la cola (INUND, ALUV/INCEN, CLIMA_HIST);
   - leer las escenas en paralelo;
   - guardar en caché el escaneo de radar por área.
   El tiempo depende del **número de escenas** (316 pasadas de radar en 8 años), **no del área**. Si una tarea igual se
   pasa del límite, la solución es acortar el período.
3. **Activación del worker.** Las funciones de Vercel responden a solicitudes, no escuchan la cola. Opciones:
   - la API encola en pgmq y llama al endpoint del worker sin esperar respuesta;
   - un cron de Vercel cada minuto revisa la cola para retomar tareas que quedaron atrasadas;
   - un webhook de base de datos de Supabase (`pg_net`) llama al worker cuando se inserta una consulta.
4. **Mostrar ráster en Leaflet.** Lo más simple: el worker genera un **PNG reproyectado a EPSG:4326 con sus límites**
   (ImageOverlay en Leaflet) y además el **GeoTIFF** para descarga. Los teselados XYZ se pueden dejar para después.

---

## 4. Procesos clave [Informe]

**P1 Cuenta e inicio de sesión**
1. Si tiene cuenta, inicia sesión.
2. Si no, crea una cuenta: elige tipo de cuenta (persona u organización) y tipo de usuario (normal o avanzado); si es
   organización, se valida el RUT.
3. Subproceso de cobro del paquete x: crear la orden y esperar la pasarela.
4. Si el pago se aprueba: se registra un movimiento `compra`, se cargan 100 créditos, se activa la cuenta y se envía el
   correo de bienvenida.

**P2 Uso de la plataforma (CU-04)**
1. El usuario dibuja el área y elige productos y fechas.
2. La API valida el área (CU-11): máximo según el tipo de usuario y dentro de Chile continental. Si es demasiado grande
   para un usuario normal, se le ofrece pasar a avanzado.
3. Verifica en el catálogo STAC que haya datos para esas fechas (CU-17).
4. **Recién entonces** calcula el costo: Σ créditos de cada producto × `factor_area` (1 hasta 25 km²; 2 entre 25 y 81).
5. Verifica el saldo y el tope mensual (CU-18). Si no alcanza, ofrece recargar (CU-15).
6. **Reserva los créditos**, registra la consulta, la encola y responde con su identificador.
7. El worker obtiene cada producto: primero revisa la caché y, si no está, pide al proveedor con reintento.
8. **Liquida**: cobra solo los productos entregados y libera los créditos de los no disponibles. La consulta termina
   `completada` o `parcial`.
9. El frontend recibe el cambio de estado por Realtime y muestra las capas con fecha y fuente; el usuario puede descargar
   el PDF (CU-06).

**Obtención con reintento (Tabla 33)**

| Respuesta | ¿Reintento con el mismo proveedor? | Si vuelve a fallar |
|---|---|---|
| 200 con datos | — | Guardar en Storage, registrar la caché y confirmar el cobro |
| Timeout de 8 s, 5xx o 429 | Una vez, tras 1 s | Siguiente proveedor disponible |
| 4xx distinto de 429 | No | Siguiente proveedor disponible |
| Sin proveedores | — | Producto `no_disponible`; se liberan sus créditos |

- **Circuit breaker:** `proveedor.fallos_seguidos` llega a 3, el circuito se abre por 5 minutos (`bloqueado_hasta`) y se
  omite ese proveedor mientras tanto.

**P3 Incidencias**
- Nacen de un reporte del usuario (CU-08) o de una alerta del monitoreo.
- Soporte las registra, las clasifica de P1 a P4, las resuelve y comunica el cierre; el usuario lo confirma.

**Casos de uso (CU-01 a CU-19)**
- **Cuenta:** CU-01 crear cuenta, CU-02 iniciar sesión, CU-12 tipo de cuenta y de usuario, CU-13 pagar y cargar, CU-14
  validar RUT, CU-19 administrar usuarios y créditos de la organización.
- **Consulta:** CU-03 seleccionar área, CU-04 consultar productos, CU-05 comparar períodos (misma escala y leyenda), CU-06
  descargar PDF, CU-07 ver historial, CU-11 validar área, CU-17 verificar disponibilidad, CU-18 verificar saldo.
- **Créditos:** CU-15 recargar, CU-16 ver saldo y movimientos.
- **Soporte y administración:** CU-08 reportar incidencia, CU-09 gestionar el catálogo (solo admin), CU-10 ver
  estadísticas (solo admin).

---

## 5. Modelo de datos [Informe, Anexo A] — 12 tablas en PostgreSQL + PostGIS

| Tabla | Campos | Notas |
|---|---|---|
| `tipo_usuario` | id smallint PK, codigo UQ (`normal`/`avanzado`), area_max_km2 numeric(5,1), descripcion | Valores 25 y 81 |
| `organizacion` | id uuid PK, nombre, rut UQ, saldo_creditos int (bolsa sin asignar), creada_en | |
| `perfil` | id uuid PK = FK a `auth.users`, nombre, tipo_cuenta (`persona`/`organizacion`), tipo_usuario_id FK, organizacion_id FK nulo, rol (`usuario`/`admin_org`/`admin`), saldo_creditos, tope_mensual nulo, creditos_mes, creado_en | |
| `paquete` | id, nombre UQ, creditos, mensual bool, precio_clp, activo | x, 10x, 100x y los tres planes |
| `movimiento_credito` | id uuid, perfil_id nulo, organizacion_id nulo, tipo (`compra`/`asignacion`/`consumo`/`devolucion`), creditos (+ suma, − resta), paquete_id, consulta_id, referencia_pago, creado_en | Cada cambio de saldo deja una fila **en la misma transacción** que actualiza el saldo |
| `consulta` | id uuid, perfil_id, area geometry(Polygon,4326), area_km2 numeric(6,2), fecha_desde, fecha_hasta, comparar_desde, comparar_hasta, estado (`pendiente`/`procesando`/`completada`/`parcial`/`fallida`), creada_en, terminada_en, tiempo_resp_ms, factor_area smallint (1 o 2), creditos_cobrados | `area_km2` se calcula con PostGIS (geography) |
| `producto` | id, codigo UQ, nombre, unidad, resolucion_m, creditos, proveedor_id FK, respaldo_id FK, activo | Códigos IMG, NDVI, DEM, COB, TEMP, PRECIP, INUND, ALUV, INCEN, CLIMA_HIST |
| `proveedor` | id, nombre UQ, url_base, estado (`operativo`/`degradado`/`no_disponible`), fallos_seguidos, bloqueado_hasta | Planetary Computer, Copernicus, Open-Meteo, NASA POWER, ArcGIS, Nominatim |
| `consulta_producto` | PK (consulta_id, producto_id), resultado_id FK nulo, estado (`pendiente`/`listo`/`desde_cache`/`no_disponible`), mensaje_error | |
| `resultado` | id uuid, producto_id, proveedor_id, clave_cache UQ (hash de área + producto + fechas), ruta_storage, formato (PNG/GeoTIFF/JSON), fecha_dato, creado_en, expira_en (30 días) | Funciona como caché |
| `reporte` | id, consulta_id UQ, ruta_storage, creado_en, expira_en (30 días) | |
| `incidencia` | id, perfil_id nulo, consulta_id nulo, origen (`usuario`/`monitoreo`), prioridad (P1–P4), estado (`abierta`/`en_curso`/`resuelta`/`cerrada`), descripcion, creada_en, respondida_en, cerrada_en | |

**Seguridad con RLS**
- Cada usuario solo lee sus consultas, reportes, incidencias y movimientos.
- `admin_org` ve y asigna los créditos de su organización.
- Solo `admin` modifica `tipo_usuario`, `paquete`, `producto` y `proveedor`.
- Los archivos ráster y PDF van en Supabase Storage (bucket privado, URL firmadas); la base solo guarda su ruta.

**[Propuesta]** Escribir las operaciones de saldo (reservar, liquidar, asignar, comprar) como **funciones SQL
transaccionales** (RPC). Así el saldo y su movimiento cambian juntos, sin condiciones de carrera.

---

## 6. Procesamiento: lo que hace el notebook [Notebook]

Notebook: `evaluacion_area_Pichiquillaipe_25km2.ipynb` y `_81km2.ipynb`.
- Son el mismo código. Solo cambian `NOMBRE`, `RADIO_KM` (2,5 o 4,5) y `AREA_MAX_KM2` (25 u 81).
- Fue escrito para Google Colab: monta Drive y guarda en `evaluaciones/<NOMBRE>/`.
- Si se corta, retoma desde lo que ya guardó (escaneo de radar y clima en CSV).

**Dependencias:**
```
pystac-client planetary-computer odc-stac rioxarray scipy matplotlib pysheds pandas reportlab requests geopandas
# además: numpy, xarray, shapely, pyproj, rasterio (vía rioxarray), Pillow
```

### 6.1 Entrada y grilla
- **Entradas:**
  - `LUGAR` (búsqueda en Nominatim), o `LAT`/`LON` + `RADIO_KM`, o `BBOX` (lon_min, lat_min, lon_max, lat_max);
  - `FECHA_INICIO` y `FECHA_FIN` (las pruebas usaron 2019-01-01 a 2026-10-15).
- El área es un cuadrado de lado 2 × radio. Si supera `AREA_MAX_KM2`, se reduce alrededor del centro manteniendo la
  forma. **En la plataforma el área será el polígono dibujado:** se usa su bbox para buscar datos y el polígono para
  recortar.
- **CRS de trabajo:** UTM según el centro. Zona = `int((lon+180)//6)+1`; EPSG 327xx en el hemisferio sur. Chile cruza las
  zonas 18S y 19S (Pichiquillaipe 32718, San José de Maipo 32719).
- **Grilla:** `GeoBox` de odc a `RESOLUCION = 20 m`. El escaneo de radar usa una grilla gruesa de 100 m
  (`RES_ESCANEO`).
- **Catálogo STAC:** `https://planetarycomputer.microsoft.com/api/stac/v1`.
  - El catálogo se abre **sin firmar**.
  - Cada archivo se firma justo antes de descargarlo: `planetary_computer.sign_url(url.split("?")[0])`, pasado como
    `patch_url` a `odc.stac.load`.
  - Así se evita el HTTP 403 cuando el permiso SAS vence (unos 45 minutos) durante un escaneo largo.

### 6.2 Capas estáticas (productos DEM y COB, y base de todo lo demás)
- **Elevación:** `cop-dem-glo-30`, banda `data`, interpolación bilineal.
- **Cobertura:** `esa-worldcover`, banda `map`, vecino más cercano; filtro `esa_worldcover:product_version == "2.0.0"`.
  Clases:
  - 10 bosque, 20 matorral, 30 pastizal, 40 cultivos;
  - 50 urbano, 60 suelo desnudo, 70 nieve;
  - 80 agua, 90 humedal, 95 manglar, 100 musgo.
- **Agua histórica:** `jrc-gsw`, banda `extent` (1 = agua registrada alguna vez).
- **Pendiente:** `degrees(arctan(hypot(gradient(dem, 20))))`.
- **Mar** (`separar_mar`): agua con cota ≤ 5 m, de al menos 5 km² y que toca al menos 3 km del borde del rectángulo. Un
  río que desemboca se conserva quitando solo el núcleo a más de 300 m de la orilla.
- **Ríos:** agua JRC sin el mar, en manchas de 200 píxeles o más (si no queda ninguna, 20 o más).
- **Hidrología con pysheds:**
  - fill_pits → fill_depressions → resolve_flats → flowdir → accumulation;
  - área aportante en km²;
  - pendiente media aguas arriba;
  - HAND respecto de los ríos, o de los cauces de mayor acumulación si no hay ríos;
  - TWI y curvatura.
- **Quebradas:** área aportante entre 0,1 y 50 km².
  - *Dominio de aluvión:* quebradas con un margen de 150 m, sin río ni mar y con pendiente aguas arriba ≥ 8°.
  - *Zona de inundación:* hasta 3 km de un río, sin río ni mar.
- **Tablas que genera:**
  - resumen del terreno: superficie, elevación mínima, mediana y máxima, pendiente mediana, km² sobre 25°, agua, ríos, mar,
    largo de quebradas y zona urbana;
  - clases de pendiente: 0–5, 5–15, 15–25, 25–35 y > 35°;
  - cobertura por clase.

### 6.3 Sentinel-2 (productos IMG y NDVI, y base de ALUV e INCEN)
- **Colección:** `sentinel-2-l2a`, con `eo:cloud_cover < 30`.
- **Bandas:** B02, B03, B04, B08 y B12, más SCL.
- **Reflectancia:** `(DN − 1000)/10000` si `s2:processing_baseline >= "04.00"`; si no, `DN/10000`.
- **Píxel despejado:** SCL en {2, 4, 5, 6, 7}, es decir, sin nubes, sombras ni nieve.
- **Compuesto por temporada seca:** meses 1–3 de cada año; mediana de las 5 escenas menos nubladas (`S2_MAX_ESCENAS`).
- **Índices:**
  - NDVI = (B08−B04)/(B08+B04);
  - NBR = (B08−B12)/(B08+B12);
  - brillo = media(B02, B03, B04);
  - NDWI = (B03−B08)/(B03+B08); mayor que 0 significa agua.
- **Color real:** B04/B03/B02 con estiramiento entre los percentiles 2 y 98 de los píxeles despejados.
- **En el notebook:** el fondo de los mapas es el compuesto más reciente y el NDVI es el del compuesto más antiguo,
  anterior a los eventos.
- **[Propuesta] Para la consulta rápida (IMG y NDVI):** usar la escena despejada más reciente dentro de las fechas
  pedidas, no compuestos anuales, para cumplir los 15 s.

### 6.4 Inundaciones (INUND) — Sentinel-1 RTC
- **Búsqueda:** `sentinel-1-rtc` en el período. Se elige la **órbita relativa con más pasadas**, para comparar siempre con
  la misma geometría, y las escenas se agrupan por fecha.
- **Conversión:** banda `vv` a dB (`10·log10`) con filtro de mediana 3×3 para reducir el speckle.
- **Referencia de verano:** mediana de hasta 12 pasadas de los meses 1–3. Si el período no incluye esos meses, mediana de
  todas las fechas.
- **Escaneo de todas las fechas a 100 m:** anomalía = dB < −15 y (dB − referencia) < −3. Por fecha se calcula:
  - km² de agua anómala en la llanura (HAND < 10 m y pendiente < 5°);
  - % de terreno alto oscurecido (HAND > 30 m y pendiente < 15°);
  - % de llanura oscurecida;
  - % de llanura con dato.
- **Sospecha de nieve o suelo saturado:** terreno alto oscurecido > 3 % **y** mayor que 0,3 × el % de llanura oscurecida.
  Esas fechas se descartan.
- **Elección de eventos:** fechas sin sospecha, con > 80 % de la llanura con dato y ≥ 0,1 km² de agua anómala.
  - Se ordenan por superficie y se toman hasta 6, separadas al menos 10 días.
- **Mapa de cada evento a 20 m:**
  - agua después (< −15 dB), caída > 3 dB y sin agua antes;
  - pendiente < 5°, dentro de la zona de inundación y HAND ≤ 15 m;
  - manchas de 5 píxeles o más; el evento cuenta si tiene al menos 10 píxeles.
- **Salidas:**
  - tabla de eventos (fecha, km² y altura media sobre el río);
  - historial por mes y las 15 fechas con más agua anómala;
  - capa de frecuencia (n.° de eventos por píxel).
- **Si no hay ríos ni esteros:** se omite el análisis.
- **Es el paso más lento:** recorre las cerca de 316 fechas. El escaneo se guarda en CSV y se reutiliza.

### 6.5 Aluviones e incendios (ALUV, INCEN) — Sentinel-2 entre temporadas secas consecutivas
- **Agua excluida:** mar, ríos, agua JRC, cobertura 80 y NDWI > 0 en cualquiera de los dos compuestos.
- **Cicatriz de aluvión o remoción:**
  - condiciones: ΔNDVI < −0,10, Δbrillo > 0,02, dentro del dominio de aluvión, fuera de zona urbana y bajo 2.500 m;
  - manchas de 4 píxeles o más.
- **Quema:**
  - condiciones: dNBR (antes − después) > 0,27, ΔNDVI < −0,10 y NDVI previo ≥ 0,3;
  - apertura morfológica y manchas de 1 ha o más.
- **Resolución temporal:** anual. El evento ocurrió entre las dos temporadas secas.
- **Incendios registrados, para contrastar:**
  1. **CONAF:** busca las capas FeatureServer del visor ArcGIS (item `677e0b8dc55940068a4e4672988037fc`) y consulta con un
     envelope del área, paginando de a 1.000. **Es frágil:** en la corrida de 81 km² no encontró capas. Si falla, el
     reporte lo informa y sigue.
  2. **Cicatrices de "Datos para Resiliencia":** archivo nacional en Dataverse (`doi:10.71578/XAZAKP`, servidor
     `https://datospararesiliencia.cl`, licencia CC BY 4.0). Se descarga una vez y se recorta al área.
     **[Propuesta]** En la plataforma, cargarlo una vez en PostGIS o Storage, no descargarlo por cada consulta.
  - Los registros se rasterizan; si un incendio solo trae punto de inicio, se usa un círculo con su superficie.
  - Tabla de contraste: qué % de cada quema detectada coincide con un incendio registrado.
- **Salidas:** hectáreas de cicatrices y de áreas quemadas por intervalo, cobertura más afectada y mapas.

### 6.6 Clima (TEMP, PRECIP, CLIMA_HIST)
- **Fuente principal:** Open-Meteo `https://archive-api.open-meteo.com/v1/archive`.
  - Punto central del área; `timezone=America/Santiago`.
  - `daily=precipitation_sum,rain_sum,temperature_2m_mean,temperature_2m_max,temperature_2m_min`.
  - Modelo predeterminado (ERA5/ERA5-Land): `era5_land` sin más no entregó precipitación en la prueba.
  - Registro desde 1981-01-01 hasta 6 días antes de hoy.
- **Respaldo:** NASA POWER `https://power.larc.nasa.gov/api/temporal/daily/point`.
  - `PRECTOTCORR,T2M,T2M_MAX,T2M_MIN`, `community=AG`; −999 significa sin dato.
- **Reintentos:**
  - hasta 4, ante 429 o 5xx, con espera (65 s si el límite es por minuto);
  - si el límite diario está agotado, no reintenta.
- **Cálculos:**
  - años con 360 días o más;
  - por año: total, días con lluvia (≥ 1 mm), días > 10 y > 30 mm, máxima diaria y de 3 días, % caído como nieve;
  - normal 1991–2020 (si hay 20 años o más) y anomalía;
  - climatología mensual (media, mediana, P10, P90);
  - tendencia: pendiente de Sen y prueba de Mann-Kendall (`stats.theilslopes` y `stats.kendalltau`);
  - Gumbel (`stats.gumbel_r.fit`) para periodos de retorno de 2 a 100 años; sobre 100 se informa "> 100";
  - las 15 mayores lluvias, separadas al menos 3 días;
  - lluvia asociada a cada evento: los 7 días previos a una inundación, o la ventana entre temporadas para aluviones e
    incendios;
  - temperatura: media, máxima y mínima, días ≥ 30 °C, heladas (mínima ≤ 0 °C) y tendencia.
- **Consulta rápida (TEMP y PRECIP):** solo la serie diaria y mensual del período pedido. CLIMA_HIST es el análisis
  completo.

### 6.7 Reporte y archivos
- **PDF con ReportLab:**
  - fuente DejaVu, que trae tildes y ñ;
  - secciones: resumen, terreno, inundaciones, aluviones e incendios, precipitaciones, temperatura, limitaciones,
    referencias y lista de archivos.
- **GeoTIFF (deflate, CRS UTM):**
  - elevacion, pendiente, cobertura, rios_y_mar, area_aportante_km2;
  - inundaciones_n_eventos, cicatrices_aluvion, areas_quemadas, incendios_conaf.
- **CSV en `tablas/`:**
  - terreno_resumen, pendiente_clases, cobertura;
  - eventos_inundacion, historial_por_mes, historial_top15, escaneo_historico_*;
  - eventos_aluvion_incendio, incendios, incendios_conaf, incendios_contraste, s2_temporadas;
  - precipitacion_* y temperatura_*.
- Además arma un ZIP con todo.

**Limitaciones que el reporte debe declarar:**
- La nieve húmeda y el suelo saturado pueden parecer agua en el radar.
- Loteos, caminos o canteras pueden parecer cicatrices.
- La cosecha forestal puede parecer quema.
- El mar, los estuarios y las planicies de marea se excluyen.
- El reanálisis tiene celdas de 10 a 25 km.
- Los periodos de retorno con menos de 30 años de registro son extrapolaciones.

### 6.8 [Propuesta] Cómo pasar el notebook a la plataforma
Convertir el notebook en un paquete Python sin estado global, con funciones que reciben el área (GeoJSON), las fechas y
los parámetros:

```
procesamiento/
  area.py       # validar polígono, bbox, km² (o PostGIS), CRS UTM, grilla
  stac.py       # catálogo, firma de URL, carga estática, carga S1/S2 (de crear_grilla, cargar_estatico, cargar_s1_db, cargar_s2)
  terreno.py    # DEM, pendiente, cobertura, JRC, mar, ríos, hidrología (pysheds)
  radar.py      # historial S1, referencia, escaneo, eventos, mapas
  optico.py     # compuestos S2, NDVI/NBR, cicatrices, quemas
  incendios.py  # CONAF y cicatrices registradas
  clima.py      # Open-Meteo, NASA POWER, estadísticas
  salidas.py    # PNG para Leaflet (EPSG:4326 + bounds), GeoTIFF, CSV/JSON
  reporte.py    # PDF con ReportLab
  parametros.py # los umbrales de la sección 7, en un solo lugar
```

- Los adaptadores (Planetary Computer, Copernicus Data Space, Open-Meteo, NASA POWER, ArcGIS, Nominatim) implementan
  `IProveedorDatos`: `obtener(area, producto, fechas)`.
- Cada adaptador aplica la regla de reintento y el circuit breaker.
- Antes de cambiar cualquier algoritmo, comprobar que el paquete reproduce los resultados de la sección 8 con las mismas
  entradas.

---

## 7. Parámetros del notebook (valores probados) [Notebook]

| Parámetro | Valor | Uso |
|---|---|---|
| RESOLUCION | 20 m | Grilla de trabajo |
| RES_ESCANEO | 100 m | Escaneo rápido de radar |
| MESES_SECOS / MESES_REFERENCIA | [1, 2, 3] | Temporada seca (óptico) y referencia del radar |
| N_EVENTOS / SEPARACION_MIN_DIAS | 6 / 10 | Eventos de inundación |
| MAX_ESCENAS_REFERENCIA | 12 | Referencia de verano del radar |
| AREA_MIN_EVENTO_KM2 | 0,1 | Mínimo para considerar un evento |
| UMBRAL_AGUA_DB / UMBRAL_CAMBIO_DB | −15 / −3 dB | Agua y caída respecto de la referencia |
| PENDIENTE_MAX_GRADOS | 5° | Llanura inundable |
| HAND_LLANURA_M / HAND_MAX_ETIQUETA_M | 10 / 15 m | Altura sobre el río |
| DIST_MAX_RIO_M | 3.000 m | Zona de inundación |
| UMBRAL_NIEVE_PCT / RELACION_NIEVE | 3 % / 0,3 | Descartar nieve o suelo saturado |
| S2_NUBES_MAX / S2_MAX_ESCENAS | 30 % / 5 | Compuestos ópticos |
| A_MIN_KM2 / A_MAX_KM2 | 0,1 / 50 km² | Quebradas |
| BUFFER_M / PEND_ARRIBA_MIN_GRADOS | 150 m / 8° | Dominio de aluvión |
| UMBRAL_DNDVI / UMBRAL_DBRILLO / MIN_PIX_CICATRIZ | −0,10 / 0,02 / 4 | Cicatrices |
| ELEV_MAX_CICATRIZ_M | 2.500 m | Cicatrices |
| UMBRAL_DNBR / NDVI_MIN_QUEMA / MIN_HA_QUEMA | 0,27 / 0,3 / 1 ha | Quemas |
| PRECIP_DESDE / ANIOS_NORMAL | 1981-01-01 / 1991–2020 | Clima |
| UMBRAL_DIA_LLUVIA_MM / UMBRAL_DIA_CALIDO | 1 mm / 30 °C | Clima |
| PERIODOS_RETORNO | 2, 5, 10, 25, 50, 100 | Gumbel |

---

## 8. Resultados de referencia (para validar el código migrado) [Informe, Tablas 30 y 31; reportes PDF]

**Pichiquillaipe (Región de Los Lagos, costa)**
- Centro: `LAT -41.540799`, `LON -72.762291`.
- Período: 2019-01-01 a 2026-10-15.
- EPSG:32718.

| Indicador | 25 km² (radio 2,5) | 81 km² (radio 4,5) | 271 km² |
|---|---|---|---|
| Superficie analizada | 26,5 km² | 85,9 km² | 271,3 km² |
| Elevación | 0 a 184 m | 0 a 641 m | 0 a 767 m (mediana 4 m) |
| Pasadas de radar | 316 | 316 | 318 |
| Inundaciones | ninguna | 1 (0,32 km² el 29-05-2026) | 6 (máx. 0,51 km² el 28-06-2020) |
| Cicatrices de aluvión o remoción | 18,5 ha | 135,9 ha | 273,3 ha |
| Áreas quemadas | 6,5 ha | 71,6 ha | 203,2 ha (98 % en bosque) |
| Precipitación y temperatura medias | 3.277 mm; 10,7 °C | igual | igual (punto central) |
| Páginas del reporte | 17 | 18 | 19 |
| Tiempo | 10 a 15 min | 10 a 15 min | cerca de 15 min |

- **Clima de Pichiquillaipe:**
  - máxima diaria 133 mm (08-04-1990), con periodo de retorno de 26 años;
  - tendencia de la lluvia: −107 mm por década (Mann-Kendall p = 0,03);
  - temperatura: +0,12 °C por década; 2,1 heladas al año.
- **Incendios registrados:** la base de cicatrices dio 0 incendios en el área. El visor CONAF no estuvo disponible.
- **San José de Maipo** (Región Metropolitana, cordillera; 264,1 km²; EPSG:32719):
  - elevación de 802 a 2.838 m (mediana 1.683 m); pendiente mediana 26,7°;
  - 0 inundaciones en 347 pasadas;
  - 173,3 ha de cicatrices y 99,4 ha quemadas;
  - 686 mm al año; tiempo de 5 a 15 min.

**Hallazgos de las pruebas [Informe]**
- Todas las colecciones se leen sin cuenta, firmando las URL.
- Hay que leer solo la porción del área desde los COG.
- La zona UTM depende del centro del área.
- El mar se separa de los ríos.
- La capa de CONAF puede faltar y el reporte debe seguir.
- Una capa de elevación de 264 km² pesó 2,2 MB y una imagen Sentinel-2, 2,8 MB; con 81 km² se esperan unos 0,7 MB por capa.

---

## 9. Límites de proveedores y cuotas [Informe, Tabla 45]

| Proveedor | Plan del prototipo | Límites que importan | Medida de GeoClick! |
|---|---|---|---|
| Vercel | Pro | Funciones de hasta 800 s, máximo 4 GB y respuestas de hasta 4,5 MB. Su SLA (99,99 %) es solo del plan Enterprise | Monitoreo e Instant Rollback |
| Supabase | Pro (Micro) | 8 GB de base y 100 GB de almacenamiento incluidos. SLA solo Enterprise | Respaldo diario y exportación semanal; si la CPU pasa del 70 % por una semana, subir a Small |
| Planetary Computer | Gratuito, sin cuenta | Sin SLA; datos en Europa Occidental | Lectura parcial de COG, caché y respaldo en Copernicus Data Space |
| Copernicus Data Space | Cuenta gratuita (OAuth 2.0) | 10.000 unidades de procesamiento y 10.000 solicitudes al mes; 300 por minuto | Solo como respaldo |
| Open-Meteo | Gratuito, no comercial | 600 por minuto, 5.000 por hora, 10.000 por día | Respaldo NASA POWER; alerta al 80 % (K8); plan pagado (US$99) en la operación comercial |
| NASA POWER | Público | Sin límite publicado | Respaldo de clima |
| Nominatim | Público | 1 solicitud por segundo, User-Agent propio, caché obligatoria | Caché de búsquedas; también se puede ingresar coordenadas |
| ArcGIS Location Platform | Nivel gratuito | Se detiene al superar el nivel gratuito | Mapas base y elevación puntual |
| Flow / Khipu | Comercio | 2,98 % + IVA / 0,69 % + IVA | Los créditos se cargan solo con el pago confirmado |

---

## 10. Criterios de aceptación [Informe]

**KPI (Tablas 43 y 44)**

| KPI | Meta | Cómo se mide |
|---|---|---|
| K1 Consulta rápida | Percentil 95 ≤ 15 s (25 km²) y ≤ 30 s (81 km²) | `consulta.tiempo_resp_ms` |
| K2 Disponibilidad | ≥ 99 % mensual | UptimeRobot |
| K3 Consultas completas | ≥ 95 % | `consulta.estado` |
| K4 Aciertos de caché | ≥ 20 % | `consulta_producto` con estado `desde_cache` |
| K5 Primera consulta de un usuario nuevo | ≤ 2 min y ≤ 4 pasos | Prueba beta |
| K6 Usabilidad | SUS ≥ 68 | Cuestionario SUS en la beta |
| K7 Primera respuesta a incidencias | ≥ 90 % en ≤ 24 h hábiles | Tabla `incidencia` |
| K8 Cuotas externas | Open-Meteo ≤ 80 % de 10.000 al día; Nominatim ≤ 1 por segundo | Registros del worker |
| K9 Análisis histórico | Percentil 95 ≤ 10 min | `consulta.tiempo_resp_ms` |

**OLA-01 (servicio de consulta)**
- Disponibilidad de 99 % mensual. Se considera caído si el health check falla 2 veces seguidas o si más del 50 % de las
  respuestas son 5xx durante 5 minutos.
- Al menos 20 consultas simultáneas.
- RTO 4 horas y RPO 24 horas.
- Mantenimiento: domingo de 02:00 a 06:00, máximo 4 horas al mes.

**Casos de prueba (Tabla 53)**

| ID | Caso | Resultado esperado |
|---|---|---|
| CP-01 | Registro válido | Cuenta creada y correo enviado |
| CP-02 | Contraseña incorrecta | Error y sin token |
| CP-03 | Polígono de 3 km² en Chile | Consulta `pendiente` |
| CP-04 | Usuario normal con 30 km² | Rechazo y oferta de pasar a avanzado |
| CP-05 | Polígono fuera de Chile | Rechazo |
| CP-06 | Imagen de un área válida | Capa con fecha de captura y fuente |
| CP-07 | NDVI | Leyenda de −1 a 1 y fecha |
| CP-08 | Open-Meteo caído (simulado) | Datos de NASA POWER, indicando la fuente |
| CP-09 | Comparar dos períodos | Misma escala y leyenda |
| CP-10 | Descargar el PDF | Incluye área, productos, fuentes y fecha |
| CP-11 | Usuario sin rol admin modifica el catálogo | Rechazo |
| CP-12 | 20 consultas rápidas simultáneas de 25 km² | Percentil 95 ≤ 15 s |
| CP-13 | Usuario A pide una consulta de B | Rechazo por RLS |
| CP-14 | Análisis histórico de 81 km², 2019–2026 | ≤ 10 min y ninguna función pasa de 800 s |
| CP-15 | Usuario avanzado consulta Terreno en 60 km² | Cobra 40 créditos |
| CP-16 | `admin_org` asigna 300 créditos con tope de 200 al mes | Bolsa −300 y usuario +300; al llegar a 200 en el mes, se bloquea |

**Herramientas de prueba:**
- Unitarias: pytest (backend) y Vitest (frontend); cobertura del backend ≥ 70 %.
- Interfaz y humo: Playwright.
- Carga: k6 (20 usuarios virtuales por 10 minutos).
- Seguridad: OWASP ZAP y pruebas de RLS.
- Regresión: GitHub Actions.

---

## 11. Cronograma del prototipo [Informe, Tabla 61]

| Tarea | Semana | Fechas |
|---|---|---|
| T06 Supabase y CI/CD en Vercel | 5 | 14–18 sep |
| T07 Autenticación y perfiles | 6 | 21–25 sep |
| T08 Mapa, selección y validación de área | 7 | 28 sep–2 oct |
| T09 Cola, workers (Vercel y AWS) y caché | 8 | 5–9 oct |
| T10 Imágenes satelitales y DEM | 9 | 12–16 oct |
| T11 NDVI y clima | 10 | 19–23 oct |
| T12 Comparación de períodos | 11 | 26–30 oct |
| T13 Reportes PDF y panel de administración | 12 | 2–6 nov |
| T14 Pruebas unitarias y de integración | 6–12 | continuas |
| T15 QA: sistema, carga y seguridad | 13 | 9–13 nov |
| T16 Beta con 5 a 8 usuarios | 14 | 16–20 nov |
| T17 Paso a producción | 15 | 23–27 nov |
| T18 Documentación y cierre | 16 | 30 nov–4 dic |

- Todas las tareas de desarrollo son críticas, porque las hace una sola persona.
- Si hay atraso, se recorta primero **HU-10** (estadísticas de administración) y luego **HU-07** (comparación de períodos).

### [Propuesta] Orden de construcción sugerido
1. Repositorio, `vercel.json` y proyecto Supabase con las migraciones de la sección 5, RLS y datos semilla (tipos de
   usuario, paquetes, productos y proveedores).
2. Auth y perfil; flujo de registro con pago simulado que carga 100 créditos; funciones SQL de saldo.
3. Frontend: mapa Leaflet con dibujo de polígono, cálculo de km², validación (Chile continental y tope por tipo) y
   catálogo de productos con su costo.
4. API (`POST /consultas`): valida, verifica disponibilidad en STAC, calcula el costo, reserva y encola.
   Además `GET /consultas/{id}` y `GET /api/health`.
5. Worker de consulta rápida (DEM, COB, IMG, NDVI, TEMP, PRECIP): caché, reintento, PNG + GeoTIFF en Storage,
   liquidación. Medir K1.
6. Realtime en el frontend: estado de la consulta y capas con fecha y fuente.
7. Worker de análisis histórico **por producto** (INUND, ALUV/INCEN, CLIMA_HIST), con caché del escaneo de radar.
   Medir K9 con Pichiquillaipe 81 km² y comparar con la sección 8.
8. Reporte PDF, historial, saldo y movimientos, comparación de períodos, panel admin e incidencias.
9. Pruebas CP-01 a CP-16 y monitoreo.

**Estructura de repositorio sugerida:**
```
geoclick/
  web/                 # React + Vite + Leaflet + supabase-js
  api/                 # FastAPI para Vercel (index.py, consultas, health, workers)
  procesamiento/       # paquete Python extraído del notebook (sección 6.8)
  supabase/migrations/ # SQL: tablas, RLS, funciones de saldo, pgmq
  tests/               # pytest, Vitest, Playwright, k6
  docs/                # manual de operación
  vercel.json  .env.example
```

---

## 12. Archivos de esta carpeta

| Archivo | Contenido |
|---|---|
| `AzúaES2.docx` | Informe ES2 completo (versión v27): arquitectura, BPMN, casos de uso, modelo de datos (Anexo A), KPI, SLA/OLA, pruebas, plan de implementación, cronograma y evaluación financiera |
| `evaluacion_area_Pichiquillaipe_25km2.ipynb` | Notebook de procesamiento (radio 2,5 km, tope 25 km²) |
| `evaluacion_area_Pichiquillaipe_81km2.ipynb` | El mismo notebook (radio 4,5 km, tope 81 km²) |
| `reporte_Pichiquillaipe_25_km2.pdf` | Salida real de 17 páginas: referencia de formato y de cifras |
| `reporte_Pichiquillaipe_81_km2.pdf` | Salida real de 18 páginas |

En la carpeta del proyecto de informes (`../ES2/`) también están:
- `reporte_Pichiquillaipe-1.pdf` (271 km², la versión más completa);
- `../reporte_San_José_de_Maipo-3.pdf`;
- `GeoClick_ES2_presentacion.pptx`.

---

## 13. Pendientes y cosas por confirmar con el autor

- Cómo se reparten los créditos de cada servicio entre sus productos (sección 2).
- Si la pasarela real (Flow o Khipu) entra en el prototipo o se simula.
- Si el análisis histórico corre en Vercel o en un worker en AWS: depende del tamaño del paquete y del tiempo (sección 3).
- La URL de la capa de CONAF (`CONAF_URL_CAPA`): la búsqueda automática en el visor falló en la prueba de 81 km².
- El estado real del desarrollo. Según el cronograma, al 30-10-2026 (semana 11) deberían estar listas las tareas T06 a
  T11; preguntar qué existe antes de empezar.
