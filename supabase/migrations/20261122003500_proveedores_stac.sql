-- Step 9.3: STAC catalogs as backup providers of the recent image and NDVI.
--
-- The providers of the seed have their own adapter in the worker (tipo 'integrado'). A 'stac' provider is any
-- STAC API with Sentinel-2 L2A that the admin adds from Catálogo: the API tries it first (it answers, has scenes over
-- Chile and readable files) and stores which asset of its items holds each band the worker reads. Chosen as the
-- backup (producto.respaldo_id) of IMG and NDVI, the worker reads from it when Planetary Computer fails or its
-- circuit is open (Tabla 33).

alter table public.proveedor
  add column tipo text not null default 'integrado' check (tipo in ('integrado', 'stac')),
  add column coleccion text,
  -- The worker's band -> the asset key in this catalog's items, e.g. {"B04": "red", "SCL": "scl"}.
  add column bandas jsonb,
  add column probado_en timestamptz,
  add column creado_en timestamptz not null default now(),
  add constraint proveedor_stac_completo check (
    tipo = 'integrado'
    or (
      url_base is not null and coleccion is not null and bandas is not null
      and url_base ~ '^https://[^/@\s]+(/\S*)?$'
      and coleccion ~ '^[A-Za-z0-9._-]{1,100}$'
      and jsonb_typeof(bandas) = 'object'
      and bandas ?& array['B02', 'B03', 'B04', 'B08', 'SCL']
      and probado_en is not null
    )
  ),
  add constraint proveedor_nombre_corto check (char_length(btrim(nombre)) between 2 and 60);

comment on column public.proveedor.tipo is
  'integrado: the worker has its own adapter; stac: a Sentinel-2 L2A STAC API added from Catálogo (step 9.3).';

-- A STAC provider only knows Sentinel-2: it can back up the products of the recent image, and be no principal.
create function privado.respaldo_stac_valido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.proveedor where id = new.proveedor_id and tipo = 'stac') then
    perform privado.rechazar('proveedor_stac', jsonb_build_object('producto', new.codigo),
      'Un proveedor STAC solo puede ser respaldo, no el proveedor principal.');
  end if;
  if new.tarea_codigo <> 'opticalRecent'
     and exists (select 1 from public.proveedor where id = new.respaldo_id and tipo = 'stac') then
    perform privado.rechazar('proveedor_stac', jsonb_build_object('producto', new.codigo),
      'Un proveedor STAC solo sirve de respaldo para la imagen satelital y el NDVI.');
  end if;
  return new;
end;
$$;

create trigger respaldo_stac_valido
before insert or update of proveedor_id, respaldo_id, tarea_codigo on public.producto
for each row execute function privado.respaldo_stac_valido();
