-- Step 10.4: an order nobody paid is cancelled when its 15 minutes are up, not only when someone reads it again.
-- anular_ordenes_vencidas() exists since step 2 but was never scheduled; with a real gateway an abandoned payment
-- would otherwise stay «pendiente» in the person's history.
select cron.schedule('geoclick-anular-ordenes', '*/5 * * * *', 'select public.anular_ordenes_vencidas()');
