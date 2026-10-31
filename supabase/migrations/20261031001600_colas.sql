-- Step 3.2: the work queues (Supabase Queues, pgmq 1.5). An accepted query becomes one
-- message per task of its quote, in the fast queue or the historical one (tarea.grupo),
-- so each task is retried and settled on its own and a long radar scan never holds up
-- a terrain map. Workers read them in objective 4.

create extension if not exists pgmq;

select pgmq.create('consultas_rapidas');
select pgmq.create('consultas_historicas');

-- The pgmq schema is not exposed by the API and its roles get no usage on it: only the
-- database's own functions send, and the workers will read through functions of their own.

/*
  Sent from the insert of the query itself, so it is the same transaction that reserves
  the credits (reservar_consulta): either the query, its movement and its messages all
  exist, or none of them do. Message: {"consulta": <id>, "tarea": <tarea.codigo>}.
*/
create function privado.encolar_consulta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tarea record;
begin
  for v_tarea in
    select t.codigo, t.grupo
    from jsonb_array_elements(new.cotizacion -> 'lines') as linea
    join public.tarea t on t.codigo = linea ->> 'task'
    order by t.orden
  loop
    perform pgmq.send(
      case v_tarea.grupo when 'rapida' then 'consultas_rapidas' else 'consultas_historicas' end,
      jsonb_build_object('consulta', new.id, 'tarea', v_tarea.codigo)
    );
  end loop;
  return new;
end;
$$;

revoke all on function privado.encolar_consulta() from public, anon, authenticated;

create trigger encolar_consulta
  after insert on public.consulta
  for each row execute function privado.encolar_consulta();
