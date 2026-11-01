-- Step 4.7 (K1): the shared Planetary Computer tokens are renewed ahead of expiry, outside any query.
-- A token that a task had to renew could meet the token API's 429 and keep a person waiting ~52 s;
-- every 10 minutes pg_cron has the worker renew those with less than 20 minutes left.

-- llamar_worker now takes the worker's endpoint; the queue's calls keep using 'rapida'.
drop function privado.llamar_worker();

create function privado.llamar_worker(p_ruta text default 'rapida')
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secreto text;
begin
  if p_ruta not in ('rapida', 'tokens') then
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
    timeout_milliseconds := 290000
  );
end;
$$;

revoke all on function privado.llamar_worker(text) from public, anon, authenticated;

select cron.schedule('geoclick-renovar-tokens-sas', '*/10 * * * *', $$select privado.llamar_worker('tokens')$$);
