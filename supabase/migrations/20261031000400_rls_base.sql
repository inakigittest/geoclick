-- Row level security on every table, with no policies yet: nothing is readable or writable
-- through the API until step 2.1 adds the policies per role. The service role bypasses RLS.

alter table public.tipo_usuario enable row level security;
alter table public.proveedor enable row level security;
alter table public.servicio enable row level security;
alter table public.tarea enable row level security;
alter table public.servicio_tarea enable row level security;
alter table public.producto enable row level security;
alter table public.paquete enable row level security;
alter table public.parametro_precio enable row level security;
alter table public.organizacion enable row level security;
alter table public.perfil enable row level security;
alter table public.orden_pago enable row level security;
alter table public.movimiento_credito enable row level security;
alter table public.consulta enable row level security;
alter table public.resultado enable row level security;
alter table public.consulta_producto enable row level security;
alter table public.reporte enable row level security;
alter table public.incidencia enable row level security;
