-- Step 3.4: the query's state reaches the browser through Supabase Realtime (IEventos), not by
-- polling. Realtime applies each table's RLS, so a person hears only about their own queries.

alter publication supabase_realtime add table public.consulta, public.consulta_producto;
