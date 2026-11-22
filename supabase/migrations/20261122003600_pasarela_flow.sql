-- Step 10.1: a real gateway, Flow first. Each gateway has its mode (simulado | sandbox | produccion) in the price
-- settings; both start simulated, so nothing changes until the admin switches one. A real order gets its payment
-- URL from the API (registrar_cobro), and only the server can confirm it (confirmar_pago already says so).

alter table public.parametro_precio
  add column modo_flow public.modo_pago not null default 'simulado',
  add column modo_khipu public.modo_pago not null default 'simulado';

comment on column public.parametro_precio.modo_flow is
  'Flow: simulado (the site''s own simulator), sandbox (Flow''s test environment) or produccion (step 10.1).';

-- The gateway's token for the charge (Flow: the token of payment/create); the reference of the payment itself stays
-- in referencia_pasarela when it is confirmed.
alter table public.orden_pago add column token_pasarela text unique;

create or replace function privado.crear_orden(p_paquete text)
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
  v_pasarela public.pasarela_pago;
  v_modo public.modo_pago;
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

  v_pasarela := coalesce(paq.pasarela, case when yo.tipo_cuenta = 'organizacion' then 'khipu'::public.pasarela_pago else 'flow'::public.pasarela_pago end);
  v_modo := case v_pasarela when 'flow' then par.modo_flow else par.modo_khipu end;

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
    v_pasarela,
    v_modo,
    now() + make_interval(mins => par.minutos_orden_pago)
  )
  returning * into orden;

  -- A simulated order pays on the site's own page; a real one gets the gateway's URL from the API.
  if v_modo = 'simulado' then
    update public.orden_pago set url_pago = '/pago/simulado/' || orden.id where id = orden.id returning * into orden;
  end if;
  return orden;
end;
$$;

/*
  The API, once the gateway created the charge: its token and the URL to send the person to. Only for a real order
  still pending; called again with the same token it changes nothing.
*/
create function public.registrar_cobro(p_orden uuid, p_token text, p_url text)
returns public.orden_pago
language plpgsql
security definer
set search_path = ''
as $$
declare
  orden public.orden_pago;
begin
  orden := privado.vencer_si_corresponde(p_orden);
  if orden.id is null or orden.modo = 'simulado' then
    perform privado.rechazar('orden_no_existe', jsonb_build_object('order', p_orden), 'La orden de pago no existe.');
  end if;
  if orden.estado <> 'pendiente' then
    perform privado.rechazar('orden_cerrada', jsonb_build_object('order', p_orden, 'status', orden.estado), 'Esta orden ya no se puede pagar.');
  end if;
  update public.orden_pago set token_pasarela = p_token, url_pago = p_url where id = p_orden returning * into orden;
  return orden;
end;
$$;

revoke all on function public.registrar_cobro(uuid, text, text) from public, anon, authenticated;

-- The API confirms real payments through public.confirmar_pago, a security-invoker wrapper of privado.confirmar_pago
-- (step 2): the server role needs to reach that schema, which until now only the simulator's callers (people) used.
grant usage on schema privado to service_role;
grant execute on function public.registrar_cobro(uuid, text, text) to service_role;
