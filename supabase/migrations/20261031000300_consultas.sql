-- Queries, their products and results (the cache), reports and incidents.

create table public.consulta (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfil (id) on delete cascade,
  area extensions.geometry(Polygon, 4326) not null check (extensions.st_isvalid(area)),
  -- Measured on the ellipsoid by PostGIS: the figure that decides the cap and the price.
  area_km2 numeric(6, 2) generated always as (
    round((extensions.st_area(extensions.geography(area)) / 1000000)::numeric, 2)
  ) stored,
  fecha_desde date not null,
  fecha_hasta date not null,
  -- CU-05: an earlier window whose most recent clear scene is set against the main one.
  comparar_desde date,
  comparar_hasta date,
  -- Service codes as picked (servicio.codigo).
  servicios text[] not null check (cardinality(servicios) > 0),
  estado public.estado_consulta not null default 'pendiente',
  creada_en timestamptz not null default now(),
  terminada_en timestamptz,
  tiempo_resp_ms integer check (tiempo_resp_ms >= 0),
  factor_area smallint not null check (factor_area in (1, 2)),
  -- The quote reserved on acceptance, task by task, as the API computed it.
  cotizacion jsonb not null,
  creditos_reservados integer not null check (creditos_reservados >= 0),
  -- Set on settlement: only delivered products are charged.
  creditos_cobrados integer check (creditos_cobrados >= 0 and creditos_cobrados <= creditos_reservados),
  check (area_km2 > 0),
  check (fecha_hasta >= fecha_desde),
  check ((comparar_desde is null) = (comparar_hasta is null)),
  check (comparar_hasta is null or (comparar_hasta >= comparar_desde and comparar_hasta < fecha_hasta)),
  check (terminada_en is null or terminada_en >= creada_en)
);

create index consulta_perfil_idx on public.consulta (perfil_id, creada_en desc);
create index consulta_area_idx on public.consulta using gist (area);

alter table public.movimiento_credito
  add constraint movimiento_credito_consulta_id_fkey
  foreign key (consulta_id) references public.consulta (id) on delete set null;

-- A product computed once and reused for 30 days by any query with the same key.
create table public.resultado (
  id uuid primary key default gen_random_uuid(),
  producto_id smallint not null references public.producto (id),
  proveedor_id smallint not null references public.proveedor (id),
  -- Hash of area + product + dates.
  clave_cache text not null unique,
  -- Path in the private Storage bucket; the browser gets a signed URL.
  ruta_storage text not null,
  formato text not null check (formato in ('PNG', 'GeoTIFF', 'JSON')),
  -- Capture date, or the end of the period the data covers.
  fecha_dato date,
  creado_en timestamptz not null default now(),
  expira_en timestamptz not null default now() + interval '30 days'
);

create index resultado_expira_idx on public.resultado (expira_en);

create table public.consulta_producto (
  consulta_id uuid not null references public.consulta (id) on delete cascade,
  producto_id smallint not null references public.producto (id),
  resultado_id uuid references public.resultado (id) on delete set null,
  estado public.estado_producto not null default 'pendiente',
  mensaje_error text,
  primary key (consulta_id, producto_id),
  check (estado not in ('listo', 'desde_cache') or resultado_id is not null)
);

create index consulta_producto_resultado_idx on public.consulta_producto (resultado_id);

create table public.reporte (
  id uuid primary key default gen_random_uuid(),
  consulta_id uuid not null unique references public.consulta (id) on delete cascade,
  ruta_storage text not null,
  creado_en timestamptz not null default now(),
  expira_en timestamptz not null default now() + interval '30 days'
);

create table public.incidencia (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid references public.perfil (id) on delete set null,
  consulta_id uuid references public.consulta (id) on delete set null,
  origen public.origen_incidencia not null,
  -- Set by support when it classifies the incident.
  prioridad public.prioridad_incidencia,
  estado public.estado_incidencia not null default 'abierta',
  descripcion text not null check (length(trim(descripcion)) >= 10),
  respuesta text,
  creada_en timestamptz not null default now(),
  respondida_en timestamptz,
  cerrada_en timestamptz,
  check (origen = 'monitoreo' or perfil_id is not null)
);

create index incidencia_perfil_idx on public.incidencia (perfil_id, creada_en desc);
