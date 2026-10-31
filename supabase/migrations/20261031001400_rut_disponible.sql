-- Step 2.5: the sign-up form asks whether a RUT is free before creating the account.
-- Supabase Auth hides a trigger's error behind "Database error saving new user", so the
-- trigger's rut_existente would never reach the form. It answers only yes or no; whether a
-- company's RUT has an account is all it reveals.

create function privado.rut_disponible(p_rut text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rut text := upper(regexp_replace(coalesce(p_rut, ''), '[.\s-]', '', 'g'));
begin
  v_rut := left(v_rut, -1) || '-' || right(v_rut, 1);
  return not exists (select 1 from public.organizacion where rut = v_rut);
end;
$$;

create function public.rut_disponible(p_rut text)
returns boolean language sql stable security invoker set search_path = ''
as $$ select privado.rut_disponible(p_rut) $$;

revoke all on function privado.rut_disponible(text) from public;
grant execute on function privado.rut_disponible(text) to anon, authenticated;
revoke all on function public.rut_disponible(text) from public;
grant execute on function public.rut_disponible(text) to anon, authenticated;
