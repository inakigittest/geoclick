-- Step 2.2: sign-up, payment orders and the organisation's pool.
-- Every balance change writes its movement in the same transaction (Anexo A).

-- The profile of a new auth user (P1). The sign-up form sends its data as user metadata:
--   nombre, tipo_cuenta (persona | organizacion), tipo_usuario (normal | avanzado),
--   organizacion and rut for an organisation.
-- The account starts pending: it works once package x is paid. Metadata can never make
-- anyone an admin; whoever creates an organisation's account administers it (CU-19).
create function privado.crear_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  datos jsonb := coalesce(new.raw_user_meta_data, '{}');
  v_tipo_cuenta public.tipo_cuenta := coalesce(nullif(datos ->> 'tipo_cuenta', ''), 'persona')::public.tipo_cuenta;
  v_tipo_usuario smallint;
  v_rut text;
  v_organizacion uuid;
begin
  select id into strict v_tipo_usuario from public.tipo_usuario
  where codigo = coalesce(nullif(datos ->> 'tipo_usuario', ''), 'normal');

  if v_tipo_cuenta = 'organizacion' then
    -- Stored as 12345678-K, however it was written.
    v_rut := upper(regexp_replace(coalesce(datos ->> 'rut', ''), '[.\s-]', '', 'g'));
    v_rut := left(v_rut, -1) || '-' || right(v_rut, 1);
    if not public.rut_valido(v_rut) then
      perform privado.rechazar('rut_invalido', jsonb_build_object('field', 'rut'), 'El RUT no es válido.');
    end if;
    if exists (select 1 from public.organizacion where rut = v_rut) then
      perform privado.rechazar('rut_existente', jsonb_build_object('field', 'rut'), 'Ya hay una organización con este RUT.');
    end if;
    insert into public.organizacion (nombre, rut)
    values (trim(datos ->> 'organizacion'), v_rut)
    returning id into v_organizacion;
  end if;

  insert into public.perfil (id, nombre, correo, tipo_cuenta, tipo_usuario_id, organizacion_id, rol)
  values (
    new.id,
    coalesce(nullif(trim(datos ->> 'nombre'), ''), split_part(new.email, '@', 1)),
    lower(new.email),
    v_tipo_cuenta,
    v_tipo_usuario,
    v_organizacion,
    case when v_tipo_cuenta = 'organizacion' then 'admin_org'::public.rol else 'usuario'::public.rol end
  );
  return new;
end;
$$;

create trigger crear_perfil
  after insert on auth.users
  for each row execute function privado.crear_perfil();

-- An order to pay a package (CU-15). A pending account can only pay package x, which
-- activates it; an organisation's purchases go to its pool, and only its admin buys.
create function public.crear_orden(p_paquete text)
returns public.orden_pago
language plpgsql
security definer
set search_path = ''
as $$
declare
  par public.parametro_precio;
  yo public.perfil;
  paq public.paquete;
  orden public.orden_pago;
begin
  select * into strict par from public.parametro_precio;
  select * into yo from public.perfil where id = (select auth.uid());
  if yo.id is null then
    perform privado.rechazar('sin_sesion', '{}', 'Ingresa para comprar créditos.');
  end if;
  select * into paq from public.paquete where codigo = p_paquete and activo;
  if paq.id is null then
    perform privado.rechazar('paquete_no_disponible', jsonb_build_object('package', p_paquete), 'Ese paquete no está disponible.');
  end if;
  if yo.estado = 'pendiente_pago' and paq.codigo <> par.paquete_alta then
    perform privado.rechazar('alta_con_paquete_x', jsonb_build_object('package', par.paquete_alta), 'La cuenta se activa con el paquete x.');
  end if;
  if yo.estado = 'suspendida' then
    perform privado.rechazar('cuenta_suspendida', '{}', 'La cuenta está suspendida.');
  end if;
  if yo.organizacion_id is not null and yo.rol <> 'admin_org' then
    perform privado.rechazar('sin_permiso', '{}', 'En una organización compra su administrador; pídele créditos.');
  end if;

  insert into public.orden_pago (
    perfil_id, organizacion_id, proposito, beneficiario, paquete_id, creditos, monto_clp, pasarela, modo, expira_en
  )
  values (
    yo.id,
    yo.organizacion_id,
    case when yo.estado = 'pendiente_pago' then 'alta'::public.proposito_orden else 'recarga'::public.proposito_orden end,
    case when yo.organizacion_id is not null then 'organizacion'::public.beneficiario_orden else 'cuenta'::public.beneficiario_orden end,
    paq.id,
    paq.creditos,
    paq.precio_clp,
    coalesce(paq.pasarela, case when yo.tipo_cuenta = 'organizacion' then 'khipu'::public.pasarela_pago else 'flow'::public.pasarela_pago end),
    -- Real gateways arrive with the API; until then every order goes through the simulator.
    'simulado',
    now() + make_interval(mins => par.minutos_orden_pago)
  )
  returning * into orden;

  update public.orden_pago set url_pago = '/pago/simulado/' || orden.id where id = orden.id returning * into orden;
  return orden;
end;
$$;

-- Cancels a pending order whose time is up. Returns the order as it is now.
create function privado.vencer_si_corresponde(p_orden uuid)
returns public.orden_pago
language sql
set search_path = ''
as $$
  update public.orden_pago set estado = 'anulada'
  where id = p_orden and estado = 'pendiente' and expira_en < now();
  select * from public.orden_pago where id = p_orden;
$$;

/*
  The gateway's confirmation (its webhook). Credits load only here; a repeated call is
  ignored, as real webhooks retry; an expired order is cancelled instead of paid.
  The API calls it with the service role once it has verified the gateway's signature;
  a signed-in person may resolve only their own simulated orders.
*/
create function public.confirmar_pago(p_orden uuid, p_aprobado boolean, p_referencia text default null)
returns public.orden_pago
language plpgsql
security definer
set search_path = ''
as $$
declare
  orden public.orden_pago;
begin
  select * into orden from public.orden_pago where id = p_orden for update;
  if orden.id is null
    or ((select auth.role()) is distinct from 'service_role'
        and (orden.perfil_id is distinct from (select auth.uid()) or orden.modo <> 'simulado')) then
    perform privado.rechazar('orden_no_existe', jsonb_build_object('order', p_orden), 'La orden de pago no existe.');
  end if;

  orden := privado.vencer_si_corresponde(p_orden);
  if orden.estado <> 'pendiente' then
    return orden;
  end if;

  if not p_aprobado then
    update public.orden_pago set estado = 'rechazada', referencia_pasarela = p_referencia
    where id = p_orden returning * into orden;
    return orden;
  end if;

  update public.orden_pago set estado = 'pagada', pagada_en = now(), referencia_pasarela = p_referencia
  where id = p_orden returning * into orden;

  if orden.beneficiario = 'organizacion' then
    update public.organizacion set saldo_creditos = saldo_creditos + orden.creditos where id = orden.organizacion_id;
    insert into public.movimiento_credito (organizacion_id, tipo, creditos, paquete_id, referencia_pago)
    values (orden.organizacion_id, 'compra', orden.creditos, orden.paquete_id, orden.id::text);
  else
    update public.perfil set saldo_creditos = saldo_creditos + orden.creditos where id = orden.perfil_id;
    insert into public.movimiento_credito (perfil_id, tipo, creditos, paquete_id, referencia_pago)
    values (orden.perfil_id, 'compra', orden.creditos, orden.paquete_id, orden.id::text);
  end if;

  if orden.proposito = 'alta' then
    update public.perfil set estado = 'activa' where id = orden.perfil_id and estado = 'pendiente_pago';
  end if;
  return orden;
end;
$$;

-- For a scheduled job: cancels every order unpaid past its time. Returns how many.
create function public.anular_ordenes_vencidas()
returns integer
language sql
security definer
set search_path = ''
as $$
  with anuladas as (
    update public.orden_pago set estado = 'anulada'
    where estado = 'pendiente' and expira_en < now()
    returning 1
  )
  select count(*)::integer from anuladas
$$;

-- The member `p_integrante` of the caller's organisation, or a rejection.
create function privado.integrante_de_mi_organizacion(p_integrante uuid)
returns public.perfil
language plpgsql
set search_path = ''
as $$
declare
  yo public.perfil;
  integrante public.perfil;
begin
  select * into yo from public.perfil where id = (select auth.uid());
  if yo.rol is distinct from 'admin_org' then
    perform privado.rechazar('sin_permiso', '{}', 'Solo el administrador de la organización puede hacerlo.');
  end if;
  select * into integrante from public.perfil where id = p_integrante and organizacion_id = yo.organizacion_id for update;
  if integrante.id is null then
    perform privado.rechazar('no_es_integrante', '{}', 'Esa persona no es parte de tu organización.');
  end if;
  return integrante;
end;
$$;

-- CU-19: credits from the pool to a member (also to the admin). Pool and member change together.
create function public.asignar_creditos(p_integrante uuid, p_creditos integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  integrante public.perfil := privado.integrante_de_mi_organizacion(p_integrante);
  bolsa integer;
begin
  if p_creditos is null or p_creditos <= 0 then
    perform privado.rechazar('creditos_invalidos', '{}', 'Asigna un número entero de créditos, mayor que cero.');
  end if;
  select saldo_creditos into bolsa from public.organizacion where id = integrante.organizacion_id for update;
  if p_creditos > bolsa then
    perform privado.rechazar(
      'bolsa_insuficiente', jsonb_build_object('pool', bolsa),
      format('La bolsa tiene %s créditos; no alcanza para asignar %s.', bolsa, p_creditos)
    );
  end if;

  update public.organizacion set saldo_creditos = saldo_creditos - p_creditos where id = integrante.organizacion_id;
  insert into public.movimiento_credito (organizacion_id, tipo, creditos, asignado_a)
  values (integrante.organizacion_id, 'asignacion', -p_creditos, integrante.id);
  update public.perfil set saldo_creditos = saldo_creditos + p_creditos where id = integrante.id;
  insert into public.movimiento_credito (perfil_id, tipo, creditos)
  values (integrante.id, 'asignacion', p_creditos);
end;
$$;

-- CU-19: what a member may spend per month; null removes the cap.
create function public.fijar_tope_mensual(p_integrante uuid, p_tope integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  integrante public.perfil := privado.integrante_de_mi_organizacion(p_integrante);
begin
  if p_tope is not null and p_tope < 0 then
    perform privado.rechazar('tope_invalido', '{}', 'El tope es un número entero de créditos.');
  end if;
  update public.perfil set tope_mensual = p_tope where id = integrante.id;
end;
$$;

-- Normal ↔ advanced, immediate and free (decision of 31-10-2026; the CP-04 offer).
create function public.cambiar_tipo_usuario(p_tipo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo smallint;
begin
  select id into v_tipo from public.tipo_usuario where codigo = p_tipo;
  if v_tipo is null then
    perform privado.rechazar('tipo_invalido', '{}', 'El tipo de usuario es normal o avanzado.');
  end if;
  update public.perfil set tipo_usuario_id = v_tipo where id = (select auth.uid());
end;
$$;

-- CU-08: the person confirms that support's resolution worked.
create function public.confirmar_cierre_incidencia(p_incidencia uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.incidencia set estado = 'cerrada', cerrada_en = now()
  where id = p_incidencia and perfil_id = (select auth.uid()) and estado = 'resuelta';
  if not found then
    perform privado.rechazar('incidencia_no_resuelta', '{}', 'Solo se confirma el cierre de una incidencia resuelta.');
  end if;
end;
$$;

revoke all on function privado.crear_perfil() from public, anon, authenticated;
revoke all on function privado.vencer_si_corresponde(uuid) from public, anon, authenticated;
revoke all on function privado.integrante_de_mi_organizacion(uuid) from public, anon, authenticated;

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

revoke all on function public.anular_ordenes_vencidas() from public, anon, authenticated;
grant execute on function public.anular_ordenes_vencidas() to service_role;
