-- The admin's catalog policies were `for all`, so on SELECT they added a second permissive
-- policy to every catalog table (Supabase advisor 0006). Reading keeps its own policy;
-- writing gets one policy per command.

do $$
declare
  tabla text;
begin
  foreach tabla in array array[
    'tipo_usuario', 'servicio', 'tarea', 'servicio_tarea', 'parametro_precio', 'producto', 'paquete', 'proveedor'
  ] loop
    execute format('drop policy "admin edita" on public.%I', tabla);
    execute format('create policy "admin agrega" on public.%I for insert to authenticated with check ((select privado.es_admin()))', tabla);
    execute format('create policy "admin cambia" on public.%I for update to authenticated using ((select privado.es_admin())) with check ((select privado.es_admin()))', tabla);
    execute format('create policy "admin borra" on public.%I for delete to authenticated using ((select privado.es_admin()))', tabla);
  end loop;
end;
$$;
