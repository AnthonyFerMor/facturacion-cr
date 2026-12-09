-- Credenciales de Hacienda de un emisor en un ambiente. Los cuatro datos llegan ya
-- cifrados desde el servidor (decisión 0005): la base nunca ve el valor original.
create table public.credenciales_hacienda (
  emisor_id uuid not null references public.emisores (id) on delete cascade,
  ambiente text not null check (ambiente in ('simulado', 'pruebas')),
  usuario text not null,
  contrasena text not null,
  -- El archivo .p12 completo, cifrado.
  llave text not null,
  pin text not null,
  -- Sin cifrar: sirve para avisar antes de que venza y no permite firmar.
  certificado_vence_en timestamptz not null,
  primary key (emisor_id, ambiente)
);

-- Solo el servidor llega a la tabla, con la service role. Un usuario no tiene permisos
-- ni políticas, ni siquiera sobre las credenciales de su propio emisor.
revoke all on table public.credenciales_hacienda from anon, authenticated, service_role;
grant select, insert, update on table public.credenciales_hacienda to service_role;

-- Sin políticas, RLS niega todo aunque alguien agregue un permiso por error.
alter table public.credenciales_hacienda enable row level security;
