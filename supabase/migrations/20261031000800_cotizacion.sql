-- Step 2.2: the quote and the request checks, the same as web/src/domain/effort.ts.
-- The frontend shows a preview; the database's quote is the one reserved.

-- A rejection the frontend maps by its code. PostgREST returns message (the code),
-- details (the data, as JSON) and hint (a sentence in Spanish).
create function privado.rechazar(codigo text, datos jsonb default '{}', texto text default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = 'P0001', message = codigo, detail = datos::text, hint = coalesce(texto, codigo);
end;
$$;

-- Credits are counted per calendar month in Chile.
create function privado.mes_actual()
returns date
language sql
stable
set search_path = ''
as $$
  select date_trunc('month', now() at time zone 'America/Santiago')::date
$$;

alter table public.perfil alter column mes_creditos set default privado.mes_actual();

-- Starts creditos_mes again when the month it counted is over.
create function privado.poner_mes_al_dia(p_perfil uuid)
returns void
language sql
set search_path = ''
as $$
  update public.perfil
  set creditos_mes = 0, mes_creditos = privado.mes_actual()
  where id = p_perfil and mes_creditos < privado.mes_actual()
$$;

-- Years covered by an inclusive date range.
create function public.anios_periodo(p_desde date, p_hasta date)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select ((p_hasta - p_desde) + 1) / 365.25
$$;

/*
  Effort per task, priced in credits (contexto/01-frontend/creditos-y-pagos.md):
    credits = ceil(base effort × area factor × period factor)
  area factor: 2 above 25 km²; period factor (historical tasks only): years / 8, to two
  decimals, between 0.5 and 1.5. The full report costs 80/110 of its tasks.
  Returns the same shape as Quote in web/src/domain/types.ts.
*/
create function public.cotizar(p_area_km2 numeric, p_desde date, p_hasta date, p_servicios text[])
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  par public.parametro_precio;
  v_anios numeric := public.anios_periodo(p_desde, p_hasta);
  v_factor_area integer;
  v_factor_periodo numeric;
  v_servicios text[];
  v_lineas jsonb := '[]';
  v_grupos jsonb := '[]';
  v_subtotal integer := 0;
  v_total integer;
  t record;
  v_fp numeric;
  v_esfuerzo numeric;
  v_creditos integer;
begin
  select * into strict par from public.parametro_precio;
  v_factor_area := case when p_area_km2 > par.umbral_doble_km2 then par.factor_area_doble else 1 end;
  v_factor_periodo := least(par.factor_periodo_max, greatest(par.factor_periodo_min, round(v_anios / par.anios_referencia, 2)));
  -- The full report replaces the rest.
  v_servicios := case when 'INFORME' = any (p_servicios) then array['INFORME'] else p_servicios end;

  -- Lines in the order the services were asked, each service's tasks in their own order;
  -- a task shared by two services is billed once, where it first appears (as tasksFor).
  for t in
    select ta.codigo, ta.nombre, ta.grupo, ta.esfuerzo_base, ta.escala_con_periodo,
      (select jsonb_agg(p.codigo order by p.id) from public.producto p where p.tarea_codigo = ta.codigo) as productos
    from public.tarea ta
    join public.servicio_tarea st on st.tarea_codigo = ta.codigo and st.servicio_codigo = any (v_servicios)
    group by ta.codigo
    order by min(array_position(v_servicios, st.servicio_codigo)), ta.orden
  loop
    v_fp := case when t.escala_con_periodo then v_factor_periodo else 1 end;
    v_esfuerzo := t.esfuerzo_base * v_factor_area * v_fp;
    v_creditos := ceil(v_esfuerzo);
    v_subtotal := v_subtotal + v_creditos;
    v_lineas := v_lineas || jsonb_build_object(
      'task', t.codigo,
      'label', t.nombre,
      'products', t.productos,
      'group', t.grupo,
      'baseEffort', t.esfuerzo_base,
      'areaFactor', v_factor_area,
      'periodFactor', v_fp,
      'effort', v_esfuerzo,
      'credits', v_creditos
    );
    if not v_grupos @> to_jsonb(t.grupo) then
      v_grupos := v_grupos || to_jsonb(t.grupo);
    end if;
  end loop;

  v_total := case
    when 'INFORME' = any (p_servicios) then ceil(v_subtotal * par.informe_numerador::numeric / par.informe_denominador)
    else v_subtotal
  end;

  return jsonb_build_object(
    'areaKm2', p_area_km2,
    'areaFactor', v_factor_area,
    'periodYears', v_anios,
    'lines', v_lineas,
    'subtotalCredits', v_subtotal,
    'bundleDiscountCredits', v_subtotal - v_total,
    'totalCredits', v_total,
    'groups', v_grupos,
    'isEstimate', false
  );
end;
$$;

/*
  What is wrong with a request, as RequestIssue in web/src/domain/effort.ts (CU-11), plus
  what only the server knows: services switched off in the catalog (CU-09). The Chile
  boundary is checked with the area (step 2.3).
*/
create function privado.problemas_solicitud(
  p_tipo_usuario smallint,
  p_area_km2 numeric,
  p_desde date,
  p_hasta date,
  p_servicios text[],
  p_comparar_desde date,
  p_comparar_hasta date
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  par public.parametro_precio;
  v_problemas jsonb := '[]';
  v_servicios text[];
  v_tareas text[];
  v_maximo numeric;
  v_limite numeric;
  v_codigo text;
begin
  select * into strict par from public.parametro_precio;

  if coalesce(cardinality(p_servicios), 0) = 0 then
    v_problemas := v_problemas || jsonb_build_object('code', 'sin_servicios');
  end if;
  foreach v_codigo in array coalesce(p_servicios, '{}') loop
    if not exists (select 1 from public.servicio s where s.codigo = v_codigo) then
      v_problemas := v_problemas || jsonb_build_object('code', 'servicio_desconocido', 'service', v_codigo);
    end if;
  end loop;

  if p_area_km2 is null or p_area_km2 <= 0 then
    v_problemas := v_problemas || jsonb_build_object('code', 'area_invalida');
  else
    select max(area_max_km2) into v_maximo from public.tipo_usuario;
    select area_max_km2 into v_limite from public.tipo_usuario where id = p_tipo_usuario;
    if p_area_km2 > v_maximo then
      v_problemas := v_problemas || jsonb_build_object('code', 'area_excede_maximo', 'limitKm2', v_maximo);
    elsif p_area_km2 > v_limite then
      v_problemas := v_problemas || jsonb_build_object('code', 'area_excede_tipo', 'limitKm2', v_limite, 'upgradeTo', 'avanzado');
    end if;
  end if;

  v_servicios := case when 'INFORME' = any (p_servicios) then array['INFORME'] else p_servicios end;
  select array_agg(distinct st.tarea_codigo) into v_tareas
  from public.servicio_tarea st where st.servicio_codigo = any (v_servicios);

  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_desde < par.fecha_minima then
    v_problemas := v_problemas || jsonb_build_object('code', 'fechas_invalidas');
  elsif exists (select 1 from public.tarea t where t.codigo = any (v_tareas) and t.escala_con_periodo)
    -- Two decimals, so "the last year" (365 days, 0.999 years) counts as one.
    and round(public.anios_periodo(p_desde, p_hasta), 2) < par.anios_historicos_min then
    v_problemas := v_problemas || jsonb_build_object('code', 'periodo_corto', 'minYears', par.anios_historicos_min);
  end if;

  if p_comparar_desde is not null or p_comparar_hasta is not null then
    if not ('opticalRecent' = any (coalesce(v_tareas, '{}'))) then
      v_problemas := v_problemas || jsonb_build_object('code', 'comparacion_sin_imagenes');
    end if;
    -- The comparison looks back: its window must end before the main period does.
    if p_comparar_desde is null or p_comparar_hasta is null or p_comparar_hasta < p_comparar_desde
      or p_hasta is null or p_comparar_hasta >= p_hasta then
      v_problemas := v_problemas || jsonb_build_object('code', 'comparacion_invalida');
    end if;
  end if;

  -- A service is offered only while every one of its products is active.
  for v_codigo in
    select distinct st.servicio_codigo
    from public.servicio_tarea st
    join public.producto p on p.tarea_codigo = st.tarea_codigo
    where st.servicio_codigo = any (coalesce(p_servicios, '{}')) and not p.activo
  loop
    v_problemas := v_problemas || jsonb_build_object('code', 'servicio_no_disponible', 'service', v_codigo);
  end loop;

  return v_problemas;
end;
$$;

-- The quote is public (the landing shows prices); the helpers are not callable from the API.
revoke all on function privado.rechazar(text, jsonb, text) from public, anon, authenticated;
revoke all on function privado.poner_mes_al_dia(uuid) from public, anon, authenticated;
revoke all on function privado.problemas_solicitud(smallint, numeric, date, date, text[], date, date) from public, anon, authenticated;
grant execute on function public.cotizar(numeric, date, date, text[]) to anon, authenticated, service_role;
grant execute on function public.anios_periodo(date, date) to anon, authenticated, service_role;
