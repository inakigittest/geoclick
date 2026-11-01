-- Step 5.6: the same for every call. A fast call takes 5 to 15 s and a token renewal up to a minute (when
-- Planetary Computer answers 429), and while one runs pg_net holds the next batch: with several queries
-- at once, each fast query would wait for the others' calls. pg_net now never waits for the worker.

create or replace function privado.llamar_worker(p_ruta text default 'rapida')
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secreto text;
begin
  if p_ruta not in ('rapida', 'tokens', 'historica') then
    perform privado.rechazar('ruta_desconocida', jsonb_build_object('ruta', p_ruta));
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'geoclick_worker_url';
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'geoclick_worker_secreto';
  if v_url is null or v_secreto is null then
    return null;
  end if;
  return net.http_post(
    -- Vault holds the fast queue's URL (.../worker/rapida); the other endpoints sit next to it.
    url := regexp_replace(v_url, '/rapida$', '/' || p_ruta),
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Worker-Secret', v_secreto),
    -- Hung up after 3 s: the worker keeps running on Vercel (checked on 01-11-2026) and records its results
    -- in the database; what it did goes to its log.
    timeout_milliseconds := 3000
  );
end;
$$;
