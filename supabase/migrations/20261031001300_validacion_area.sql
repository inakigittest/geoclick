-- Step 2.3: the area must lie in continental Chile and take in some land (CP-05), the same
-- rules as validateArea in web/src/domain/areaValidation.ts, now with PostGIS on the ellipsoid.

/*
  fuera_de_chile: more than 1 % of the area lies outside the allowed region (land plus the
  12 nmi sea, without the neighbouring countries). The boundary is simplified to about 400 m,
  so an area drawn right on the Andes border may show a sliver outside it; up to 1 % is
  tolerated (OUTSIDE_TOLERANCE_SHARE in the frontend).
  sin_tierra: inside the allowed region but only sea.
*/
create function privado.problemas_area(p_area extensions.geometry, p_area_km2 numeric)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_fuera_km2 numeric;
begin
  select round((
    p_area_km2 - coalesce(extensions.st_area(extensions.geography(extensions.st_intersection(p_area, l.geom))), 0) / 1000000
  )::numeric, 2)
  into v_fuera_km2
  from privado.limite_chile l where l.nombre = 'permitida';

  if v_fuera_km2 > p_area_km2 * 0.01 then
    return jsonb_build_array(jsonb_build_object('code', 'fuera_de_chile', 'outsideKm2', v_fuera_km2));
  end if;
  if not exists (
    select 1 from privado.limite_chile l where l.nombre = 'tierra' and extensions.st_intersects(p_area, l.geom)
  ) then
    return jsonb_build_array(jsonb_build_object('code', 'sin_tierra'));
  end if;
  return '[]';
end;
$$;

revoke all on function privado.problemas_area(extensions.geometry, numeric) from public, anon, authenticated;

create or replace function public.reservar_consulta(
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

  v_problemas := privado.problemas_solicitud(yo.tipo_usuario_id, v_km2, p_desde, p_hasta, p_servicios, p_comparar_desde, p_comparar_hasta)
    || privado.problemas_area(v_area, v_km2);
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
