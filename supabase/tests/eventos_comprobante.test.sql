-- La bitácora dice qué pasó con cada comprobante. Si esto falla, una persona podría leer la
-- de otra, alguien podría borrar lo que pasó o un cambio quedaría sin anotar.
begin;
select plan(17);

-- Dos emisores con un comprobante en cola cada uno, con datos inventados.
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'ana@ejemplo.test'),
  ('22222222-2222-4222-8222-222222222222', 'beto@ejemplo.test');
insert into public.emisores
  (id, usuario_id, tipo_identificacion, numero_identificacion, nombre, correo, actividad_economica)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
   '01', '000000001', 'Ana Ejemplo', 'ana@ejemplo.test', '000000'),
  ('bbbbbbbb-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222',
   '01', '000000002', 'Beto Ejemplo', 'beto@ejemplo.test', '000000');
insert into public.clientes (id, emisor_id, numero_identificacion, nombre, correo)
select id, id, 'US1', 'Cliente', 'cliente@ejemplo.test' from public.emisores
where id in ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002');
insert into public.comprobantes
  (id, emisor_id, cliente_id, estado, ambiente, consecutivo, fecha_emision, codigo_seguridad,
   tipo_cambio, emisor_tipo_identificacion, emisor_numero_identificacion, emisor_nombre,
   emisor_correo, emisor_actividad_economica, receptor_tipo_identificacion,
   receptor_numero_identificacion, receptor_nombre, receptor_correo, total_serv_exentos,
   total_exento, total_venta, total_venta_neta, total_impuesto, total_comprobante)
select
  comprobante.id, emisor.id, emisor.id, 'en_cola', 'simulado', '00100001090000000001', now(),
  '12345678', 445.67, '01', emisor.numero_identificacion, emisor.nombre,
  emisor.correo, '000000', '05', 'US1', 'Cliente', 'cliente@ejemplo.test', 100,
  100, 100, 100, 0, 100
from (values
  ('a0000000-0000-4000-8000-000000000001'::uuid, 'aaaaaaaa-0000-4000-8000-000000000001'::uuid),
  ('b0000000-0000-4000-8000-000000000001'::uuid, 'bbbbbbbb-0000-4000-8000-000000000002'::uuid)
) as comprobante (id, emisor_id)
join public.emisores emisor on emisor.id = comprobante.emisor_id;

-- El servidor mueve el de Ana y anota lo que contesta Hacienda.
set local role service_role;
update public.comprobantes set clave = '50613122600000000000100100001090000000001112345678'
where id = 'a0000000-0000-4000-8000-000000000001';
select lives_ok(
  $$ insert into public.eventos_comprobante (comprobante_id, tipo, resultado, detalle)
     values ('a0000000-0000-4000-8000-000000000001', 'envio', 'sin-respuesta', 'Código HTTP 500') $$,
  'El servidor anota una llamada a Hacienda');
update public.comprobantes set estado = 'error', mensaje = 'Hacienda no respondió.'
where id = 'a0000000-0000-4000-8000-000000000001';
select results_eq(
  $$ select tipo, resultado, detalle from public.eventos_comprobante
     where comprobante_id = 'a0000000-0000-4000-8000-000000000001' order by id $$,
  $$ values ('firma', 'firmado', null),
            ('envio', 'sin-respuesta', 'Código HTTP 500'),
            ('estado', 'error', 'Hacienda no respondió.') $$,
  'La firma y el cambio de estado, con su motivo, se anotan solos');

-- Guardar otra cosa no es un cambio de estado.
update public.comprobantes set mensaje = 'Otro texto'
where id = 'a0000000-0000-4000-8000-000000000001';
select results_eq(
  $$ select count(*)::int from public.eventos_comprobante
     where comprobante_id = 'a0000000-0000-4000-8000-000000000001' $$,
  array[3], 'Un cambio que no es de estado no agrega nada');

-- Reintentar: vuelve a la cola con un trabajo nuevo.
delete from public.trabajos where comprobante_id = 'a0000000-0000-4000-8000-000000000001';
update public.comprobantes set estado = 'en_cola', mensaje = null
where id = 'a0000000-0000-4000-8000-000000000001';
select results_eq(
  $$ select t.tipo, t.paso, e.resultado, e.detalle
     from public.trabajos t join public.eventos_comprobante e using (comprobante_id)
     where t.comprobante_id = 'a0000000-0000-4000-8000-000000000001'
     order by e.id desc limit 1 $$,
  $$ values ('enviar', 0, 'en_cola', null::text) $$,
  'Al volver a la cola se crea otro trabajo enviar, y también se anota');

select throws_ok(
  $$ insert into public.eventos_comprobante (comprobante_id, tipo, resultado)
     values ('a0000000-0000-4000-8000-000000000001', 'otro', 'algo') $$,
  '23514', null, 'Un tipo de evento desconocido no entra');
select throws_ok(
  $$ update public.eventos_comprobante set resultado = 'aceptado' $$,
  '42501', null, 'Ni el servidor cambia lo que ya está anotado');
select throws_ok(
  'delete from public.eventos_comprobante',
  '42501', null, 'Ni el servidor lo borra');
insert into public.eventos_comprobante (comprobante_id, tipo, resultado)
values ('b0000000-0000-4000-8000-000000000001', 'envio', 'recibido');
reset role;

-- Sesión de Ana.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}',
  true
);
select results_eq(
  'select count(*)::int, count(distinct comprobante_id)::int from public.eventos_comprobante',
  'values (4, 1)', 'Ana ve la bitácora de su comprobante y nada del de Beto');
select throws_ok(
  $$ insert into public.eventos_comprobante (comprobante_id, tipo, resultado)
     values ('a0000000-0000-4000-8000-000000000001', 'consulta', 'aceptado') $$,
  '42501', null, 'Ana no anota nada');
select throws_ok(
  $$ update public.eventos_comprobante set resultado = 'aceptado' $$,
  '42501', null, 'Ana no cambia lo anotado');
select throws_ok(
  'delete from public.eventos_comprobante',
  '42501', null, 'Ana no borra lo anotado');

-- Sin sesión no se lee nada.
set local role anon;
select throws_ok(
  'select 1 from public.eventos_comprobante',
  '42501', null, 'Sin sesión no se lee la bitácora');
reset role;

-- La segunda barrera: aunque alguien agregue un permiso por error, no hay política que deje
-- escribir.
grant insert, update, delete on public.eventos_comprobante to authenticated;
set local role authenticated;
select throws_ok(
  $$ insert into public.eventos_comprobante (comprobante_id, tipo, resultado)
     values ('a0000000-0000-4000-8000-000000000001', 'consulta', 'aceptado') $$,
  '42501', null, 'Con un permiso de más, RLS sigue sin dejar escribir');
select is_empty(
  $$ update public.eventos_comprobante set resultado = 'aceptado' returning 1 $$,
  'Ni cambiar');
select is_empty(
  'delete from public.eventos_comprobante returning 1',
  'Ni borrar');
reset role;
select policies_are(
  'public', 'eventos_comprobante', array['El dueño ve la bitácora de sus comprobantes'],
  'La única política es la de lectura');

-- Con la cuenta se va su bitácora.
delete from auth.users where id = '11111111-1111-4111-8111-111111111111';
select results_eq(
  $$ select distinct comprobante_id from public.eventos_comprobante
     where comprobante_id::text like 'a0000000%' or comprobante_id::text like 'b0000000%' $$,
  $$ values ('b0000000-0000-4000-8000-000000000001'::uuid) $$,
  'Al borrar la cuenta de Ana se va su bitácora y queda la de Beto');

select * from finish();
rollback;
