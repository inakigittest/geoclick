-- Step 4.4: what the worker of the fast queue needs. Only the service role calls these: the worker
-- reaches the database through PostgREST with the secret key, and pgmq is not exposed to it.

-- Results (PNG layers, GeoTIFF, CSV and each product's JSON) live in a private bucket; the browser
-- gets signed URLs from the API (step 4.6). No storage policy: only the service role reads them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'resultados', 'resultados', false, 20 * 1024 * 1024,
  array['image/png', 'image/tiff', 'text/csv', 'application/json']
)
on conflict (id) do nothing;

/*
  Up to p_cantidad tasks of a queue, hidden from other workers for p_segundos (pgmq visibility
  timeout). If the worker dies, the message shows up again and `intentos` grows. Their queries
  move from pendiente to procesando.
*/
create function public.tomar_tareas(p_cola text, p_cantidad integer default 1, p_segundos integer default 120)
returns table (msg_id bigint, intentos integer, consulta_id uuid, tarea_codigo text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mensaje record;
begin
  if p_cola not in ('consultas_rapidas', 'consultas_historicas') then
    perform privado.rechazar('cola_desconocida', jsonb_build_object('cola', p_cola), 'La cola no existe.');
  end if;
  for v_mensaje in select * from pgmq.read(p_cola, p_segundos, p_cantidad) loop
    msg_id := v_mensaje.msg_id;
    intentos := v_mensaje.read_ct;
    consulta_id := (v_mensaje.message ->> 'consulta')::uuid;
    tarea_codigo := v_mensaje.message ->> 'tarea';
    update public.consulta c set estado = 'procesando' where c.id = consulta_id and c.estado = 'pendiente';
    return next;
  end loop;
end;
$$;

/* Done with a message: pgmq moves it to the queue's archive (a_<cola>), which keeps the history. */
create function public.archivar_tarea(p_cola text, p_msg_id bigint)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select pgmq.archive(p_cola, p_msg_id)
$$;

/*
  Records what a task delivered and, once no product of the query is pending, settles it: each
  task whose products all came out no_disponible is refunded (liquidar_consulta). The query row
  is locked first, so two tasks finishing together cannot both miss the settlement.

  p_productos: [{"producto": "DEM", "estado": "listo" | "desde_cache" | "no_disponible",
                 "resultado": {"clave", "ruta", "fecha_dato", "proveedor"}   -- new result (listo)
                 "resultado_id": uuid,                                       -- cached (desde_cache)
                 "mensaje": text}]
*/
create function public.completar_tarea(p_consulta uuid, p_tarea text, p_productos jsonb)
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
            creado_en = now(), expira_en = now() + interval '30 days'
      returning id into v_resultado;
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

/*
  Tabla 33's circuit breaker: three failures in a row open a provider's circuit for 5 minutes
  (bloqueado_hasta) and the worker skips it meanwhile; a success closes it.
*/
create function public.registrar_proveedor(p_nombre text, p_ok boolean)
returns public.proveedor
language sql
security definer
set search_path = ''
as $$
  update public.proveedor
  set fallos_seguidos = case when p_ok then 0 else least(fallos_seguidos + 1, 32000) end,
      bloqueado_hasta = case
        when p_ok then null
        when fallos_seguidos + 1 >= 3 then now() + interval '5 minutes'
        else bloqueado_hasta
      end,
      estado = case
        when p_ok then 'operativo'
        when fallos_seguidos + 1 >= 3 then 'no_disponible'
        else 'degradado'
      end::public.estado_proveedor
  where nombre = p_nombre
  returning *
$$;

revoke all on function public.tomar_tareas(text, integer, integer) from public, anon, authenticated;
revoke all on function public.archivar_tarea(text, bigint) from public, anon, authenticated;
revoke all on function public.completar_tarea(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.registrar_proveedor(text, boolean) from public, anon, authenticated;
grant execute on function public.tomar_tareas(text, integer, integer) to service_role;
grant execute on function public.archivar_tarea(text, bigint) to service_role;
grant execute on function public.completar_tarea(uuid, text, jsonb) to service_role;
grant execute on function public.registrar_proveedor(text, boolean) to service_role;
