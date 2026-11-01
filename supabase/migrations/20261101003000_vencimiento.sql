-- Step 6.6 (the author's choice, 01-11-2026): a query's files (maps, GeoTIFF, CSV, PDF) are kept 24 hours; its
-- figures (each product's producto.json, a few KB) for good. After 24 hours the worker deletes a result's files
-- from Storage, keeping producto.json, and marks it (archivos_borrados_en); the query keeps showing its figures.
-- The cache serves a result while its files exist, and serving it extends them 24 hours for the new query.
-- Storage files are deleted through Storage's API, not SQL, so the worker does it: pg_cron calls it when
-- something has expired.

alter table public.resultado add column archivos_borrados_en timestamptz;
alter table public.resultado alter column expira_en set default now() + interval '24 hours';
alter table public.reporte alter column expira_en set default now() + interval '24 hours';
update public.resultado set expira_en = least(expira_en, creado_en + interval '24 hours');
update public.reporte set expira_en = least(expira_en, creado_en + interval '24 hours');

comment on column public.resultado.expira_en is 'Until when its files (maps, GeoTIFF, CSV) exist; its producto.json stays.';
comment on column public.resultado.archivos_borrados_en is 'When the worker deleted its files; null while they exist.';

/*
  As in step 4.4, with the 24 hours: a new result (or one computed again) gets its files for 24 hours, and a
  result served from the cache is extended so the new query has its full 24 hours too.
*/
create or replace function public.completar_tarea(p_consulta uuid, p_tarea text, p_productos jsonb)
returns public.consulta
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_consulta public.consulta;
  v_item jsonb;
  v_producto public.producto;
  v_resultado uuid;
  v_fallidas text[];
begin
  select * into v_consulta from public.consulta where id = p_consulta for update;
  if v_consulta.id is null or v_consulta.creditos_cobrados is not null then
    -- Deleted with its account, or already settled: nothing left to record.
    return v_consulta;
  end if;

  for v_item in select * from jsonb_array_elements(p_productos) loop
    select * into v_producto from public.producto
    where codigo = v_item ->> 'producto' and tarea_codigo = p_tarea;
    if v_producto.id is null then
      perform privado.rechazar('producto_ajeno', jsonb_build_object('producto', v_item ->> 'producto', 'tarea', p_tarea));
    end if;

    v_resultado := nullif(v_item ->> 'resultado_id', '')::uuid;
    if v_item ? 'resultado' and jsonb_typeof(v_item -> 'resultado') = 'object' then
      insert into public.resultado (producto_id, proveedor_id, clave_cache, ruta_storage, formato, fecha_dato)
      select v_producto.id, pr.id, v_item -> 'resultado' ->> 'clave', v_item -> 'resultado' ->> 'ruta', 'JSON',
        nullif(v_item -> 'resultado' ->> 'fecha_dato', '')::date
      from public.proveedor pr where pr.nombre = v_item -> 'resultado' ->> 'proveedor'
      on conflict (clave_cache) do update
        set ruta_storage = excluded.ruta_storage, fecha_dato = excluded.fecha_dato, proveedor_id = excluded.proveedor_id,
            creado_en = now(), expira_en = now() + interval '24 hours', archivos_borrados_en = null
      returning id into v_resultado;
    elsif v_item ->> 'estado' = 'desde_cache' and v_resultado is not null then
      update public.resultado set expira_en = greatest(expira_en, now() + interval '24 hours')
      where id = v_resultado and archivos_borrados_en is null;
    end if;

    update public.consulta_producto
    set estado = (v_item ->> 'estado')::public.estado_producto,
        resultado_id = v_resultado,
        mensaje_error = v_item ->> 'mensaje'
    where consulta_id = p_consulta and producto_id = v_producto.id;
  end loop;

  if not exists (select 1 from public.consulta_producto where consulta_id = p_consulta and estado = 'pendiente') then
    select coalesce(array_agg(p.tarea_codigo), '{}') into v_fallidas
    from (
      select pr.tarea_codigo
      from public.consulta_producto cp join public.producto pr on pr.id = cp.producto_id
      where cp.consulta_id = p_consulta
      group by pr.tarea_codigo
      having bool_and(cp.estado = 'no_disponible')
    ) p;
    return public.liquidar_consulta(p_consulta, v_fallidas);
  end if;
  return (select c from public.consulta c where c.id = p_consulta);
end;
$$;

-- The report lasts as long as the files it is drawn from.
create or replace function public.guardar_reporte(p_consulta uuid, p_ruta text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.reporte (consulta_id, ruta_storage) values (p_consulta, p_ruta)
  on conflict (consulta_id) do update
    set ruta_storage = excluded.ruta_storage, creado_en = now(), expira_en = now() + interval '24 hours'
$$;

/* Up to p_cantidad expired results, claimed for the worker to delete their files (marked first, so the
   cache stops serving them and no other call takes them). */
create function public.tomar_resultados_vencidos(p_cantidad integer default 200)
returns table (id uuid, clave_cache text)
language sql
security definer
set search_path = ''
as $$
  update public.resultado r set archivos_borrados_en = now()
  where r.id in (
    select v.id from public.resultado v where v.expira_en <= now() and v.archivos_borrados_en is null
    order by v.expira_en limit p_cantidad for update skip locked
  )
  returning r.id, r.clave_cache
$$;

/* Up to p_cantidad expired reports, removed; the worker deletes their PDFs. */
create function public.tomar_reportes_vencidos(p_cantidad integer default 200)
returns table (ruta_storage text)
language sql
security definer
set search_path = ''
as $$
  delete from public.reporte r
  where r.id in (select v.id from public.reporte v where v.expira_en <= now() order by v.expira_en limit p_cantidad for update skip locked)
  returning r.ruta_storage
$$;

revoke all on function public.tomar_resultados_vencidos(integer) from public, anon, authenticated;
revoke all on function public.tomar_reportes_vencidos(integer) from public, anon, authenticated;
grant execute on function public.tomar_resultados_vencidos(integer) to service_role;
grant execute on function public.tomar_reportes_vencidos(integer) to service_role;

-- The clean-up endpoint sits next to the others (pg_net hangs up after 3 s, step 5.6).
create or replace function privado.llamar_worker(p_ruta text default 'rapida')
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secreto text;
begin
  if p_ruta not in ('rapida', 'tokens', 'historica', 'limpieza') then
    perform privado.rechazar('ruta_desconocida', jsonb_build_object('ruta', p_ruta));
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'geoclick_worker_url';
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'geoclick_worker_secreto';
  if v_url is null or v_secreto is null then
    return null;
  end if;
  return net.http_post(
    -- Vault holds the fast queue's URL (.../worker/rapida); the other endpoints sit next to it.
    url := regexp_replace(v_url, '/rapida$', '/' || p_ruta),
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Worker-Secret', v_secreto),
    -- Hung up after 3 s: the worker keeps running on Vercel (checked on 01-11-2026) and records its results
    -- in the database; what it did goes to its log.
    timeout_milliseconds := 3000
  );
end;
$$;

/* Calls the clean-up when a result's files or a report have expired. */
create function privado.barrer_vencidos()
returns bigint
language sql
security definer
set search_path = ''
as $$
  select privado.llamar_worker('limpieza')
  where exists (select 1 from public.resultado where expira_en <= now() and archivos_borrados_en is null)
     or exists (select 1 from public.reporte where expira_en <= now())
$$;

revoke all on function privado.barrer_vencidos() from public, anon, authenticated;

select cron.schedule('geoclick-limpieza-vencidos', '*/15 * * * *', 'select privado.barrer_vencidos()');
