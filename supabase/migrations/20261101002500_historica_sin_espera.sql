-- Step 5.6: pg_net sends its requests in batches and waits for a whole batch before the next one. A
-- historical call lasts up to a minute or more, so while one ran every other activation waited behind it,
-- the fast queue's included (seen on 01-11-2026: three Informe queries at once, two of them started 53 s
-- late). The historical call now hangs up after a few seconds: the worker keeps running on Vercel and
-- records its result in the database as before; pg_net is free for the next batch.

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
    -- The fast and token calls answer in seconds; the historical one is not waited for.
    timeout_milliseconds := case p_ruta when 'historica' then 3000 else 290000 end
  );
end;
$$;
