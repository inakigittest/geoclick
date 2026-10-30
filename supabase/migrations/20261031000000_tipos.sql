-- GeoClick! data model (ES2 report, Anexo A), step 2.0: extensions and types.
-- Names follow the report so the frontend's types (web/src/domain/types.ts) map 1:1.

create extension if not exists postgis with schema extensions;

create type public.tipo_cuenta as enum ('persona', 'organizacion');
create type public.rol as enum ('usuario', 'admin_org', 'admin');
-- An account exists from sign-up, but only works once package x is paid (P1).
create type public.estado_cuenta as enum ('pendiente_pago', 'activa', 'suspendida');

create type public.estado_consulta as enum ('pendiente', 'procesando', 'completada', 'parcial', 'fallida');
create type public.estado_producto as enum ('pendiente', 'listo', 'desde_cache', 'no_disponible');
create type public.grupo_tarea as enum ('rapida', 'historica');

create type public.tipo_movimiento as enum ('compra', 'asignacion', 'consumo', 'devolucion');

create type public.proposito_orden as enum ('alta', 'recarga');
create type public.beneficiario_orden as enum ('cuenta', 'organizacion');
create type public.pasarela_pago as enum ('flow', 'khipu');
create type public.modo_pago as enum ('simulado', 'sandbox', 'produccion');
create type public.estado_orden as enum ('pendiente', 'pagada', 'rechazada', 'anulada');

create type public.estado_proveedor as enum ('operativo', 'degradado', 'no_disponible');

create type public.origen_incidencia as enum ('usuario', 'monitoreo');
create type public.prioridad_incidencia as enum ('P1', 'P2', 'P3', 'P4');
create type public.estado_incidencia as enum ('abierta', 'en_curso', 'resuelta', 'cerrada');
