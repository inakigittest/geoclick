-- Step 5.2: the historical queue wakes its worker up like the fast one. The worker takes only the
-- historical tasks it can compute (pgmq's conditional read), one per invocation; the others wait in
-- the queue untouched, with no attempt counted against them.

drop function public.tomar_tareas(text, integer, integer);

/*
  Up to p_cantidad tasks of a queue, hidden from other workers for p_segundos; with p_tarea, only
  that task (message @> {"tarea": p_tarea}). Their queries move from pendiente to procesando.
*/
create function public.tomar_tareas(p_cola text, p_cantidad integer default 1, p_segundos integer default 120, p_tarea text default null)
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
  for v_mensaje in
    select * from pgmq.read(p_cola, p_segundos, p_cantidad, case when p_tarea is null then '{}'::jsonb else jsonb_build_object('tarea', p_tarea) end)
  loop
    msg_id := v_mensaje.msg_id;
    intentos := v_mensaje.read_ct;
    consulta_id := (v_mensaje.message ->> 'consulta')::uuid;
    tarea_codigo := v_mensaje.message ->> 'tarea';
    update public.consulta c set estado = 'procesando' where c.id = consulta_id and c.estado = 'pendiente';
    return next;
  end loop;
end;
$$;

revoke all on function public.tomar_tareas(text, integer, integer, text) from public, anon, authenticated;
grant execute on function public.tomar_tareas(text, integer, integer, text) to service_role;

-- The historical endpoint sits next to the others.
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
  if p_ruta not in ('rapida', 'tokens', 'historica') then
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
    timeout_milliseconds := 290000
  );
end;
$$;

-- Queueing wakes a worker per task: the fast one per fast task, the historical one per historical task.
create or replace function privado.encolar_consulta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tarea record;
begin
  for v_tarea in
    select t.codigo, t.grupo
    from jsonb_array_elements(new.cotizacion -> 'lines') as linea
    join public.tarea t on t.codigo = linea ->> 'task'
    order by t.orden
  loop
    perform pgmq.send(
      case v_tarea.grupo when 'rapida' then 'consultas_rapidas' else 'consultas_historicas' end,
      jsonb_build_object('consulta', new.id, 'tarea', v_tarea.codigo)
    );
    perform privado.llamar_worker(case v_tarea.grupo when 'rapida' then 'rapida' else 'historica' end);
  end loop;
  return new;
end;
$$;

/* The historical sweep: a call when a historical task is waiting. Tasks the worker does not compute
   yet stay visible, so until then this calls every minute and the worker returns at once. */
create function privado.barrer_cola_historica()
returns bigint
language sql
security definer
set search_path = ''
as $$
  select privado.llamar_worker('historica')
  where exists (select 1 from pgmq.q_consultas_historicas where vt <= now())
$$;

revoke all on function privado.barrer_cola_historica() from public, anon, authenticated;

select cron.schedule('geoclick-barrido-cola-historica', '* * * * *', 'select privado.barrer_cola_historica()');
