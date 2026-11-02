-- Step 7.4: GeoClick!'s own watcher (OLA-01, K2, K8), next to UptimeRobot (the author's account). Every 5 minutes
-- pg_cron asks /api/health (the API and its database) and /worker/health (the processing) through pg_net, and reads
-- the answers of the previous round: two failed checks in a row of the same one open a P1 incident of origin
-- «monitoreo», which support sees in Incidencias. Open-Meteo's estimated calls of the day over 80 % of its daily
-- limit (K8, as the statistics count them) open a P2. One open incident per cause: no repeats while it is handled.

create table privado.vigilancia (
  id bigint generated always as identity primary key,
  objetivo text not null check (objetivo in ('api', 'worker')),
  -- The pg_net request; its answer lands in net._http_response.
  solicitud bigint,
  pedida_en timestamptz not null default now(),
  -- Null until the answer is read.
  ok boolean,
  detalle text
);

create index vigilancia_objetivo_idx on privado.vigilancia (objetivo, pedida_en desc);

revoke all on privado.vigilancia from public, anon, authenticated;

create function privado.vigilar()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_objetivo text;
  v_ultimas boolean[];
  v_detalle text;
  v_llamadas integer;
  v_abiertas integer := 0;
  rutas constant jsonb := '{"api": "/api/health", "worker": "/worker/health"}';
  -- Open-Meteo's free plan: 10,000 calls a day; the alert at 80 % (web/src/domain/kpis.ts).
  limite constant integer := 10000;
begin
  -- 1. The answers of earlier rounds. A request without an answer after two minutes counts as failed.
  update privado.vigilancia v
  set ok = coalesce(r.status_code between 200 and 299, false) and not coalesce(r.timed_out, false),
      detalle = case
        when r.timed_out then 'sin respuesta a tiempo'
        when r.status_code is null then coalesce(r.error_msg, 'error de conexión')
        else 'HTTP ' || r.status_code
      end
  from net._http_response r
  where r.id = v.solicitud and v.ok is null;
  update privado.vigilancia set ok = false, detalle = 'sin respuesta'
  where ok is null and pedida_en < now() - interval '2 minutes';

  -- 2. Two failed checks in a row: a P1, unless one is already open for that check.
  foreach v_objetivo in array array['api', 'worker'] loop
    select array_agg(ok order by pedida_en desc), (array_agg(detalle order by pedida_en desc))[1]
    into v_ultimas, v_detalle
    from (select ok, detalle, pedida_en from privado.vigilancia
          where objetivo = v_objetivo and ok is not null order by pedida_en desc limit 2) ultimas;
    if cardinality(v_ultimas) = 2 and not v_ultimas[1] and not v_ultimas[2]
       and not exists (select 1 from public.incidencia
                       where origen = 'monitoreo' and estado in ('abierta', 'en_curso')
                         and descripcion like 'Monitoreo: ' || (rutas ->> v_objetivo) || '%') then
      insert into public.incidencia (origen, prioridad, descripcion)
      values ('monitoreo', 'P1', format(
        'Monitoreo: %s falló dos veces seguidas (%s). %s Último resultado: %s.',
        rutas ->> v_objetivo,
        case v_objetivo when 'api' then 'la API o su base de datos' else 'el procesamiento de consultas' end,
        case v_objetivo when 'api' then 'Las personas no pueden ingresar ni consultar.' else 'Las consultas quedan en cola sin procesarse.' end,
        v_detalle));
      v_abiertas := v_abiertas + 1;
    end if;
  end loop;

  -- 3. K8: Open-Meteo's calls of the day (UTC), one per climate task of each query, as the statistics count them.
  select count(*) into v_llamadas
  from public.consulta c
  cross join lateral (
    select distinct st.tarea_codigo from public.servicio_tarea st
    where st.servicio_codigo = any (case when 'INFORME' = any (c.servicios) then array['INFORME'] else c.servicios end)
      and st.tarea_codigo in ('climateSeries', 'climateHistory')
  ) tareas
  where c.creada_en >= date_trunc('day', now(), 'UTC');
  if v_llamadas > limite * 0.8
     and not exists (select 1 from public.incidencia
                     where origen = 'monitoreo' and descripcion like 'Monitoreo: la cuota diaria de Open-Meteo%'
                       and (estado in ('abierta', 'en_curso') or creada_en >= date_trunc('day', now(), 'UTC'))) then
    insert into public.incidencia (origen, prioridad, descripcion)
    values ('monitoreo', 'P2', format(
      'Monitoreo: la cuota diaria de Open-Meteo pasó el 80 %% (%s de %s llamadas estimadas hoy). Sobre el límite, el clima sale de NASA POWER.',
      v_llamadas, limite));
    v_abiertas := v_abiertas + 1;
  end if;

  -- 4. This round's checks, next to the worker's URL kept in Vault (.../worker/rapida). 5 s: pg_net sends its
  -- calls in batches and waits for the whole batch (step 5.6), so a slow answer must not hold the worker's calls.
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'geoclick_worker_url';
  if v_url is not null then
    insert into privado.vigilancia (objetivo, solicitud)
    select objetivo, net.http_get(url := regexp_replace(v_url, '/worker/rapida$', '') || ruta, timeout_milliseconds := 5000)
    from jsonb_each_text(rutas) as r(objetivo, ruta);
  end if;

  -- A week of checks is enough to look back on.
  delete from privado.vigilancia where pedida_en < now() - interval '7 days';
  return jsonb_build_object('incidencias', v_abiertas, 'llamadas_open_meteo', v_llamadas, 'configurado', v_url is not null);
end;
$$;

revoke all on function privado.vigilar() from public, anon, authenticated;

select cron.schedule('geoclick-vigilante', '*/5 * * * *', 'select privado.vigilar()');
