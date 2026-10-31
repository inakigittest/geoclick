-- Step 3.3: the API checks a request before asking the STAC catalog (CU-17), so an area
-- outside Chile or a period too short never costs a catalog search. The same checks run
-- again inside reservar_consulta, which is what decides.

/*
  The request's problems (CU-11), or, when there are none, what the availability check needs:
  the area's bounding box and the tasks of its quote. Never writes; service role only.
  Returns {"issues": [...], "areaKm2": n} or {"issues": [], "areaKm2": n, "bbox": [w, s, e, n], "tasks": [...]}.
*/
create function public.revisar_consulta(
  p_perfil uuid,
  p_area jsonb,
  p_desde date,
  p_hasta date,
  p_servicios text[],
  p_comparar_desde date default null,
  p_comparar_hasta date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  yo public.perfil;
  v_area extensions.geometry;
  v_km2 numeric;
  v_problemas jsonb;
begin
  select * into yo from public.perfil where id = p_perfil;
  if yo.id is null or yo.estado <> 'activa' then
    perform privado.rechazar('cuenta_inactiva', '{}', 'La cuenta no está activa.');
  end if;

  begin
    v_area := extensions.st_setsrid(extensions.st_geomfromgeojson(p_area::text), 4326);
  exception when others then
    v_area := null;
  end;
  if v_area is null or extensions.geometrytype(v_area) <> 'POLYGON' or not extensions.st_isvalid(v_area) then
    return jsonb_build_object('issues', jsonb_build_array(jsonb_build_object('code', 'area_invalida')));
  end if;
  v_km2 := round((extensions.st_area(extensions.geography(v_area)) / 1000000)::numeric, 2);

  v_problemas := privado.problemas_solicitud(yo.tipo_usuario_id, v_km2, p_desde, p_hasta, p_servicios, p_comparar_desde, p_comparar_hasta)
    || privado.problemas_area(v_area, v_km2);
  if jsonb_array_length(v_problemas) > 0 then
    return jsonb_build_object('issues', v_problemas, 'areaKm2', v_km2);
  end if;

  return jsonb_build_object(
    'issues', '[]'::jsonb,
    'areaKm2', v_km2,
    'bbox', jsonb_build_array(
      extensions.st_xmin(v_area), extensions.st_ymin(v_area), extensions.st_xmax(v_area), extensions.st_ymax(v_area)
    ),
    'tasks', (
      select jsonb_agg(linea ->> 'task')
      from jsonb_array_elements(public.cotizar(v_km2, p_desde, p_hasta, p_servicios) -> 'lines') as linea
    )
  );
end;
$$;

revoke all on function public.revisar_consulta(uuid, jsonb, date, date, text[], date, date) from public, anon, authenticated;
grant execute on function public.revisar_consulta(uuid, jsonb, date, date, text[], date, date) to service_role;
