-- La cola de trabajos es solo del servidor, entrega los trabajos en orden y no deja
-- ninguno tomado para siempre. Si esto falla, una sesión de usuario podría leer o
-- mover trabajos de otro emisor, o un comprobante podría quedar sin enviarse.
begin;
select plan(31);

-- Nadie con sesión, ni sin ella, llega a la tabla ni a las funciones.
select is(has_table_privilege('authenticated', 'public.trabajos', 'select'), false,
  'Un usuario con sesión no puede leer la cola');
select is(has_table_privilege('anon', 'public.trabajos', 'select'), false,
  'Una visita sin sesión no puede leer la cola');
select is(has_table_privilege('authenticated', 'public.trabajos', 'insert'), false,
  'Un usuario con sesión no puede crear trabajos');
select is(has_function_privilege('authenticated', 'public.tomar_trabajos(integer)', 'execute'), false,
  'Un usuario con sesión no puede tomar trabajos');
select is(has_function_privilege('anon', 'public.tomar_trabajos(integer)', 'execute'), false,
  'Una visita sin sesión no puede tomar trabajos');
select is(
  has_function_privilege('authenticated', 'public.cerrar_trabajo(uuid, integer, text, text, text, integer, integer)', 'execute'),
  false, 'Un usuario con sesión no puede cerrar trabajos');
select is(
  has_function_privilege('authenticated', 'public.reprogramar_trabajo(uuid, integer, text, integer)', 'execute'),
  false, 'Un usuario con sesión no puede reprogramar trabajos');
select is(has_function_privilege('authenticated', 'public.llamar_al_procesador()', 'execute'), false,
  'Un usuario con sesión no puede disparar la llamada que lleva el secreto');
select is(has_function_privilege('service_role', 'public.tomar_trabajos(integer)', 'execute'), true,
  'El servidor sí puede tomar trabajos');

-- Tres trabajos: uno vencido hace una hora, uno vencido hace un minuto y uno para mañana.
insert into public.trabajos (id, tipo, proximo_intento) values
  ('00000000-0000-4000-8000-000000000001', 'enviar', now() - interval '1 minute'),
  ('00000000-0000-4000-8000-000000000002', 'enviar', now() - interval '1 hour'),
  ('00000000-0000-4000-8000-000000000003', 'consultar', now() + interval '1 day');

select results_eq(
  $$ select id from public.tomar_trabajos(1) $$,
  $$ values ('00000000-0000-4000-8000-000000000002'::uuid) $$,
  'Primero sale el trabajo que lleva más tiempo vencido'
);

select results_eq(
  $$ select intentos, tomado_hasta = now() + interval '2 minutes'
     from public.trabajos where id = '00000000-0000-4000-8000-000000000002' $$,
  $$ values (1, true) $$,
  'El trabajo tomado cuenta un intento y queda tomado por dos minutos'
);

select results_eq(
  $$ select id from public.tomar_trabajos(10) $$,
  $$ values ('00000000-0000-4000-8000-000000000001'::uuid) $$,
  'No se entrega el que ya está tomado ni el que todavía no vence'
);

-- Cerrar y reprogramar piden el número de intento de quien tomó el trabajo.
select is(
  public.cerrar_trabajo('00000000-0000-4000-8000-000000000002', 7), false,
  'Un intento que no es el dueño no cierra el trabajo');
select is(
  public.cerrar_trabajo('00000000-0000-4000-8000-000000000002', 1), true,
  'El intento dueño cierra el trabajo');
select is(
  public.cerrar_trabajo('00000000-0000-4000-8000-000000000002', 1), false,
  'Un trabajo ya cerrado no se cierra otra vez');

select is(
  public.reprogramar_trabajo('00000000-0000-4000-8000-000000000001', 1, 'Hacienda no respondió.', 30),
  'pendiente', 'Un trabajo que falla con intentos de sobra vuelve a la cola');

select results_eq(
  $$ select proximo_intento = now() + interval '30 seconds', tomado_hasta is null, ultimo_error
     from public.trabajos where id = '00000000-0000-4000-8000-000000000001' $$,
  $$ values (true, true, 'Hacienda no respondió.') $$,
  'Queda libre, para dentro de la espera pedida y con su error'
);

-- Un trabajo en su último intento cuyo procesador murió: el plazo ya venció.
insert into public.trabajos (id, tipo, intentos, max_intentos, tomado_hasta) values
  ('00000000-0000-4000-8000-000000000004', 'enviar', 2, 2, now() - interval '1 second');

select is_empty(
  $$ select id from public.tomar_trabajos(10) $$,
  'Un trabajo sin intentos de sobra no se vuelve a entregar'
);

select results_eq(
  $$ select estado, ultimo_error from public.trabajos
     where id = '00000000-0000-4000-8000-000000000004' $$,
  $$ values ('fallido', 'El procesador no terminó el trabajo a tiempo.') $$,
  'Queda como fallido, con el motivo'
);

-- Los trabajos que siguen a un comprobante. Los tres están emitidos y en `en_cola`.
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'ana@ejemplo.test');
insert into public.emisores
  (id, usuario_id, tipo_identificacion, numero_identificacion, nombre, correo, actividad_economica)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
   '01', '000000001', 'Ana Ejemplo', 'ana@ejemplo.test', '000000');
insert into public.clientes (id, emisor_id, numero_identificacion, nombre, correo) values
  ('aaaaaaaa-0000-4000-8000-00000000000c', 'aaaaaaaa-0000-4000-8000-000000000001',
   'US1', 'Cliente de Ana', 'cliente-ana@ejemplo.test');
insert into public.comprobantes
  (id, emisor_id, cliente_id, estado, ambiente, consecutivo, fecha_emision, codigo_seguridad,
   tipo_cambio, emisor_tipo_identificacion, emisor_numero_identificacion, emisor_nombre,
   emisor_correo, emisor_actividad_economica, receptor_tipo_identificacion,
   receptor_numero_identificacion, receptor_nombre, receptor_correo, total_serv_exentos,
   total_exento, total_venta, total_venta_neta, total_impuesto, total_comprobante)
select
  ('a0000000-0000-4000-8000-00000000000' || numero)::uuid,
  'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000c',
  'en_cola', 'simulado', '0010000109000000000' || numero, now(), '12345678',
  445.67, '01', '000000001', 'Ana Ejemplo',
  'ana@ejemplo.test', '000000', '05',
  'US1', 'Cliente de Ana', 'cliente-ana@ejemplo.test', 100,
  100, 100, 100, 0, 100
from generate_series(1, 3) as numero;

-- Un trabajo por comprobante, tomado por el segundo intento.
insert into public.trabajos (id, tipo, comprobante_id, intentos, max_intentos, tomado_hasta)
select
  ('10000000-0000-4000-8000-00000000000' || numero)::uuid, 'enviar',
  ('a0000000-0000-4000-8000-00000000000' || numero)::uuid, 2, 2, now() + interval '1 minute'
from generate_series(1, 3) as numero;

-- Si el procesador muriera entre cerrar el trabajo, cambiar el estado y dejar el paso que
-- sigue, el comprobante quedaría enviado y sin nadie que lo consulte: va todo junto.
set local role service_role;
select is(
  public.cerrar_trabajo('10000000-0000-4000-8000-000000000001', 1, 'enviado', null, 'consultar', 0, 5),
  false, 'Un intento que ya no es el dueño no cierra');
select results_eq(
  $$ select c.estado, t.estado, (select count(*)::int from public.trabajos where comprobante_id = c.id)
     from public.comprobantes c join public.trabajos t on t.comprobante_id = c.id
     where c.id = 'a0000000-0000-4000-8000-000000000001' $$,
  $$ values ('en_cola', 'pendiente', 1) $$,
  'Tampoco mueve el comprobante ni deja un paso nuevo');
select is(
  public.cerrar_trabajo('10000000-0000-4000-8000-000000000001', 2, 'enviado', null, 'consultar', 3, 5),
  true, 'El dueño cierra con el resultado del paso');
select results_eq(
  $$ select c.estado, t.tipo, t.paso, t.intentos, t.proximo_intento = now() + interval '5 seconds'
     from public.comprobantes c
     join public.trabajos t on t.comprobante_id = c.id and t.estado = 'pendiente'
     where c.id = 'a0000000-0000-4000-8000-000000000001' $$,
  $$ values ('enviado', 'consultar', 3, 0, true) $$,
  'Queda en el estado nuevo, con un solo paso pendiente para dentro de la espera');
select throws_ok(
  $$ select public.cerrar_trabajo('10000000-0000-4000-8000-000000000002', 2, 'aceptado') $$,
  '23514', null, 'Un estado que no va no se guarda');
select is(
  (select estado from public.trabajos where id = '10000000-0000-4000-8000-000000000002'),
  'pendiente', 'Y el trabajo sigue pendiente: no se da por hecho lo que no se guardó');

-- Un trabajo que agota sus intentos no deja el comprobante esperando para siempre.
select public.reprogramar_trabajo('10000000-0000-4000-8000-000000000002', 2, 'La base no respondió.', 30);
reset role;
update public.trabajos set tomado_hasta = now() - interval '1 second'
where id = '10000000-0000-4000-8000-000000000003';
set local role service_role;
select public.tomar_trabajos(1);
reset role;
select results_eq(
  $$ select estado, mensaje from public.comprobantes
     where id in ('a0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000003') $$,
  $$ values ('error', 'La app no pudo terminar el envío. Reintente más tarde.'),
            ('error', 'La app no pudo terminar el envío. Reintente más tarde.') $$,
  'El comprobante pasa a error si el último intento falla o si su procesador muere');

-- Un trabajo de otro tipo no dice nada del envío, y uno de más no toca lo ya resuelto.
insert into public.trabajos (tipo, comprobante_id, intentos, max_intentos, tomado_hasta) values
  ('otro', 'a0000000-0000-4000-8000-000000000001', 1, 1, now() - interval '1 second');
select public.tomar_trabajos(1);
select is(
  (select estado from public.comprobantes where id = 'a0000000-0000-4000-8000-000000000001'),
  'enviado', 'Un trabajo fallido de otro tipo no mueve el comprobante');
update public.comprobantes set estado = 'aceptado' where id = 'a0000000-0000-4000-8000-000000000001';
insert into public.trabajos (tipo, comprobante_id, intentos, max_intentos, tomado_hasta) values
  ('consultar', 'a0000000-0000-4000-8000-000000000001', 1, 1, now() - interval '1 second');
select public.tomar_trabajos(1);
select is(
  (select estado from public.comprobantes where id = 'a0000000-0000-4000-8000-000000000001'),
  'aceptado', 'Un trabajo de más que falla no mueve un comprobante aceptado');

-- El procesador pide uno y ejecuta uno: si la base tomara más, los demás perderían un intento
-- sin correr. Pasaba con las estadísticas de una cola vacía, que es como suele estar.
delete from public.trabajos;
analyze public.trabajos;
insert into public.trabajos (tipo) values ('enviar'), ('enviar'), ('enviar');
select is(
  (select count(*) from public.tomar_trabajos(1)), 1::bigint,
  'Con límite uno toma uno solo, aunque haya otros vencidos');

-- La llamada de pg_cron al procesador.
select results_eq(
  $$ select schedule from cron.job where jobname = 'procesar-trabajos' $$,
  $$ values ('* * * * *') $$,
  'pg_cron llama al procesador cada minuto'
);

-- Con la dirección y el secreto en Vault, la llamada sale con el secreto en el
-- encabezado y con 30 segundos de espera. La transacción se deshace al final,
-- así que pg_net nunca llega a enviarla.
select vault.create_secret('http://procesador.test/api/trabajos/procesar', 'procesador_url');
select vault.create_secret('secreto-de-prueba', 'procesador_secreto');
select public.llamar_al_procesador();

select results_eq(
  $$ select url, headers ->> 'Authorization', timeout_milliseconds from net.http_request_queue $$,
  $$ values ('http://procesador.test/api/trabajos/procesar', 'Bearer secreto-de-prueba', 30000) $$,
  'La llamada lleva el secreto de Vault y espera 30 segundos'
);

select * from finish();
rollback;
