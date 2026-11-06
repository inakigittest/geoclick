-- Step 8.4: what each query kept, by the package its credits were bought with, in credits and exact pesos (from the
-- lots of step 8.3). The earnings screen adds them up by segment (normal or académico) and by service; the income
-- comes from the paid orders, which the admin already reads.

create function privado.valor_consultas_admin()
returns table (consulta_id uuid, paquete text, creditos integer, pesos numeric)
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
  select m.consulta_id, p.codigo, (-sum(x.creditos))::integer, -sum(x.creditos * coalesce(l.precio_credito, 0))
  from public.movimiento_credito m
  join public.movimiento_lote x on x.movimiento_id = m.id
  join public.lote_credito l on l.id = x.lote_id
  left join public.paquete p on p.id = l.paquete_id
  where m.consulta_id is not null and m.tipo in ('consumo', 'devolucion')
  group by m.consulta_id, p.codigo
  having sum(x.creditos) <> 0;
end;
$$;

create function public.valor_consultas_admin()
returns table (consulta_id uuid, paquete text, creditos integer, pesos numeric)
language sql stable security invoker set search_path = ''
as $$ select * from privado.valor_consultas_admin() $$;

revoke all on function privado.valor_consultas_admin() from public, anon;
revoke all on function public.valor_consultas_admin() from public, anon;
grant execute on function privado.valor_consultas_admin() to authenticated;
grant execute on function public.valor_consultas_admin() to authenticated;
