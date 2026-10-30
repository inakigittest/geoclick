-- Step 2.2: a query reserves its credits on acceptance and, when it ends, is charged only
-- for what was delivered (P2 step 8). The API (service role) calls both: it is the one that
-- checks the STAC catalog (CU-17) before reserving and hears from the workers afterwards.

/*
  Accepts a query: checks the request, prices it, checks the monthly cap and the balance,
  and in one transaction creates the query and its products, takes the credits and writes
  the `consumo` movement. Rejections carry the frontend's codes (QueryRejectedError).
*/
create function public.reservar_consulta(
  p_perfil uuid,
  p_area jsonb,
  p_desde date,
  p_hasta date,
  p_servicios text[],
  p_comparar_desde date default null,
  p_comparar_hasta date default null
)
returns public.consulta
language plpgsql
security definer
set search_path = ''
as $$
declare
  yo public.perfil;
  v_area extensions.geometry;
  v_km2 numeric;
  v_problemas jsonb;
  v_cotizacion jsonb;
  v_total integer;
  v_consulta public.consulta;
begin
  select * into yo from public.perfil where id = p_perfil for update;
  if yo.id is null or yo.estado <> 'activa' then
    perform privado.rechazar('cuenta_inactiva', '{}', 'La cuenta no está activa.');
  end if;
  perform privado.poner_mes_al_dia(yo.id);
  select * into yo from public.perfil where id = p_perfil;

  begin
    v_area := extensions.st_setsrid(extensions.st_geomfromgeojson(p_area::text), 4326);
  exception when others then
    v_area := null;
  end;
  if v_area is null or extensions.geometrytype(v_area) <> 'POLYGON' or not extensions.st_isvalid(v_area) then
    perform privado.rechazar('solicitud_invalida', jsonb_build_object('issues', jsonb_build_array(jsonb_build_object('code', 'area_invalida'))));
  end if;
  v_km2 := round((extensions.st_area(extensions.geography(v_area)) / 1000000)::numeric, 2);

  v_problemas := privado.problemas_solicitud(yo.tipo_usuario_id, v_km2, p_desde, p_hasta, p_servicios, p_comparar_desde, p_comparar_hasta);
  if jsonb_array_length(v_problemas) > 0 then
    perform privado.rechazar('solicitud_invalida', jsonb_build_object('issues', v_problemas), 'La solicitud tiene problemas.');
  end if;

  v_cotizacion := public.cotizar(v_km2, p_desde, p_hasta, p_servicios);
  v_total := (v_cotizacion ->> 'totalCredits')::integer;

  if yo.tope_mensual is not null and yo.creditos_mes + v_total > yo.tope_mensual then
    perform privado.rechazar(
      'tope_mensual', jsonb_build_object('remainingThisMonth', greatest(0, yo.tope_mensual - yo.creditos_mes)),
      'La consulta supera tu tope mensual.'
    );
  end if;
  if v_total > yo.saldo_creditos then
    perform privado.rechazar(
      'saldo_insuficiente', jsonb_build_object('missingCredits', v_total - yo.saldo_creditos),
      'No tienes créditos suficientes.'
    );
  end if;

  insert into public.consulta (
    perfil_id, area, fecha_desde, fecha_hasta, comparar_desde, comparar_hasta, servicios,
    factor_area, cotizacion, creditos_reservados
  )
  values (
    yo.id, v_area, p_desde, p_hasta, p_comparar_desde, p_comparar_hasta, p_servicios,
    (v_cotizacion ->> 'areaFactor')::smallint, v_cotizacion, v_total
  )
  returning * into v_consulta;

  insert into public.consulta_producto (consulta_id, producto_id)
  select v_consulta.id, p.id
  from jsonb_array_elements(v_cotizacion -> 'lines') as linea
  join public.producto p on p.tarea_codigo = linea ->> 'task';

  update public.perfil
  set saldo_creditos = saldo_creditos - v_total, creditos_mes = creditos_mes + v_total
  where id = yo.id;
  insert into public.movimiento_credito (perfil_id, tipo, creditos, consulta_id)
  values (yo.id, 'consumo', -v_total, v_consulta.id);

  return v_consulta;
end;
$$;

/*
  Ends a query: each failed task gives back its credits; under the full-report discount,
  its share of the discounted total, so a refund never exceeds what was paid for it
  (web/src/domain/settlement.ts). Settling twice changes nothing.
*/
create function public.liquidar_consulta(p_consulta uuid, p_tareas_fallidas text[] default '{}')
returns public.consulta
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_consulta public.consulta;
  v_subtotal integer;
  v_total integer;
  v_lineas integer;
  v_fallidas integer;
  v_creditos_fallidos integer;
  v_devolucion integer;
begin
  select * into v_consulta from public.consulta where id = p_consulta for update;
  if v_consulta.id is null then
    perform privado.rechazar('consulta_no_existe', jsonb_build_object('query', p_consulta), 'La consulta no existe.');
  end if;
  if v_consulta.creditos_cobrados is not null then
    return v_consulta;
  end if;

  v_subtotal := (v_consulta.cotizacion ->> 'subtotalCredits')::integer;
  v_total := (v_consulta.cotizacion ->> 'totalCredits')::integer;
  select count(*), count(*) filter (where linea ->> 'task' = any (coalesce(p_tareas_fallidas, '{}'))),
    coalesce(sum((linea ->> 'credits')::integer) filter (where linea ->> 'task' = any (coalesce(p_tareas_fallidas, '{}'))), 0)
  into v_lineas, v_fallidas, v_creditos_fallidos
  from jsonb_array_elements(v_consulta.cotizacion -> 'lines') as linea;

  v_devolucion := case
    when v_creditos_fallidos = v_subtotal then v_total
    else floor(v_creditos_fallidos::numeric * v_total / v_subtotal)
  end;

  update public.consulta
  set creditos_cobrados = v_total - v_devolucion,
      estado = case when v_fallidas = 0 then 'completada' when v_fallidas = v_lineas then 'fallida' else 'parcial' end::public.estado_consulta,
      terminada_en = now(),
      tiempo_resp_ms = (extract(epoch from now() - v_consulta.creada_en) * 1000)::integer
  where id = p_consulta
  returning * into v_consulta;

  if v_devolucion > 0 then
    perform privado.poner_mes_al_dia(v_consulta.perfil_id);
    update public.perfil
    set saldo_creditos = saldo_creditos + v_devolucion, creditos_mes = greatest(0, creditos_mes - v_devolucion)
    where id = v_consulta.perfil_id;
    insert into public.movimiento_credito (perfil_id, tipo, creditos, consulta_id)
    values (v_consulta.perfil_id, 'devolucion', v_devolucion, v_consulta.id);
  end if;
  return v_consulta;
end;
$$;

revoke all on function public.reservar_consulta(uuid, jsonb, date, date, text[], date, date) from public, anon, authenticated;
revoke all on function public.liquidar_consulta(uuid, text[]) from public, anon, authenticated;
grant execute on function public.reservar_consulta(uuid, jsonb, date, date, text[], date, date) to service_role;
grant execute on function public.liquidar_consulta(uuid, text[]) to service_role;
