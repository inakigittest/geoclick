-- The account actions run with the owner's rights (security definer) because they write
-- balances no role may write directly. Supabase advises keeping such functions out of the
-- schema the API exposes (advisor 0029), so they move to `privado` and the API calls thin
-- security-invoker functions with the same names and arguments.

alter function public.crear_orden(text) set schema privado;
alter function public.confirmar_pago(uuid, boolean, text) set schema privado;
alter function public.asignar_creditos(uuid, integer) set schema privado;
alter function public.fijar_tope_mensual(uuid, integer) set schema privado;
alter function public.cambiar_tipo_usuario(text) set schema privado;
alter function public.confirmar_cierre_incidencia(uuid) set schema privado;

create function public.crear_orden(p_paquete text)
returns public.orden_pago language sql security invoker set search_path = ''
as $$ select * from privado.crear_orden(p_paquete) $$;

create function public.confirmar_pago(p_orden uuid, p_aprobado boolean, p_referencia text default null)
returns public.orden_pago language sql security invoker set search_path = ''
as $$ select * from privado.confirmar_pago(p_orden, p_aprobado, p_referencia) $$;

create function public.asignar_creditos(p_integrante uuid, p_creditos integer)
returns void language sql security invoker set search_path = ''
as $$ select privado.asignar_creditos(p_integrante, p_creditos) $$;

create function public.fijar_tope_mensual(p_integrante uuid, p_tope integer)
returns void language sql security invoker set search_path = ''
as $$ select privado.fijar_tope_mensual(p_integrante, p_tope) $$;

create function public.cambiar_tipo_usuario(p_tipo text)
returns void language sql security invoker set search_path = ''
as $$ select privado.cambiar_tipo_usuario(p_tipo) $$;

create function public.confirmar_cierre_incidencia(p_incidencia uuid)
returns void language sql security invoker set search_path = ''
as $$ select privado.confirmar_cierre_incidencia(p_incidencia) $$;

-- Same rights as before: signed-in people (and the API for payments), never anonymous.
revoke all on function public.crear_orden(text) from public, anon;
revoke all on function public.confirmar_pago(uuid, boolean, text) from public, anon;
revoke all on function public.asignar_creditos(uuid, integer) from public, anon;
revoke all on function public.fijar_tope_mensual(uuid, integer) from public, anon;
revoke all on function public.cambiar_tipo_usuario(text) from public, anon;
revoke all on function public.confirmar_cierre_incidencia(uuid) from public, anon;
grant execute on function public.crear_orden(text) to authenticated;
grant execute on function public.confirmar_pago(uuid, boolean, text) to authenticated, service_role;
grant execute on function public.asignar_creditos(uuid, integer) to authenticated;
grant execute on function public.fijar_tope_mensual(uuid, integer) to authenticated;
grant execute on function public.cambiar_tipo_usuario(text) to authenticated;
grant execute on function public.confirmar_cierre_incidencia(uuid) to authenticated;
