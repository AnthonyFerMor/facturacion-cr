-- Ningún usuario llega a las credenciales, ni a las de su propio emisor. Si esto falla,
-- un navegador con sesión podría bajar la llave cifrada o cambiarla por otra.
begin;
select plan(10);

-- Ana, su emisor y sus credenciales. Los valores son inventados y no están cifrados:
-- aquí se prueba quién llega a la tabla, no el cifrado.
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'ana@ejemplo.test');

insert into public.emisores
  (id, usuario_id, tipo_identificacion, numero_identificacion, nombre, correo, actividad_economica)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
   '01', '000000001', 'Ana Ejemplo', 'ana@ejemplo.test', '000000');

-- El servidor guarda, lee y reemplaza.
set local role service_role;
select lives_ok(
  $$ insert into public.credenciales_hacienda
       (emisor_id, ambiente, usuario, contrasena, llave, pin, certificado_vence_en)
     values
       ('aaaaaaaa-0000-4000-8000-000000000001', 'simulado', 'u', 'c', 'l', 'p', '2030-01-01') $$,
  'El servidor guarda las credenciales'
);

select lives_ok(
  $$ update public.credenciales_hacienda set pin = 'p2' $$,
  'El servidor reemplaza las credenciales'
);

select throws_ok(
  $$ insert into public.credenciales_hacienda
       (emisor_id, ambiente, usuario, contrasena, llave, pin, certificado_vence_en)
     values
       ('aaaaaaaa-0000-4000-8000-000000000001', 'simulado', 'u', 'c', 'l', 'p', '2030-01-01') $$,
  '23505',
  null,
  'Un emisor tiene un solo juego de credenciales por ambiente'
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
  'select 1 from public.credenciales_hacienda',
  '42501',
  null,
  'Ana no lee las credenciales de su propio emisor'
);

select throws_ok(
  $$ insert into public.credenciales_hacienda
       (emisor_id, ambiente, usuario, contrasena, llave, pin, certificado_vence_en)
     values
       ('aaaaaaaa-0000-4000-8000-000000000001', 'pruebas', 'u', 'c', 'l', 'p', '2030-01-01') $$,
  '42501',
  null,
  'Ana no guarda credenciales sin pasar por el servidor'
);

select throws_ok(
  $$ update public.credenciales_hacienda set llave = 'otra' $$,
  '42501',
  null,
  'Ana no cambia las credenciales'
);

select throws_ok(
  'delete from public.credenciales_hacienda',
  '42501',
  null,
  'Ana no borra las credenciales'
);

-- Sin sesión tampoco.
set local role anon;
select throws_ok(
  'select 1 from public.credenciales_hacienda',
  '42501',
  null,
  'Sin sesión no se leen credenciales'
);
reset role;

-- La segunda barrera: aunque alguien agregue un permiso por error, RLS niega todo.
grant select on public.credenciales_hacienda to authenticated;
set local role authenticated;
select is_empty(
  'select 1 from public.credenciales_hacienda',
  'Con un permiso de más, RLS sigue sin mostrarle filas a Ana'
);
reset role;

select policies_are(
  'public',
  'credenciales_hacienda',
  array[]::name[],
  'La tabla no tiene políticas'
);

select * from finish();
rollback;
