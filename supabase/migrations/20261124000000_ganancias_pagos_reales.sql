-- Step 10.5: with Flow's sandbox on in production, test payments and real ones live side by side. The earnings count
-- only real money, so what each query kept now says whether its lot came from a real payment: an order in `produccion`.
-- Lots without an order (credits loaded by hand) are not real money either.

drop function public.valor_consultas_admin();
drop function privado.valor_consultas_admin();

create function privado.valor_consultas_admin()
returns table (consulta_id uuid, paquete text, pago_real boolean, creditos integer, pesos numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not privado.es_admin() then
    perform privado.rechazar('sin_permiso', '{}', 'Solo el administrador de GeoClick! ve las ganancias.');
  end if;
  return query
  select m.consulta_id, p.codigo, coalesce(o.modo = 'produccion', false), (-sum(x.creditos))::integer,
    -sum(x.creditos * coalesce(l.precio_credito, 0))
  from public.movimiento_credito m
  join public.movimiento_lote x on x.movimiento_id = m.id
  join public.lote_credito l on l.id = x.lote_id
  left join public.paquete p on p.id = l.paquete_id
  left join public.orden_pago o on o.id = l.orden_id
  where m.consulta_id is not null and m.tipo in ('consumo', 'devolucion')
  group by m.consulta_id, p.codigo, coalesce(o.modo = 'produccion', false)
  having sum(x.creditos) <> 0;
end;
$$;

create function public.valor_consultas_admin()
returns table (consulta_id uuid, paquete text, pago_real boolean, creditos integer, pesos numeric)
language sql stable security invoker set search_path = ''
as $$ select * from privado.valor_consultas_admin() $$;

revoke all on function privado.valor_consultas_admin() from public, anon;
revoke all on function public.valor_consultas_admin() from public, anon;
grant execute on function privado.valor_consultas_admin() to authenticated;
grant execute on function public.valor_consultas_admin() to authenticated;
