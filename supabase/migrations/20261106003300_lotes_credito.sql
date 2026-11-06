-- Step 8.3: credit lots, first in, first out (the author's choice, 06-11-2026: the value in pesos is exact per purchase).
-- Every purchase is a lot with its price per credit; a query takes from the oldest lots first and the record keeps how
-- much came out of each, so what a query cost in pesos is known exactly; a refund goes back to the lots it came from;
-- an assignment from an organisation's pool hands lots to the member. Nothing changes for the person: balances and
-- movements stay as they were. The lots follow the movements by a trigger, inside the same transactions as today
-- (confirmar_pago, asignar_creditos, reservar_consulta, liquidar_consulta), and the movements already made are replayed
-- in order at the end of this migration.

create table public.lote_credito (
  id uuid primary key default gen_random_uuid(),
  -- A person's lot or a pool's lot, never both (like movimiento_credito).
  perfil_id uuid references public.perfil (id) on delete cascade,
  organizacion_id uuid references public.organizacion (id) on delete cascade,
  -- The paid order it comes from; an assigned lot keeps its pool lot's order, package and price.
  orden_id uuid references public.orden_pago (id) on delete set null,
  paquete_id smallint references public.paquete (id),
  -- Pesos per credit: the order's monto_clp / creditos. Null for credits loaded without a paid order.
  precio_credito numeric(12, 4) check (precio_credito >= 0),
  -- An assigned lot: the pool lot it came from and the pool's assignment movement.
  lote_origen uuid references public.lote_credito (id) on delete set null,
  asignacion_id uuid references public.movimiento_credito (id) on delete set null,
  -- First in, first out by the date of the purchase, also once assigned.
  comprado_en timestamptz not null,
  creditos integer not null check (creditos > 0),
  disponibles integer not null check (disponibles between 0 and creditos),
  creado_en timestamptz not null default now(),
  check (num_nonnulls(perfil_id, organizacion_id) = 1)
);

create index lote_credito_perfil_idx on public.lote_credito (perfil_id, comprado_en);
create index lote_credito_organizacion_idx on public.lote_credito (organizacion_id, comprado_en);
create index lote_credito_orden_idx on public.lote_credito (orden_id);
create index lote_credito_asignacion_idx on public.lote_credito (asignacion_id);

-- How many credits each movement took from (negative) or put into (positive) each lot. The rows of a movement add up
-- to its creditos; the rows of a lot add up to its disponibles.
create table public.movimiento_lote (
  id bigint generated always as identity primary key,
  movimiento_id uuid not null references public.movimiento_credito (id) on delete cascade,
  lote_id uuid not null references public.lote_credito (id) on delete cascade,
  creditos integer not null check (creditos <> 0)
);

create index movimiento_lote_movimiento_idx on public.movimiento_lote (movimiento_id);
create index movimiento_lote_lote_idx on public.movimiento_lote (lote_id);

-- Read by the admin only (the earnings of step 8.4); written only by the trigger below.
alter table public.lote_credito enable row level security;
alter table public.movimiento_lote enable row level security;
create policy lote_credito_admin on public.lote_credito for select to authenticated using ((select privado.es_admin()));
create policy movimiento_lote_admin on public.movimiento_lote for select to authenticated using ((select privado.es_admin()));
revoke insert, update, delete, truncate on public.lote_credito, public.movimiento_lote from anon, authenticated;

-- Takes `p_creditos` from the owner's lots, oldest purchase first, on behalf of movement `p_movimiento`.
create function privado.tomar_de_lotes(p_movimiento uuid, p_perfil uuid, p_organizacion uuid, p_creditos integer)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_falta integer := p_creditos;
  v_lote record;
  v_toma integer;
begin
  for v_lote in
    select l.id, l.disponibles from public.lote_credito l
    where l.disponibles > 0 and (l.perfil_id = p_perfil or l.organizacion_id = p_organizacion)
    order by l.comprado_en, l.creado_en, l.id
    for update
  loop
    exit when v_falta = 0;
    v_toma := least(v_falta, v_lote.disponibles);
    update public.lote_credito set disponibles = disponibles - v_toma where id = v_lote.id;
    insert into public.movimiento_lote (movimiento_id, lote_id, creditos) values (p_movimiento, v_lote.id, -v_toma);
    v_falta := v_falta - v_toma;
  end loop;
  if v_falta > 0 then
    perform privado.rechazar('lotes_insuficientes', jsonb_build_object('movement', p_movimiento, 'missing', v_falta),
      'Los lotes de créditos no alcanzan para este movimiento.');
  end if;
end;
$$;

-- What one movement does to the lots. Called by the trigger and, in order, by the rebuild.
create function privado.registrar_en_lotes(m public.movimiento_credito)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_orden public.orden_pago;
  v_lote uuid;
  v_par uuid;
  v_fila record;
  v_falta integer;
  v_vuelve integer;
begin
  if m.tipo = 'compra' then
    if m.referencia_pago ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select * into v_orden from public.orden_pago where id = m.referencia_pago::uuid and estado = 'pagada';
    end if;
    insert into public.lote_credito (perfil_id, organizacion_id, orden_id, paquete_id, precio_credito, comprado_en, creditos, disponibles)
    values (m.perfil_id, m.organizacion_id, v_orden.id, coalesce(v_orden.paquete_id, m.paquete_id),
            round(v_orden.monto_clp::numeric / v_orden.creditos, 4), m.creado_en, m.creditos, m.creditos)
    returning id into v_lote;
    insert into public.movimiento_lote (movimiento_id, lote_id, creditos) values (m.id, v_lote, m.creditos);

  elsif m.tipo = 'consumo' or (m.tipo = 'asignacion' and m.creditos < 0) then
    -- A query's charge, or the pool's side of an assignment.
    perform privado.tomar_de_lotes(m.id, m.perfil_id, m.organizacion_id, -m.creditos);

  elsif m.tipo = 'asignacion' then
    -- The member's side: the pool's movement of the same transaction, not yet handed over, gives its lots.
    select p.id into v_par from public.movimiento_credito p
    where p.tipo = 'asignacion' and p.asignado_a = m.perfil_id and p.creditos = -m.creditos and p.creado_en = m.creado_en
      and exists (select 1 from public.movimiento_lote x where x.movimiento_id = p.id)
      and not exists (select 1 from public.lote_credito x where x.asignacion_id = p.id)
    order by p.id
    limit 1;
    if v_par is null then
      perform privado.rechazar('asignacion_sin_bolsa', jsonb_build_object('movement', m.id),
        'La asignación no tiene su movimiento de la bolsa.');
    end if;
    for v_fila in
      select l.*, -x.creditos as tomados from public.movimiento_lote x join public.lote_credito l on l.id = x.lote_id
      where x.movimiento_id = v_par order by x.id
    loop
      insert into public.lote_credito (perfil_id, orden_id, paquete_id, precio_credito, lote_origen, asignacion_id, comprado_en, creditos, disponibles)
      values (m.perfil_id, v_fila.orden_id, v_fila.paquete_id, v_fila.precio_credito, v_fila.id, v_par, v_fila.comprado_en,
              v_fila.tomados, v_fila.tomados)
      returning id into v_lote;
      insert into public.movimiento_lote (movimiento_id, lote_id, creditos) values (m.id, v_lote, v_fila.tomados);
    end loop;

  elsif m.tipo = 'devolucion' then
    -- Back to the lots the query's charge took from, the last taken first: what stays charged is what came first.
    v_falta := m.creditos;
    for v_fila in
      select x.lote_id,
             -sum(x.creditos)::integer - coalesce((
               select sum(d.creditos) from public.movimiento_lote d join public.movimiento_credito dm on dm.id = d.movimiento_id
               where dm.tipo = 'devolucion' and dm.consulta_id = m.consulta_id and dm.id <> m.id and d.lote_id = x.lote_id), 0)::integer as pendiente
      from public.movimiento_lote x join public.movimiento_credito c on c.id = x.movimiento_id
      where c.tipo = 'consumo' and c.consulta_id = m.consulta_id and c.perfil_id = m.perfil_id
      group by x.lote_id
      order by max(x.id) desc
    loop
      exit when v_falta = 0;
      v_vuelve := least(v_falta, v_fila.pendiente);
      continue when v_vuelve <= 0;
      update public.lote_credito set disponibles = disponibles + v_vuelve where id = v_fila.lote_id;
      insert into public.movimiento_lote (movimiento_id, lote_id, creditos) values (m.id, v_fila.lote_id, v_vuelve);
      v_falta := v_falta - v_vuelve;
    end loop;
    if v_falta > 0 then
      perform privado.rechazar('devolucion_sin_consumo', jsonb_build_object('movement', m.id, 'missing', v_falta),
        'La devolución supera lo que la consulta tomó de los lotes.');
    end if;
  end if;
end;
$$;

create function privado.movimiento_a_lotes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform privado.registrar_en_lotes(new);
  return null;
end;
$$;

create trigger movimiento_a_lotes
  after insert on public.movimiento_credito
  for each row execute function privado.movimiento_a_lotes();

-- Whatever does not add up: a balance against its lots, a lot against its rows, a movement against its rows, a
-- purchase against its paid order. Empty when everything is right.
create function privado.descuadres_lotes()
returns table (que text, id uuid, esperado numeric, en_lotes numeric)
language sql
stable
set search_path = ''
as $$
  select 'perfil', p.id, p.saldo_creditos::numeric, coalesce(sum(l.disponibles), 0)
  from public.perfil p left join public.lote_credito l on l.perfil_id = p.id
  group by p.id having p.saldo_creditos <> coalesce(sum(l.disponibles), 0)
  union all
  select 'organizacion', o.id, o.saldo_creditos, coalesce(sum(l.disponibles), 0)
  from public.organizacion o left join public.lote_credito l on l.organizacion_id = o.id
  group by o.id having o.saldo_creditos <> coalesce(sum(l.disponibles), 0)
  union all
  select 'lote', l.id, l.disponibles, coalesce(sum(x.creditos), 0)
  from public.lote_credito l left join public.movimiento_lote x on x.lote_id = l.id
  group by l.id having l.disponibles <> coalesce(sum(x.creditos), 0)
  union all
  select 'movimiento', m.id, m.creditos, coalesce(sum(x.creditos), 0)
  from public.movimiento_credito m left join public.movimiento_lote x on x.movimiento_id = m.id
  group by m.id having m.creditos <> coalesce(sum(x.creditos), 0)
  union all
  select 'orden', o.id, o.monto_clp, l.creditos * l.precio_credito
  from public.orden_pago o join public.lote_credito l on l.orden_id = o.id and l.lote_origen is null
  where o.monto_clp <> l.creditos * l.precio_credito
$$;

-- Builds every lot again from the movements, in the order they happened. Run once here, for the movements made
-- before this step; it stops (and the migration with it) if anything does not add up.
create function privado.reconstruir_lotes()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  m public.movimiento_credito;
  v_movimientos integer := 0;
  v_descuadres integer;
begin
  truncate public.movimiento_lote, public.lote_credito;
  for m in
    -- In one transaction the pool's side of an assignment comes before the member's.
    select * from public.movimiento_credito order by creado_en, (organizacion_id is null), id
  loop
    perform privado.registrar_en_lotes(m);
    v_movimientos := v_movimientos + 1;
  end loop;
  select count(*) into v_descuadres from privado.descuadres_lotes();
  if v_descuadres > 0 then
    raise exception 'Los lotes no cuadran en % casos: revisar privado.descuadres_lotes()', v_descuadres;
  end if;
  return v_movimientos;
end;
$$;

revoke all on function privado.tomar_de_lotes(uuid, uuid, uuid, integer) from public, anon, authenticated;
revoke all on function privado.registrar_en_lotes(public.movimiento_credito) from public, anon, authenticated;
revoke all on function privado.movimiento_a_lotes() from public, anon, authenticated;
revoke all on function privado.descuadres_lotes() from public, anon, authenticated;
revoke all on function privado.reconstruir_lotes() from public, anon, authenticated;

select privado.reconstruir_lotes();
