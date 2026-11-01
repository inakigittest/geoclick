-- Step 6.4: support (the admin, the author's choice) classifies, answers and resolves incidents (P3). The
-- update policy already lets the admin write those columns; this function keeps them consistent: the
-- first answer sets respondida_en (K7 measures it), resolving needs an answer, a closed incident stays
-- closed. The person confirms the closure with confirmar_cierre_incidencia (step 2.2).

create function privado.gestionar_incidencia(
  p_incidencia uuid, p_prioridad public.prioridad_incidencia, p_respuesta text default null, p_resolver boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actual public.incidencia%rowtype;
  v_respuesta text := nullif(trim(p_respuesta), '');
begin
  if not privado.es_admin() then
    perform privado.rechazar('sin_permiso', '{}', 'Solo soporte gestiona las incidencias.');
  end if;
  select * into v_actual from public.incidencia where id = p_incidencia for update;
  if not found then
    perform privado.rechazar('incidencia_no_existe', '{}', 'No encontramos esa incidencia.');
  end if;
  if v_actual.estado = 'cerrada' then
    perform privado.rechazar('incidencia_cerrada', '{}', 'La incidencia ya está cerrada.');
  end if;
  if p_resolver and coalesce(v_respuesta, v_actual.respuesta) is null then
    perform privado.rechazar('falta_respuesta', '{}', 'Para marcarla resuelta, escribe la respuesta.');
  end if;
  update public.incidencia set
    prioridad = p_prioridad,
    respuesta = coalesce(v_respuesta, respuesta),
    respondida_en = case when v_respuesta is null then respondida_en else coalesce(respondida_en, now()) end,
    -- Classified or answered: en curso; a new answer to a resolved one reopens it.
    estado = case when p_resolver then 'resuelta' when v_respuesta is not null or estado = 'abierta' then 'en_curso' else estado end
  where id = p_incidencia;
end;
$$;

create function public.gestionar_incidencia(
  p_incidencia uuid, p_prioridad public.prioridad_incidencia, p_respuesta text default null, p_resolver boolean default false
)
returns void language sql security invoker set search_path = ''
as $$ select privado.gestionar_incidencia(p_incidencia, p_prioridad, p_respuesta, p_resolver) $$;

revoke all on function privado.gestionar_incidencia(uuid, public.prioridad_incidencia, text, boolean) from public, anon;
revoke all on function public.gestionar_incidencia(uuid, public.prioridad_incidencia, text, boolean) from public, anon;
grant execute on function privado.gestionar_incidencia(uuid, public.prioridad_incidencia, text, boolean) to authenticated;
grant execute on function public.gestionar_incidencia(uuid, public.prioridad_incidencia, text, boolean) to authenticated;
