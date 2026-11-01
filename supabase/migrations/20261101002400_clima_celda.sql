-- Step 5.5: the climate history's daily record (1981 to today) per Open-Meteo model cell. Open-Meteo
-- weighs a request by its days and variables, and 45 years use most of a minute's quota: each cell is
-- downloaded once and shared by every query that falls in it (the author's choice). Only the worker
-- (service role) reads or writes.

create table privado.clima_celda (
  -- The cell's centre as Open-Meteo answers it (not the point asked for).
  latitud numeric(8, 5) not null,
  longitud numeric(8, 5) not null,
  elevacion_m real,
  fuente text not null,
  desde date not null,
  hasta date not null,
  -- {"precip_mm": [...], "temp_mean_c": [...], "temp_max_c": [...], "temp_min_c": [...]}, one value per day
  -- from `desde` to `hasta` (null where the provider has none).
  serie jsonb not null,
  actualizada_en timestamptz not null default now(),
  primary key (latitud, longitud),
  check (hasta >= desde)
);

revoke all on privado.clima_celda from public, anon, authenticated;

/* A cell's record, or nothing. */
create function public.clima_celda(p_latitud numeric, p_longitud numeric)
returns table (fuente text, desde date, hasta date, serie jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select c.fuente, c.desde, c.hasta, c.serie from privado.clima_celda c
  where c.latitud = round(p_latitud, 5) and c.longitud = round(p_longitud, 5)
$$;

/* A record a worker downloaded; a shorter one (ending earlier) does not replace a longer one. */
create function public.guardar_clima_celda(
  p_latitud numeric, p_longitud numeric, p_elevacion real, p_fuente text, p_desde date, p_hasta date, p_serie jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into privado.clima_celda (latitud, longitud, elevacion_m, fuente, desde, hasta, serie)
  values (round(p_latitud, 5), round(p_longitud, 5), p_elevacion, p_fuente, p_desde, p_hasta, p_serie)
  on conflict (latitud, longitud) do update
    set elevacion_m = excluded.elevacion_m, fuente = excluded.fuente, desde = excluded.desde, hasta = excluded.hasta,
        serie = excluded.serie, actualizada_en = now()
  where excluded.hasta >= privado.clima_celda.hasta
$$;

revoke all on function public.clima_celda(numeric, numeric) from public, anon, authenticated;
revoke all on function public.guardar_clima_celda(numeric, numeric, real, text, date, date, jsonb) from public, anon, authenticated;
grant execute on function public.clima_celda(numeric, numeric) to service_role;
grant execute on function public.guardar_clima_celda(numeric, numeric, real, text, date, date, jsonb) to service_role;
