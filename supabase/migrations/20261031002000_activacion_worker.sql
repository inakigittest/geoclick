-- Step 4.5: Supabase wakes the worker up. Vercel functions answer requests, they do not listen to a
-- queue (contexto §3, risk 3): pg_net calls POST /worker/rapida for each fast task as it is queued,
-- and pg_cron sweeps every minute in case a call was lost. The worker's URL and shared secret live
-- in Vault, set with configurar_worker by the service role; until then nothing is called.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

/*
  One asynchronous call to the worker; pg_net sends it after the transaction commits, so a
  reservation that rolls back calls nobody. Returns the pg_net request id, or null when the worker
  is not configured yet. The timeout covers the worker's whole run (up to 240 s).
*/
create function privado.llamar_worker()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secreto text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'geoclick_worker_url';
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'geoclick_worker_secreto';
  if v_url is null or v_secreto is null then
    return null;
  end if;
  return net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Worker-Secret', v_secreto),
    timeout_milliseconds := 290000
  );
end;
$$;

/* The worker's URL and secret in Vault (created or replaced). Service role only: the secret is
   read from a file by a script and never shown (contexto/04-procesamiento/objetivo.md, 4.5). */
create function public.configurar_worker(p_url text, p_secreto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre text;
  v_valor text;
  v_id uuid;
begin
  if p_url is null or p_url !~ '^https://' or length(coalesce(p_secreto, '')) < 32 then
    perform privado.rechazar('configuracion_invalida', '{}', 'La URL debe ser https y el secreto, de 32 caracteres o más.');
  end if;
  for v_nombre, v_valor in
    select * from (values ('geoclick_worker_url', p_url), ('geoclick_worker_secreto', p_secreto)) as s (nombre, valor)
  loop
    select id into v_id from vault.secrets where name = v_nombre;
    if v_id is null then
      perform vault.create_secret(v_valor, v_nombre, 'Worker de GeoClick! (paso 4.5)');
    else
      perform vault.update_secret(v_id, v_valor);
    end if;
  end loop;
end;
$$;

-- Queueing now also wakes the worker: one call per fast task, so the tasks of a query run side by
-- side in separate invocations. Historical tasks wait for their worker (objective 5).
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
    if v_tarea.grupo = 'rapida' then
      perform privado.llamar_worker();
    end if;
  end loop;
  return new;
end;
$$;

/* The sweep: a call when a fast task is waiting (never taken, or back after its visibility timeout). */
create function privado.barrer_cola_rapida()
returns bigint
language sql
security definer
set search_path = ''
as $$
  select privado.llamar_worker()
  where exists (select 1 from pgmq.q_consultas_rapidas where vt <= now())
$$;

select cron.schedule('geoclick-barrido-cola-rapida', '* * * * *', 'select privado.barrer_cola_rapida()');

revoke all on function privado.llamar_worker() from public, anon, authenticated;
revoke all on function privado.barrer_cola_rapida() from public, anon, authenticated;
revoke all on function public.configurar_worker(text, text) from public, anon, authenticated;
grant execute on function public.configurar_worker(text, text) to service_role;
