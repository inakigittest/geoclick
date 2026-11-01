-- Step 6.2: the PDF report of a query (CU-06) is generated the first time someone asks for it and kept 30
-- days (the author's choice). The worker stores it in Storage and records it here; generating it again
-- (after it expires) replaces the row. Only the worker (service role) writes; RLS already lets each person
-- read the reports of their own queries.

create function public.guardar_reporte(p_consulta uuid, p_ruta text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.reporte (consulta_id, ruta_storage) values (p_consulta, p_ruta)
  on conflict (consulta_id) do update
    set ruta_storage = excluded.ruta_storage, creado_en = now(), expira_en = now() + interval '30 days'
$$;

revoke all on function public.guardar_reporte(uuid, text) from public, anon, authenticated;
grant execute on function public.guardar_reporte(uuid, text) to service_role;
