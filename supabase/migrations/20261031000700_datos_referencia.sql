-- Reference data the platform needs to work, in every environment (not seed.sql, which only
-- runs locally). The same values as web/src/domain/pricing.ts and products.ts; a test checks
-- that the SQL quote matches the frontend's.

-- Gateway of each package: academic plans by Khipu, the student plan by Flow (ES2 report).
-- Null: by account type (people pay with Flow, organisations with Khipu).
alter table public.paquete add column pasarela public.pasarela_pago;

-- Order of a quote's lines, as TASKS in web/src/domain/pricing.ts.
alter table public.tarea add column orden smallint unique;

insert into public.tipo_usuario (id, codigo, area_max_km2, descripcion) values
  (1, 'normal', 25, 'Áreas de hasta 25 km²'),
  (2, 'avanzado', 81, 'Áreas de hasta 81 km²; sobre 25 km² cada servicio cuesta el doble');

insert into public.proveedor (nombre, url_base) values
  ('Microsoft Planetary Computer', 'https://planetarycomputer.microsoft.com/api/stac/v1'),
  ('Copernicus Data Space', 'https://catalogue.dataspace.copernicus.eu/stac'),
  ('Open-Meteo', 'https://archive-api.open-meteo.com/v1'),
  ('NASA POWER', 'https://power.larc.nasa.gov/api'),
  ('ArcGIS Location Platform', 'https://services.arcgisonline.com'),
  ('Nominatim', 'https://nominatim.openstreetmap.org');

insert into public.servicio (codigo, nombre, descripcion, creditos_catalogo, orden) values
  ('IMAGENES', 'Imágenes satelitales y NDVI', 'La imagen Sentinel-2 más reciente en color real y el NDVI, con su fecha de captura.', 30, 1),
  ('TERRENO', 'Terreno', 'Elevación, pendiente y cobertura de suelo.', 20, 2),
  ('CLIMA', 'Clima', 'Temperatura y lluvia del período, y el clima histórico: normal 1991–2020, extremos y tendencia.', 10, 3),
  ('EVENTOS', 'Eventos', 'Inundaciones, aluviones e incendios detectados por satélite en el período.', 50, 4),
  ('INFORME', 'Informe completo', 'Todo lo anterior y el reporte PDF, por menos que la suma.', 80, 5);

insert into public.tarea (codigo, nombre, grupo, esfuerzo_base, escala_con_periodo, orden) values
  ('climateSeries', 'Serie de temperatura y precipitación', 'rapida', 5, false, 1),
  ('terrain', 'Elevación, pendiente y cobertura de suelo', 'rapida', 20, false, 2),
  ('opticalRecent', 'Imagen Sentinel-2 y NDVI', 'rapida', 30, false, 3),
  ('radarHistory', 'Inundaciones (radar)', 'historica', 30, true, 4),
  ('opticalSeasons', 'Aluviones e incendios', 'historica', 20, true, 5),
  -- Always 1981 to date, whatever period is asked.
  ('climateHistory', 'Clima histórico 1981 a hoy', 'historica', 5, false, 6);

insert into public.servicio_tarea (servicio_codigo, tarea_codigo) values
  ('CLIMA', 'climateSeries'), ('CLIMA', 'climateHistory'),
  ('TERRENO', 'terrain'),
  ('IMAGENES', 'opticalRecent'),
  ('EVENTOS', 'radarHistory'), ('EVENTOS', 'opticalSeasons'),
  ('INFORME', 'climateSeries'), ('INFORME', 'terrain'), ('INFORME', 'opticalRecent'),
  ('INFORME', 'radarHistory'), ('INFORME', 'opticalSeasons'), ('INFORME', 'climateHistory');

-- Principal and backup provider of each product (Tabla 28).
insert into public.producto (codigo, nombre, unidad, resolucion_m, tarea_codigo, proveedor_id, respaldo_id)
select p.codigo, p.nombre, p.unidad, p.resolucion_m, p.tarea, principal.id, respaldo.id
from (values
  (1, 'IMG', 'Imagen satelital', 'RGB', 10, 'opticalRecent', 'Microsoft Planetary Computer', 'Copernicus Data Space'),
  (2, 'NDVI', 'NDVI', 'índice', 10, 'opticalRecent', 'Microsoft Planetary Computer', 'Copernicus Data Space'),
  (3, 'DEM', 'Elevación y pendiente', 'm', 30, 'terrain', 'Microsoft Planetary Computer', 'Copernicus Data Space'),
  (4, 'COB', 'Cobertura de suelo', 'clase', 10, 'terrain', 'Microsoft Planetary Computer', null),
  (5, 'TEMP', 'Temperatura', '°C', 9000, 'climateSeries', 'Open-Meteo', 'NASA POWER'),
  (6, 'PRECIP', 'Precipitación', 'mm', 9000, 'climateSeries', 'Open-Meteo', 'NASA POWER'),
  (7, 'CLIMA_HIST', 'Clima histórico', 'mm', 9000, 'climateHistory', 'Open-Meteo', 'NASA POWER'),
  (8, 'INUND', 'Inundaciones', 'km²', 20, 'radarHistory', 'Microsoft Planetary Computer', 'Copernicus Data Space'),
  (9, 'ALUV', 'Aluviones y remociones', 'ha', 20, 'opticalSeasons', 'Microsoft Planetary Computer', 'Copernicus Data Space'),
  (10, 'INCEN', 'Áreas quemadas', 'ha', 20, 'opticalSeasons', 'Microsoft Planetary Computer', 'Copernicus Data Space')
) as p (n, codigo, nombre, unidad, resolucion_m, tarea, principal, respaldo)
join public.proveedor principal on principal.nombre = p.principal
left join public.proveedor respaldo on respaldo.nombre = p.respaldo
-- Ids in this order: a task lists its products by id (IMG before NDVI, DEM before COB).
order by p.n;

insert into public.paquete (codigo, nombre, creditos, mensual, precio_clp, pasarela) values
  ('x', 'Paquete x', 100, false, 13000, null),
  ('10x', 'Paquete 10x', 1000, false, 130000, null),
  ('100x', 'Paquete 100x', 10000, false, 1300000, null),
  ('plan-departamento', 'Plan Departamento', 5000, true, 150000, 'khipu'),
  ('plan-laboratorio', 'Plan Laboratorio', 1000, true, 30000, 'khipu'),
  ('plan-estudiante', 'Plan Estudiante', 100, true, 2990, 'flow');

insert into public.parametro_precio default values;
