-- An incident a person reported has to keep its owner (check origen = 'monitoreo' or
-- perfil_id is not null), so `on delete set null` made deleting such an account fail.
-- Deleting an account now deletes the incidents it reported, like its queries and orders.

alter table public.incidencia drop constraint incidencia_perfil_id_fkey;
alter table public.incidencia
  add constraint incidencia_perfil_id_fkey
  foreign key (perfil_id) references public.perfil (id) on delete cascade;
