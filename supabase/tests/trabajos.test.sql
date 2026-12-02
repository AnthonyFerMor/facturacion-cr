-- La cola de trabajos es solo del servidor, entrega los trabajos en orden y no deja
-- ninguno tomado para siempre. Si esto falla, una sesión de usuario podría leer o
-- mover trabajos de otro emisor, o un comprobante podría quedar sin enviarse.
begin;
select plan(21);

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
select is(has_function_privilege('authenticated', 'public.cerrar_trabajo(uuid, integer)', 'execute'), false,
  'Un usuario con sesión no puede cerrar trabajos');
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
