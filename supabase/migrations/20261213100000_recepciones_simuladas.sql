-- Lo que recibió el simulador de Hacienda (decisión 0002). Enviar y consultar son
-- trabajos distintos que pueden correr en procesos distintos, así que el simulador no
-- puede recordarlo en memoria. El ambiente de pruebas no usa esta tabla.
create table public.recepciones_simuladas (
  -- La clave lleva la cédula del emisor: dos emisores no arman la misma. Es también lo
  -- que frena un envío repetido, aunque los dos lleguen a la vez.
  clave text primary key,
  emisor_id uuid not null references public.emisores (id) on delete cascade,
  -- El XML firmado, como llegó. De ahí salen el caso de prueba y los datos de la respuesta.
  xml text not null,
  -- Lo pone la app, con el mismo reloj que después calcula en qué estado va.
  recibido_en timestamptz not null
);

create index recepciones_simuladas_emisor_id_idx on public.recepciones_simuladas (emisor_id);

-- Solo el servidor llega a la tabla, con la service role, y no cambia lo que ya recibió.
revoke all on table public.recepciones_simuladas from anon, authenticated, service_role;
grant select, insert on table public.recepciones_simuladas to service_role;

-- Sin políticas, RLS niega todo aunque alguien agregue un permiso por error.
alter table public.recepciones_simuladas enable row level security;
