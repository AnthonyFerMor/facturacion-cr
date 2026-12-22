-- Lo que recibió el simulador es solo del servidor: cada fila tiene una factura entera.
-- Si esto falla, una sesión podría leer las de otro emisor o fingir que una llegó.
begin;
select plan(11);

-- Ana y su emisor, con datos inventados.
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'ana@ejemplo.test');

insert into public.emisores
  (id, usuario_id, tipo_identificacion, numero_identificacion, nombre, correo, actividad_economica)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
   '01', '000000001', 'Ana Ejemplo', 'ana@ejemplo.test', '000000');

set local role service_role;
select lives_ok(
  $$ insert into public.recepciones_simuladas (clave, emisor_id, xml, recibido_en)
     values ('clave-de-ana', 'aaaaaaaa-0000-4000-8000-000000000001', '<a/>', now()) $$,
  'El servidor guarda lo que recibe'
);

select throws_ok(
  $$ insert into public.recepciones_simuladas (clave, emisor_id, xml, recibido_en)
     values ('clave-de-ana', 'aaaaaaaa-0000-4000-8000-000000000001', '<b/>', now()) $$,
  '23505',
  null,
  'Una clave se recibe una sola vez'
);

select throws_ok(
  $$ update public.recepciones_simuladas set xml = '<b/>' $$,
  '42501',
  null,
  'Ni el servidor cambia lo que ya recibió'
);
reset role;

-- Sesión de Ana, la dueña del emisor.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}',
  true
);

select throws_ok(
  'select 1 from public.recepciones_simuladas',
  '42501',
  null,
  'Ana no lee lo recibido'
);

select throws_ok(
  $$ insert into public.recepciones_simuladas (clave, emisor_id, xml, recibido_en)
     values ('otra-clave', 'aaaaaaaa-0000-4000-8000-000000000001', '<a/>', now()) $$,
  '42501',
  null,
  'Ana no finge que una factura llegó'
);

select throws_ok(
  'update public.recepciones_simuladas set recibido_en = now()',
  '42501',
  null,
  'Ana no cambia lo recibido'
);

select throws_ok(
  'delete from public.recepciones_simuladas',
  '42501',
  null,
  'Ana no borra lo recibido'
);

-- Sin sesión tampoco.
set local role anon;
select throws_ok(
  'select 1 from public.recepciones_simuladas',
  '42501',
  null,
  'Sin sesión no se lee lo recibido'
);
reset role;

-- La segunda barrera: aunque alguien agregue un permiso por error, RLS niega todo.
grant select on public.recepciones_simuladas to authenticated;
set local role authenticated;
select is_empty(
  'select 1 from public.recepciones_simuladas',
  'Con un permiso de más, RLS sigue sin mostrarle filas a Ana'
);
reset role;

select policies_are(
  'public',
  'recepciones_simuladas',
  array[]::name[],
  'La tabla no tiene políticas'
);

-- La limpieza de la demo borra emisores: sus facturas simuladas se van con ellos.
delete from public.emisores where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select is_empty(
  $$ select 1 from public.recepciones_simuladas where clave = 'clave-de-ana' $$,
  'Al borrar el emisor se borra lo que recibió el simulador'
);

select * from finish();
rollback;
