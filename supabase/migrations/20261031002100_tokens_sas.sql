-- Step 4.7 (K1): Planetary Computer gives anonymous clients about ten SAS tokens a minute; past that
-- it answers 429 with retry-after ~52 s, and planetary-computer's client waits it out (tasks of 50 to
-- 60 s). A token serves a whole container for ~45 minutes, so the worker instances share them here
-- instead of each new instance asking for its own. Only the worker (service role) reads or writes.

create table privado.token_sas (
  -- The token request URL: one per storage account and container.
  url text primary key,
  token text not null,
  expira_en timestamptz not null
);

revoke all on privado.token_sas from public, anon, authenticated;

/* The tokens still good for at least two minutes. */
create function public.tokens_sas()
returns table (url text, token text, expira_en timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select t.url, t.token, t.expira_en from privado.token_sas t where t.expira_en > now() + interval '2 minutes'
$$;

/* A token a worker obtained; a newer one for the same container replaces it, an older one does not. */
create function public.guardar_token_sas(p_url text, p_token text, p_expira timestamptz)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into privado.token_sas (url, token, expira_en) values (p_url, p_token, p_expira)
  on conflict (url) do update set token = excluded.token, expira_en = excluded.expira_en
  where excluded.expira_en > privado.token_sas.expira_en
$$;

revoke all on function public.tokens_sas() from public, anon, authenticated;
revoke all on function public.guardar_token_sas(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.tokens_sas() to service_role;
grant execute on function public.guardar_token_sas(text, text, timestamptz) to service_role;
