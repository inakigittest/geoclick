-- Step 8.2: the admin suspends and reactivates accounts (the author's choice, 06-11-2026). A suspended account cannot
-- sign in nor query (crear_orden and reservar_consulta already reject it, and so does the API), keeps its credits and
-- history, and comes back as it was. Only active and suspended accounts change: a pending account is activated by
-- paying package x, never by the admin. Every change is recorded with who made it, when and why.

create table public.cambio_estado_cuenta (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfil (id) on delete cascade,
  estado_anterior public.estado_cuenta not null,
  estado_nuevo public.estado_cuenta not null,
  motivo text not null check (length(trim(motivo)) >= 5),
  hecho_por uuid references public.perfil (id) on delete set null,
  creado_en timestamptz not null default now()
);

create index cambio_estado_cuenta_perfil_idx on public.cambio_estado_cuenta (perfil_id, creado_en desc);

alter table public.cambio_estado_cuenta enable row level security;
-- Read by the admin only; written only by cambiar_estado_cuenta.
create policy cambio_estado_cuenta_admin on public.cambio_estado_cuenta for select to authenticated
  using ((select privado.es_admin()));
revoke insert, update, delete, truncate on public.cambio_estado_cuenta from anon, authenticated;

create function privado.cambiar_estado_cuenta(p_perfil uuid, p_estado public.estado_cuenta, p_motivo text)
returns public.perfil
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cuenta public.perfil;
  v_motivo text := trim(coalesce(p_motivo, ''));
begin
  if not privado.es_admin() then
    perform privado.rechazar('sin_permiso', '{}', 'Solo el administrador de GeoClick! cambia el estado de una cuenta.');
  end if;
  if p_perfil = (select auth.uid()) then
    perform privado.rechazar('propia_cuenta', '{}', 'No puedes cambiar el estado de tu propia cuenta.');
  end if;
  select * into v_cuenta from public.perfil where id = p_perfil for update;
  if not found then
    perform privado.rechazar('cuenta_no_existe', '{}', 'No encontramos esa cuenta.');
  end if;
  if v_cuenta.rol = 'admin' then
    perform privado.rechazar('cuenta_admin', '{}', 'Una cuenta de administrador no se suspende desde aquí.');
  end if;
  if p_estado not in ('activa', 'suspendida') then
    perform privado.rechazar('estado_invalido', '{}', 'Una cuenta solo se suspende o se reactiva.');
  end if;
  if v_cuenta.estado = 'pendiente_pago' then
    perform privado.rechazar('cuenta_pendiente', '{}', 'La cuenta aún no paga el paquete x: se activa al pagarlo.');
  end if;
  if v_cuenta.estado = p_estado then
    perform privado.rechazar('sin_cambio', '{}',
      case p_estado when 'suspendida' then 'La cuenta ya está suspendida.' else 'La cuenta ya está activa.' end);
  end if;
  if length(v_motivo) < 5 then
    perform privado.rechazar('falta_motivo', '{}', 'Escribe el motivo del cambio (al menos 5 caracteres).');
  end if;

  update public.perfil set estado = p_estado where id = p_perfil returning * into v_cuenta;
  insert into public.cambio_estado_cuenta (perfil_id, estado_anterior, estado_nuevo, motivo, hecho_por)
  values (p_perfil, case p_estado when 'suspendida' then 'activa' else 'suspendida' end::public.estado_cuenta, p_estado, v_motivo,
          (select auth.uid()));
  return v_cuenta;
end;
$$;

-- Every account with what the admin decides on: its activity and its last change of state.
create function privado.cuentas_admin()
returns table (
  id uuid, nombre text, correo text, tipo_cuenta public.tipo_cuenta, tipo_usuario text, rol public.rol,
  estado public.estado_cuenta, saldo_creditos integer, organizacion text, creado_en timestamptz,
  consultas bigint, ultima_consulta timestamptz, ultimo_motivo text, ultimo_cambio_en timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not privado.es_admin() then
    perform privado.rechazar('sin_permiso', '{}', 'Solo el administrador de GeoClick! ve las cuentas.');
  end if;
  return query
  select p.id, p.nombre, p.correo, p.tipo_cuenta, t.codigo, p.rol, p.estado, p.saldo_creditos, o.nombre, p.creado_en,
         (select count(*) from public.consulta c where c.perfil_id = p.id),
         (select max(c.creada_en) from public.consulta c where c.perfil_id = p.id),
         ultimo.motivo, ultimo.creado_en
  from public.perfil p
  join public.tipo_usuario t on t.id = p.tipo_usuario_id
  left join public.organizacion o on o.id = p.organizacion_id
  left join lateral (select x.motivo, x.creado_en from public.cambio_estado_cuenta x
                     where x.perfil_id = p.id order by x.creado_en desc limit 1) ultimo on true
  order by p.creado_en desc;
end;
$$;

create function public.cambiar_estado_cuenta(p_perfil uuid, p_estado public.estado_cuenta, p_motivo text)
returns public.perfil language sql security invoker set search_path = ''
as $$ select * from privado.cambiar_estado_cuenta(p_perfil, p_estado, p_motivo) $$;

create function public.cuentas_admin()
returns table (
  id uuid, nombre text, correo text, tipo_cuenta public.tipo_cuenta, tipo_usuario text, rol public.rol,
  estado public.estado_cuenta, saldo_creditos integer, organizacion text, creado_en timestamptz,
  consultas bigint, ultima_consulta timestamptz, ultimo_motivo text, ultimo_cambio_en timestamptz
)
language sql stable security invoker set search_path = ''
as $$ select * from privado.cuentas_admin() $$;

revoke all on function privado.cambiar_estado_cuenta(uuid, public.estado_cuenta, text) from public, anon;
revoke all on function public.cambiar_estado_cuenta(uuid, public.estado_cuenta, text) from public, anon;
revoke all on function privado.cuentas_admin() from public, anon;
revoke all on function public.cuentas_admin() from public, anon;
grant execute on function privado.cambiar_estado_cuenta(uuid, public.estado_cuenta, text) to authenticated;
grant execute on function public.cambiar_estado_cuenta(uuid, public.estado_cuenta, text) to authenticated;
grant execute on function privado.cuentas_admin() to authenticated;
grant execute on function public.cuentas_admin() to authenticated;
