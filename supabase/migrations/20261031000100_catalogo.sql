-- Catalog: user types, providers, what is sold (services, tasks, products) and packages.

create table public.tipo_usuario (
  id smallint primary key,
  codigo text not null unique check (codigo in ('normal', 'avanzado')),
  area_max_km2 numeric(5, 1) not null check (area_max_km2 > 0),
  descripcion text not null
);

-- Circuit breaker per provider (Tabla 33): after 3 failures in a row it is skipped
-- until bloqueado_hasta, and the product's backup is used.
create table public.proveedor (
  id smallint generated always as identity primary key,
  nombre text not null unique,
  url_base text,
  estado public.estado_proveedor not null default 'operativo',
  fallos_seguidos smallint not null default 0 check (fallos_seguidos >= 0),
  bloqueado_hasta timestamptz
);

-- The five services of Tabla 10, as the person picks them.
create table public.servicio (
  codigo text primary key check (codigo in ('CLIMA', 'TERRENO', 'IMAGENES', 'EVENTOS', 'INFORME')),
  nombre text not null,
  descripcion text not null,
  -- Tabla 10 price at <= 25 km² and the reference period; the quote is computed from the tasks.
  creditos_catalogo integer not null check (creditos_catalogo > 0),
  orden smallint not null unique
);

-- Work the worker runs once per query even when it yields several products, so shared
-- work is never billed twice. Replaces producto.creditos of Anexo A: credits follow effort
-- per task (decision of 30-10-2026, contexto/01-frontend/creditos-y-pagos.md).
-- Codes match TaskId in web/src/domain/types.ts.
create table public.tarea (
  codigo text primary key,
  nombre text not null,
  grupo public.grupo_tarea not null,
  esfuerzo_base numeric(6, 2) not null check (esfuerzo_base > 0),
  -- Historical tasks scale with the period asked (factor de período).
  escala_con_periodo boolean not null default false
);

create table public.servicio_tarea (
  servicio_codigo text not null references public.servicio (codigo) on delete cascade,
  tarea_codigo text not null references public.tarea (codigo) on delete restrict,
  primary key (servicio_codigo, tarea_codigo)
);

create table public.producto (
  id smallint generated always as identity primary key,
  codigo text not null unique
    check (codigo in ('IMG', 'NDVI', 'DEM', 'COB', 'TEMP', 'PRECIP', 'INUND', 'ALUV', 'INCEN', 'CLIMA_HIST')),
  nombre text not null,
  unidad text,
  resolucion_m numeric(8, 1) check (resolucion_m > 0),
  tarea_codigo text not null references public.tarea (codigo) on delete restrict,
  proveedor_id smallint not null references public.proveedor (id) on delete restrict,
  respaldo_id smallint references public.proveedor (id) on delete set null,
  activo boolean not null default true,
  check (respaldo_id is distinct from proveedor_id)
);

create table public.paquete (
  id smallint generated always as identity primary key,
  -- Short code the frontend uses: x, 10x, 100x, plan-departamento...
  codigo text not null unique,
  nombre text not null unique,
  creditos integer not null check (creditos > 0),
  mensual boolean not null default false,
  precio_clp integer not null check (precio_clp > 0),
  activo boolean not null default true
);

-- Price parameters in one row, so the API, the SQL functions and the frontend's preview
-- read the same numbers (web/src/domain/pricing.ts mirrors them).
create table public.parametro_precio (
  id boolean primary key default true check (id),
  -- Above this area every task costs factor_area_doble times its effort.
  umbral_doble_km2 numeric(5, 1) not null default 25,
  factor_area_doble smallint not null default 2,
  -- Historical tasks: factor = years / anios_referencia, rounded to 2 decimals, clamped.
  anios_referencia numeric(4, 1) not null default 8,
  factor_periodo_min numeric(3, 2) not null default 0.5,
  factor_periodo_max numeric(3, 2) not null default 1.5,
  anios_historicos_min numeric(4, 1) not null default 1,
  -- The full report costs 80 instead of 110 (Tabla 10), kept as a ratio.
  informe_numerador integer not null default 80,
  informe_denominador integer not null default 110,
  -- Sentinel-2 L2A coverage of Chile starts here.
  fecha_minima date not null default '2015-07-01',
  -- An unpaid order is cancelled after this long.
  minutos_orden_pago integer not null default 15,
  -- Package bought on sign-up (P1).
  paquete_alta text not null default 'x',
  check (factor_periodo_min > 0 and factor_periodo_min <= factor_periodo_max),
  check (informe_numerador > 0 and informe_numerador <= informe_denominador)
);
