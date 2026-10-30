-- Step 2.1: who reads and writes what through the API (Anexo A, "Seguridad con RLS").
--   anon            reads the public catalog (the landing shows prices).
--   usuario         reads their own rows; changes only their name; reports and closes incidents.
--   admin_org       also reads their organisation, its members and the pool's ledger.
--   admin           reads everything and edits the catalog.
-- Balances change only through the functions of step 2.2, never by a direct write.

-- Helpers in a schema the API does not expose. Security definer so they read perfil
-- without going through its own policies (which would recurse).
create schema if not exists privado;
grant usage on schema privado to anon, authenticated;

create function privado.rol_actual()
returns public.rol
language sql
stable
security definer
set search_path = ''
as $$
  select rol from public.perfil where id = (select auth.uid())
$$;

create function privado.organizacion_actual()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select organizacion_id from public.perfil where id = (select auth.uid())
$$;

create function privado.es_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select privado.rol_actual()) = 'admin', false)
$$;

-- The admin of the organisation `org`, and only of that one.
create function privado.administra(org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select privado.rol_actual()) = 'admin_org' and org = (select privado.organizacion_actual()), false)
$$;

revoke execute on all functions in schema privado from public;
grant execute on all functions in schema privado to anon, authenticated;

-- Catalog -------------------------------------------------------------------

create policy "catalogo publico" on public.tipo_usuario for select to anon, authenticated using (true);
create policy "catalogo publico" on public.servicio for select to anon, authenticated using (true);
create policy "catalogo publico" on public.tarea for select to anon, authenticated using (true);
create policy "catalogo publico" on public.servicio_tarea for select to anon, authenticated using (true);
create policy "catalogo publico" on public.parametro_precio for select to anon, authenticated using (true);
-- Inactive products stay visible so Nueva consulta can tell which services are off.
create policy "catalogo publico" on public.producto for select to anon, authenticated using (true);
create policy "paquetes activos" on public.paquete for select to anon, authenticated
  using (activo or (select privado.es_admin()));
-- Provider health is operational data: only the admin's catalog screen shows it.
create policy "solo admin" on public.proveedor for select to authenticated using ((select privado.es_admin()));

-- Only the admin edits the catalog.
create policy "admin edita" on public.tipo_usuario for all to authenticated
  using ((select privado.es_admin())) with check ((select privado.es_admin()));
create policy "admin edita" on public.servicio for all to authenticated
  using ((select privado.es_admin())) with check ((select privado.es_admin()));
create policy "admin edita" on public.tarea for all to authenticated
  using ((select privado.es_admin())) with check ((select privado.es_admin()));
create policy "admin edita" on public.servicio_tarea for all to authenticated
  using ((select privado.es_admin())) with check ((select privado.es_admin()));
create policy "admin edita" on public.parametro_precio for all to authenticated
  using ((select privado.es_admin())) with check ((select privado.es_admin()));
create policy "admin edita" on public.producto for all to authenticated
  using ((select privado.es_admin())) with check ((select privado.es_admin()));
create policy "admin edita" on public.paquete for all to authenticated
  using ((select privado.es_admin())) with check ((select privado.es_admin()));
create policy "admin edita" on public.proveedor for all to authenticated
  using ((select privado.es_admin())) with check ((select privado.es_admin()));

-- Accounts ------------------------------------------------------------------

create policy "propio, su equipo o admin" on public.perfil for select to authenticated using (
  id = (select auth.uid())
  or (select privado.administra(organizacion_id))
  or (select privado.es_admin())
);

-- A person changes only their name; the rest moves through the step 2.2 functions.
revoke insert, update, delete on public.perfil from anon, authenticated;
grant update (nombre) on public.perfil to authenticated;
create policy "cambia su nombre" on public.perfil for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "la propia o admin" on public.organizacion for select to authenticated using (
  id = (select privado.organizacion_actual()) or (select privado.es_admin())
);

create policy "las propias o admin" on public.orden_pago for select to authenticated using (
  perfil_id = (select auth.uid()) or (select privado.es_admin())
);

create policy "los propios, la bolsa o admin" on public.movimiento_credito for select to authenticated using (
  perfil_id = (select auth.uid())
  or (organizacion_id is not null and (select privado.administra(organizacion_id)))
  or (select privado.es_admin())
);

-- Queries -------------------------------------------------------------------

create policy "las propias o admin" on public.consulta for select to authenticated using (
  perfil_id = (select auth.uid()) or (select privado.es_admin())
);

create policy "de sus consultas o admin" on public.consulta_producto for select to authenticated using (
  exists (select 1 from public.consulta c where c.id = consulta_id and c.perfil_id = (select auth.uid()))
  or (select privado.es_admin())
);

-- The cache is shared between accounts, but each person sees only the results of their queries.
create policy "de sus consultas o admin" on public.resultado for select to authenticated using (
  exists (
    select 1
    from public.consulta_producto cp
    join public.consulta c on c.id = cp.consulta_id
    where cp.resultado_id = resultado.id and c.perfil_id = (select auth.uid())
  )
  or (select privado.es_admin())
);

create policy "de sus consultas o admin" on public.reporte for select to authenticated using (
  exists (select 1 from public.consulta c where c.id = consulta_id and c.perfil_id = (select auth.uid()))
  or (select privado.es_admin())
);

-- Incidents (CU-08) ---------------------------------------------------------

create policy "las propias o admin" on public.incidencia for select to authenticated using (
  perfil_id = (select auth.uid()) or (select privado.es_admin())
);

-- A person reports a problem, optionally about one of their queries; support classifies it.
revoke insert, update, delete on public.incidencia from anon, authenticated;
grant insert (perfil_id, consulta_id, origen, descripcion) on public.incidencia to authenticated;
create policy "reporta la propia" on public.incidencia for insert to authenticated with check (
  perfil_id = (select auth.uid())
  and origen = 'usuario'
  and (
    consulta_id is null
    or exists (select 1 from public.consulta c where c.id = consulta_id and c.perfil_id = (select auth.uid()))
  )
);

-- Support (the admin for now) classifies, answers and resolves. The person confirms the
-- closure through a function (step 2.2): an update policy would also let them write the answer.
grant update (prioridad, estado, respuesta, respondida_en, cerrada_en) on public.incidencia to authenticated;
create policy "soporte gestiona" on public.incidencia for update to authenticated
  using ((select privado.es_admin())) with check ((select privado.es_admin()));

-- RLS does not stop TRUNCATE; the API roles never need it.
revoke truncate on all tables in schema public from anon, authenticated;
