-- Accounts: organisations, profiles, payment orders and the credit ledger.

-- Chilean RUT with its check digit (módulo 11), normalised as 12345678-K.
create function public.rut_valido(rut text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  body text := split_part(rut, '-', 1);
  suma integer := 0;
  multiplicador integer := 2;
  resto integer;
begin
  if rut !~ '^[0-9]{7,8}-[0-9K]$' then
    return false;
  end if;
  for i in reverse length(body)..1 loop
    suma := suma + substr(body, i, 1)::integer * multiplicador;
    multiplicador := case when multiplicador = 7 then 2 else multiplicador + 1 end;
  end loop;
  resto := 11 - suma % 11;
  return split_part(rut, '-', 2) = case resto when 11 then '0' when 10 then 'K' else resto::text end;
end;
$$;

create table public.organizacion (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre)) > 0),
  rut text not null unique check (public.rut_valido(rut)),
  -- The pool: bought, not yet assigned to a member (CU-19).
  saldo_creditos integer not null default 0 check (saldo_creditos >= 0),
  creada_en timestamptz not null default now()
);

create table public.perfil (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null check (length(trim(nombre)) > 0),
  -- Copied from auth.users so an organisation's admin can list its members.
  correo text not null,
  tipo_cuenta public.tipo_cuenta not null,
  tipo_usuario_id smallint not null references public.tipo_usuario (id),
  organizacion_id uuid references public.organizacion (id) on delete restrict,
  rol public.rol not null default 'usuario',
  estado public.estado_cuenta not null default 'pendiente_pago',
  saldo_creditos integer not null default 0 check (saldo_creditos >= 0),
  -- Set by the organisation's admin; null means no cap.
  tope_mensual integer check (tope_mensual >= 0),
  -- Credits spent in mes_creditos; the balance functions restart it when the month changes.
  creditos_mes integer not null default 0 check (creditos_mes >= 0),
  mes_creditos date not null default date_trunc('month', now())::date,
  creado_en timestamptz not null default now(),
  check ((tipo_cuenta = 'organizacion') = (organizacion_id is not null)),
  check (rol <> 'admin_org' or organizacion_id is not null),
  check (tope_mensual is null or organizacion_id is not null)
);

create index perfil_organizacion_idx on public.perfil (organizacion_id);

-- What the browser pays at Flow or Khipu (or the simulator). Credits load only when the
-- gateway confirms; an unpaid order is cancelled at expira_en.
create table public.orden_pago (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfil (id) on delete cascade,
  organizacion_id uuid references public.organizacion (id) on delete cascade,
  proposito public.proposito_orden not null,
  beneficiario public.beneficiario_orden not null,
  paquete_id smallint not null references public.paquete (id),
  creditos integer not null check (creditos > 0),
  monto_clp integer not null check (monto_clp > 0),
  pasarela public.pasarela_pago not null,
  modo public.modo_pago not null,
  estado public.estado_orden not null default 'pendiente',
  url_pago text,
  -- The gateway's token; confirming twice with it loads the credits once.
  referencia_pasarela text unique,
  creada_en timestamptz not null default now(),
  expira_en timestamptz not null,
  pagada_en timestamptz,
  check ((beneficiario = 'organizacion') = (organizacion_id is not null)),
  check (expira_en > creada_en),
  check ((estado = 'pagada') = (pagada_en is not null))
);

create index orden_pago_perfil_idx on public.orden_pago (perfil_id, creada_en desc);

-- Every balance change leaves one row here in the same transaction (Anexo A).
-- A row belongs to a person or to an organisation's pool, never both.
create table public.movimiento_credito (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid references public.perfil (id) on delete cascade,
  organizacion_id uuid references public.organizacion (id) on delete cascade,
  tipo public.tipo_movimiento not null,
  -- Positive adds to the balance, negative takes from it.
  creditos integer not null check (creditos <> 0),
  paquete_id smallint references public.paquete (id),
  consulta_id uuid,
  referencia_pago text,
  -- On the pool's side of an assignment: the member who got the credits.
  asignado_a uuid references public.perfil (id) on delete set null,
  creado_en timestamptz not null default now(),
  check (num_nonnulls(perfil_id, organizacion_id) = 1),
  check (
    (tipo in ('compra', 'devolucion') and creditos > 0)
    or (tipo = 'consumo' and creditos < 0)
    or tipo = 'asignacion'
  ),
  check (asignado_a is null or (tipo = 'asignacion' and organizacion_id is not null))
);

create index movimiento_perfil_idx on public.movimiento_credito (perfil_id, creado_en desc);
create index movimiento_organizacion_idx on public.movimiento_credito (organizacion_id, creado_en desc);
