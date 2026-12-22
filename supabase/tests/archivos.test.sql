-- Los archivos de los comprobantes son solo del servidor. Si esto falla, una sesión podría
-- bajar las facturas de otro emisor o cambiar un XML ya firmado.
begin;
select plan(4);

select results_eq(
  $$ select public from storage.buckets where id = 'comprobantes' $$,
  array[false], 'El bucket existe y es privado');

insert into storage.objects (bucket_id, name) values ('comprobantes', 'emisor/clave.xml');

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}',
  true
);
select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'comprobantes' $$,
  'Una sesión no ve ningún archivo');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('comprobantes', 'emisor/otra.xml') $$,
  '42501', null, 'Una sesión no sube un archivo');
select is_empty(
  $$ update storage.objects set name = 'emisor/movida.xml' where bucket_id = 'comprobantes' returning 1 $$,
  'Una sesión no mueve un archivo');

select * from finish();
rollback;
