-- Un borrador se emite una sola vez, con su número, y desde ahí no cambia. Si esto falla,
-- una persona podría ver o emitir facturas de otra, un mismo cobro podría salir en dos
-- facturas o un consecutivo podría repetirse o saltarse.
begin;
select plan(66);

-- Dos usuarios con emisor y un cliente cada uno, con datos inventados.
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'ana@ejemplo.test'),
  ('22222222-2222-4222-8222-222222222222', 'beto@ejemplo.test');

insert into public.emisores
  (id, usuario_id, tipo_identificacion, numero_identificacion, nombre, correo,
   codigo_postal, otras_senas, actividad_economica)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
   '01', '000000001', 'Ana Ejemplo', 'ana@ejemplo.test', '10101', 'Casa de Ana', '000000'),
  ('bbbbbbbb-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222',
   '01', '000000002', 'Beto Ejemplo', 'beto@ejemplo.test', '20101', 'Casa de Beto', '000000');

insert into public.clientes (id, emisor_id, numero_identificacion, nombre, correo) values
  ('aaaaaaaa-0000-4000-8000-00000000000c', 'aaaaaaaa-0000-4000-8000-000000000001',
   'US1', 'Cliente de Ana', 'cliente-ana@ejemplo.test'),
  ('bbbbbbbb-0000-4000-8000-00000000000c', 'bbbbbbbb-0000-4000-8000-000000000002',
   'US2', 'Cliente de Beto', 'cliente-beto@ejemplo.test');

-- Tres borradores de Ana y uno de Beto, cada uno con una línea de 2 × 50.
insert into public.comprobantes (id, emisor_id, cliente_id) values
  ('a0000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
   'aaaaaaaa-0000-4000-8000-00000000000c'),
  ('a0000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001',
   'aaaaaaaa-0000-4000-8000-00000000000c'),
  ('a0000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001',
   'aaaaaaaa-0000-4000-8000-00000000000c'),
  ('b0000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002',
   'bbbbbbbb-0000-4000-8000-00000000000c');

insert into public.lineas_comprobante
  (comprobante_id, numero, codigo_cabys, detalle, unidad_medida, cantidad, precio_unitario)
select id, 1, '8314300000000', 'Desarrollo de software', 'h', 2, 50
from public.comprobantes
where emisor_id in
  ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002');

-- Emite con los montos de una línea de 2 × 50, salvo que se pida otra cosa.
create function pg_temp.emitir(
  p_id uuid,
  p_emisor uuid default 'aaaaaaaa-0000-4000-8000-000000000001',
  p_codigo text default '12345678',
  p_monto numeric default 100,
  p_venta numeric default 100,
  p_impuesto numeric default 0,
  p_total numeric default 100
) returns public.comprobantes language sql as $$
  select public.emitir_comprobante(
    p_id, p_emisor, '2026-12-13T23:30:00-06:00', 445.67, p_codigo,
    jsonb_build_array(jsonb_build_object(
      'numero', 1, 'monto_total', p_monto, 'sub_total', p_monto, 'tarifa', 0,
      'impuesto', 0, 'monto_total_linea', p_monto)),
    p_venta, p_venta, p_venta, p_venta, p_impuesto, p_total)
$$;

-- Quién llega a qué.
select is(
  has_function_privilege('authenticated', 'public.emitir_comprobante(uuid, uuid, timestamptz, numeric, text, jsonb, numeric, numeric, numeric, numeric, numeric, numeric)', 'execute'),
  false, 'Una sesión no emite por su cuenta: los montos los calcula el servidor');
select is(
  has_function_privilege('anon', 'public.emitir_comprobante(uuid, uuid, timestamptz, numeric, text, jsonb, numeric, numeric, numeric, numeric, numeric, numeric)', 'execute'),
  false, 'Una visita sin sesión tampoco');
select is(has_table_privilege('anon', 'public.comprobantes', 'select'), false,
  'Sin sesión no se lee ningún comprobante');
select is(has_table_privilege('anon', 'public.lineas_comprobante', 'select'), false,
  'Sin sesión no se lee ninguna línea');
select is(has_table_privilege('anon', 'public.consecutivos', 'select'), false,
  'Sin sesión no se lee ninguna numeración');

-- Sesión de Ana, con los borradores.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}',
  true
);

select results_eq(
  'select count(*)::int, count(distinct emisor_id)::int from public.comprobantes',
  'values (3, 1)', 'Ana ve sus comprobantes y ninguno de Beto');
select results_eq(
  'select count(*)::int from public.lineas_comprobante', array[3],
  'Ana ve sus líneas y ninguna de Beto');

select lives_ok(
  $$ insert into public.comprobantes (cliente_id) values ('aaaaaaaa-0000-4000-8000-00000000000c') $$,
  'Ana crea un borrador sin decir de qué emisor es');
select throws_ok(
  $$ insert into public.comprobantes (cliente_id) values ('bbbbbbbb-0000-4000-8000-00000000000c') $$,
  '23503', null, 'Ana no le factura al cliente de Beto: al emitir se copiarían sus datos');
select throws_ok(
  $$ update public.comprobantes set cliente_id = 'bbbbbbbb-0000-4000-8000-00000000000c' $$,
  '23503', null, 'Ana tampoco cambia un borrador suyo al cliente de Beto');
select throws_ok(
  $$ insert into public.comprobantes (emisor_id, cliente_id)
     values ('bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-00000000000c') $$,
  '42501', null, 'Ana no crea un borrador en el emisor de Beto');
select throws_ok(
  $$ update public.comprobantes set estado = 'aceptado' $$,
  '42501', null, 'Ana no cambia el estado a mano');
select throws_ok(
  $$ update public.lineas_comprobante set monto_total = 1 $$,
  '42501', null, 'Ana no escribe los montos a mano');

select lives_ok(
  $$ insert into public.lineas_comprobante
       (comprobante_id, numero, codigo_cabys, detalle, unidad_medida, cantidad, precio_unitario)
     values ('a0000000-0000-4000-8000-000000000003', 2, '8313100000100', 'Consultoría', 'Sp', 1, 10) $$,
  'Ana suma una línea a su borrador');
select throws_ok(
  $$ insert into public.lineas_comprobante
       (comprobante_id, numero, codigo_cabys, detalle, unidad_medida, cantidad, precio_unitario)
     values ('b0000000-0000-4000-8000-000000000001', 2, '8313100000100', 'Colada', 'Sp', 1, 10) $$,
  '42501', null, 'Ana no suma una línea al borrador de Beto');
select throws_ok(
  $$ update public.lineas_comprobante set comprobante_id = 'b0000000-0000-4000-8000-000000000001', numero = 9
     where comprobante_id = 'a0000000-0000-4000-8000-000000000003' and numero = 2 $$,
  '42501', null, 'Ana no pasa una línea suya al borrador de Beto');

-- Para Ana, lo de Beto no existe: estos dos borrados no encuentran nada.
delete from public.lineas_comprobante where numero = 1 and comprobante_id::text like 'b%';
delete from public.comprobantes where id::text like 'b%';
select throws_ok(
  'insert into public.consecutivos values (''aaaaaaaa-0000-4000-8000-000000000001'', ''simulado'', ''09'', ''001'', ''00001'', 7)',
  '42501', null, 'Ana no toca la numeración');
reset role;
select results_eq(
  $$ select count(*)::int from public.comprobantes c join public.lineas_comprobante l on l.comprobante_id = c.id
     where c.id = 'b0000000-0000-4000-8000-000000000001' $$,
  array[1], 'El borrador de Beto sigue entero');

-- Emite el servidor.
set local role service_role;
select throws_ok(
  $$ select pg_temp.emitir('b0000000-0000-4000-8000-000000000001') $$,
  'P0002', null, 'El comprobante tiene que ser del emisor que dice el servidor');

select results_eq(
  $$ select estado, ambiente, consecutivo, fecha_emision, codigo_seguridad, tipo_cambio, clave
     from pg_temp.emitir('a0000000-0000-4000-8000-000000000001') $$,
  $$ values ('en_cola', 'simulado', '00100001090000000001', '2026-12-14 05:30:00+00'::timestamptz,
             '12345678', 445.67::numeric(18, 5), null::text) $$,
  'El primero de la serie lleva el número 1');
select results_eq(
  $$ select emisor_tipo_identificacion, emisor_numero_identificacion, emisor_nombre, emisor_correo,
       emisor_codigo_postal, emisor_otras_senas, emisor_actividad_economica,
       receptor_tipo_identificacion, receptor_numero_identificacion, receptor_nombre,
       receptor_correo, receptor_otras_senas
     from public.comprobantes where id = 'a0000000-0000-4000-8000-000000000001' $$,
  $$ values ('01', '000000001', 'Ana Ejemplo', 'ana@ejemplo.test', '10101', 'Casa de Ana',
             '000000', '05', 'US1', 'Cliente de Ana', 'cliente-ana@ejemplo.test', null::text) $$,
  'Guarda la copia del emisor y del cliente');
select results_eq(
  $$ select monto_total, sub_total, tarifa, impuesto, monto_total_linea
     from public.lineas_comprobante where comprobante_id = 'a0000000-0000-4000-8000-000000000001' $$,
  $$ values (100::numeric(18, 5), 100::numeric(18, 5), 0::numeric(4, 2), 0::numeric(18, 5),
             100::numeric(18, 5)) $$,
  'Guarda los montos de la línea');

-- La segunda llamada trae otro código: si emitiera o pisara algo, se vería.
select results_eq(
  $$ select consecutivo, codigo_seguridad
     from pg_temp.emitir('a0000000-0000-4000-8000-000000000001', p_codigo => '99999999') $$,
  $$ values ('00100001090000000001', '12345678') $$,
  'Emitir otra vez devuelve el que ya estaba emitido');
select results_eq(
  $$ select ultimo_numero from public.consecutivos
     where emisor_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  array[1::bigint], 'La segunda llamada no gasta un número');
-- Un comprobante emitido sin trabajo no se enviaría nunca, y con dos se enviaría dos veces.
select results_eq(
  $$ select tipo, estado, paso, proximo_intento <= now() from public.trabajos
     where comprobante_id = 'a0000000-0000-4000-8000-000000000001' $$,
  $$ values ('enviar', 'pendiente', 0, true) $$,
  'Emitir crea el trabajo que lo envía, uno solo y para ya');

-- El código de seguridad se revisa al guardar, cuando el número ya está reservado.
select throws_ok(
  $$ select pg_temp.emitir('a0000000-0000-4000-8000-000000000002', p_codigo => '123') $$,
  '23514', null, 'Una emisión que falla después de reservar el número no emite');
select results_eq(
  $$ select c.estado, l.monto_total, s.ultimo_numero
     from public.comprobantes c
     join public.lineas_comprobante l on l.comprobante_id = c.id
     join public.consecutivos s on s.emisor_id = c.emisor_id
     where c.id = 'a0000000-0000-4000-8000-000000000002' $$,
  $$ values ('borrador', null::numeric(18, 5), 1::bigint) $$,
  'Sigue en borrador y el número volvió atrás');
select is_empty(
  $$ select 1 from public.trabajos where comprobante_id = 'a0000000-0000-4000-8000-000000000002' $$,
  'Una emisión que falla no deja un trabajo');

-- Los montos tienen que ser los de las líneas que hay ahora en el borrador.
select throws_ok(
  $$ select pg_temp.emitir('a0000000-0000-4000-8000-000000000002', p_monto => 99, p_venta => 99, p_total => 99) $$,
  '23514', null, 'No acepta un monto que no es cantidad por precio');
select throws_ok(
  $$ select pg_temp.emitir('a0000000-0000-4000-8000-000000000002', p_venta => 101) $$,
  '23514', null, 'No acepta una venta que no es la suma de las líneas');
select throws_ok(
  $$ select pg_temp.emitir('a0000000-0000-4000-8000-000000000002', p_impuesto => 1) $$,
  '23514', null, 'No acepta un impuesto que no es la suma de las líneas');
select throws_ok(
  $$ select pg_temp.emitir('a0000000-0000-4000-8000-000000000002', p_total => 101) $$,
  '23514', null, 'No acepta un total que no es la suma de las líneas');
select throws_ok(
  $$ select pg_temp.emitir('a0000000-0000-4000-8000-000000000003') $$,
  '23514', null, 'No emite si hay una línea que el servidor no calculó');
select throws_ok(
  $$ select public.emitir_comprobante(
       'a0000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001',
       '2026-12-13T23:30:00-06:00', 445.67, '12345678',
       '[{"numero": 1, "monto_total": 100, "sub_total": 100, "tarifa": 0, "impuesto": 0, "monto_total_linea": 100},
         {"numero": 2, "monto_total": 10, "sub_total": 10, "tarifa": 0, "impuesto": 0, "monto_total_linea": 10}]',
       110, 110, 110, 110, 0, 110) $$,
  '23514', null, 'No emite si falta una línea que el servidor sí calculó');
reset role;

delete from public.lineas_comprobante where comprobante_id = 'a0000000-0000-4000-8000-000000000003';
select throws_ok(
  $$ select pg_temp.emitir('a0000000-0000-4000-8000-000000000003', p_venta => 0, p_total => 0) $$,
  '23514', null, 'No emite un borrador sin líneas');

-- Cada serie cuenta por su lado.
select results_eq(
  $$ select consecutivo from pg_temp.emitir('a0000000-0000-4000-8000-000000000002') $$,
  array['00100001090000000002'], 'El siguiente toma el 2, sin hueco por las que fallaron');
select results_eq(
  $$ select consecutivo from pg_temp.emitir(
       'b0000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002') $$,
  array['00100001090000000001'], 'La numeración de Beto empieza en 1');

insert into public.lineas_comprobante
  (comprobante_id, numero, codigo_cabys, detalle, unidad_medida, cantidad, precio_unitario)
values ('a0000000-0000-4000-8000-000000000003', 1, '8314300000000', 'Desarrollo', 'h', 2, 50);
update public.emisores set sucursal = '000' where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select throws_ok(
  $$ select pg_temp.emitir('a0000000-0000-4000-8000-000000000003') $$,
  '23514', null, 'Con la sucursal en cero no se gasta un número que el SDK rechaza');
-- Sin la dirección no se puede armar el XML, y el número ya estaría gastado.
update public.emisores set sucursal = '001', codigo_postal = null
where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select throws_ok(
  $$ select pg_temp.emitir('a0000000-0000-4000-8000-000000000003') $$,
  '23514', 'Al emisor le falta la dirección.', 'Sin el código postal del emisor no emite');
update public.emisores set codigo_postal = '10101', otras_senas = null
where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select throws_ok(
  $$ select pg_temp.emitir('a0000000-0000-4000-8000-000000000003') $$,
  '23514', 'Al emisor le falta la dirección.', 'Sin las otras señas del emisor tampoco');
select throws_ok(
  $$ update public.emisores set codigo_postal = '10001' $$,
  '23514', null, 'Un código postal lleva provincia, cantón y distrito');
update public.emisores set otras_senas = 'Casa de Ana', ambiente = 'pruebas'
where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select results_eq(
  $$ select ambiente, consecutivo from pg_temp.emitir('a0000000-0000-4000-8000-000000000003') $$,
  $$ values ('pruebas', '00100001090000000001') $$,
  'El ambiente de pruebas no sigue la numeración del modo simulado');

-- Las copias no siguen a los datos de los que salieron.
update public.emisores set nombre = 'Otro nombre' where id = 'aaaaaaaa-0000-4000-8000-000000000001';
update public.clientes set nombre = 'Otro nombre' where id = 'aaaaaaaa-0000-4000-8000-00000000000c';
select results_eq(
  $$ select emisor_nombre, receptor_nombre from public.comprobantes
     where id = 'a0000000-0000-4000-8000-000000000001' $$,
  $$ values ('Ana Ejemplo', 'Cliente de Ana') $$,
  'Cambiar el emisor o el cliente no cambia lo emitido');

-- Un emitido no cambia. Se prueba sin cambiar de rol, con todos los permisos: lo que
-- frena es la base y no un permiso que falte.
select throws_ok(
  $$ update public.comprobantes set total_comprobante = 1 where id = 'a0000000-0000-4000-8000-000000000001' $$,
  '23001', null, 'No cambia el total');
select throws_ok(
  $$ update public.comprobantes set receptor_nombre = 'Otro' where id = 'a0000000-0000-4000-8000-000000000001' $$,
  '23001', null, 'No cambia la copia del cliente');
select throws_ok(
  $$ update public.comprobantes set receptor_otras_senas = 'Otra' where id = 'a0000000-0000-4000-8000-000000000001' $$,
  '23001', null, 'No se completa un dato que se emitió vacío');
select throws_ok(
  $$ update public.comprobantes set emisor_otras_senas = 'Otra' where id = 'a0000000-0000-4000-8000-000000000001' $$,
  '23001', null, 'No cambia la copia de la dirección');
select throws_ok(
  $$ update public.comprobantes set consecutivo = '00100001090000000009' where id = 'a0000000-0000-4000-8000-000000000001' $$,
  '23001', null, 'No cambia el consecutivo');
select throws_ok(
  $$ update public.comprobantes set estado = 'borrador' where id = 'a0000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'No vuelve a borrador con sus datos');
select throws_ok(
  $$ update public.comprobantes
     set estado = 'borrador', ambiente = null, consecutivo = null, fecha_emision = null,
       codigo_seguridad = null, tipo_cambio = null, emisor_tipo_identificacion = null,
       emisor_numero_identificacion = null, emisor_nombre = null, emisor_correo = null,
       emisor_actividad_economica = null, receptor_tipo_identificacion = null,
       receptor_numero_identificacion = null, receptor_nombre = null, receptor_correo = null,
       total_serv_exentos = null, total_exento = null, total_venta = null,
       total_venta_neta = null, total_impuesto = null, total_comprobante = null
     where id = 'a0000000-0000-4000-8000-000000000001' $$,
  '23001', null, 'Ni vaciándolos');
select throws_ok(
  $$ delete from public.comprobantes where id = 'a0000000-0000-4000-8000-000000000001' $$,
  '23001', null, 'No se borra');
select throws_ok(
  $$ update public.lineas_comprobante set detalle = 'Otro' where comprobante_id = 'a0000000-0000-4000-8000-000000000001' $$,
  '23001', null, 'No cambia una línea');
select throws_ok(
  $$ delete from public.lineas_comprobante where comprobante_id = 'a0000000-0000-4000-8000-000000000001' $$,
  '23001', null, 'No pierde una línea');
select throws_ok(
  $$ insert into public.lineas_comprobante
       (comprobante_id, numero, codigo_cabys, detalle, unidad_medida, cantidad, precio_unitario)
     values ('a0000000-0000-4000-8000-000000000001', 2, '8314300000000', 'Agregada', 'h', 1, 1) $$,
  '23001', null, 'No suma una línea');

-- Lo que sí sigue: el estado, y la clave una sola vez.
select lives_ok(
  $$ update public.comprobantes
     set clave = '50613122600000000000100100001090000000001112345678'
     where id = 'a0000000-0000-4000-8000-000000000001' $$,
  'Quien arma el XML escribe la clave');
select throws_ok(
  $$ update public.comprobantes
     set clave = '50613122600000000000100100001090000000001187654321'
     where id = 'a0000000-0000-4000-8000-000000000001' $$,
  '23001', null, 'La clave no se cambia por otra');
select lives_ok(
  $$ update public.comprobantes set estado = 'enviado' where id = 'a0000000-0000-4000-8000-000000000001' $$,
  'El estado sigue cambiando');
select lives_ok(
  $$ update public.comprobantes set estado = 'rechazado', mensaje = 'El motivo de Hacienda'
     where id = 'a0000000-0000-4000-8000-000000000001' $$,
  'El motivo se guarda junto con el estado');

-- Ana tampoco lo cambia desde su sesión, y sí borra un borrador con sus líneas.
set local role authenticated;
select throws_ok(
  $$ update public.comprobantes set mensaje = 'Otro motivo' $$,
  '42501', null, 'Ana no escribe el motivo a mano');
select results_eq(
  $$ select mensaje from public.comprobantes where id = 'a0000000-0000-4000-8000-000000000001' $$,
  array['El motivo de Hacienda'], 'Ana lee el motivo');
select throws_ok(
  $$ delete from public.comprobantes where id = 'a0000000-0000-4000-8000-000000000001' $$,
  '23001', null, 'Ana no borra un comprobante emitido');
select results_eq(
  'select ambiente, ultimo_numero from public.consecutivos order by ambiente',
  $$ values ('pruebas', 1::bigint), ('simulado', 2::bigint) $$,
  'Ana ve su numeración y no la de Beto');
insert into public.lineas_comprobante
  (comprobante_id, numero, codigo_cabys, detalle, unidad_medida, cantidad, precio_unitario)
select id, 1, '8314300000000', 'Desarrollo', 'h', 1, 1 from public.comprobantes where estado = 'borrador';
delete from public.comprobantes where estado = 'borrador';
select results_eq(
  $$ select (select count(*)::int from public.comprobantes), (select count(*)::int from public.lineas_comprobante) $$,
  'values (3, 3)', 'Ana borra su borrador y se van sus líneas');
reset role;

-- La cola apunta a un comprobante que existe.
select throws_ok(
  $$ insert into public.trabajos (tipo, comprobante_id) values ('enviar', 'c0000000-0000-4000-8000-000000000001') $$,
  '23503', null, 'Un trabajo no apunta a un comprobante que no existe');

-- Con la cuenta se va todo lo suyo, también lo emitido.
select lives_ok(
  $$ delete from auth.users where id = '11111111-1111-4111-8111-111111111111' $$,
  'Borrar la cuenta de Ana borra su emisor con lo emitido');
select results_eq(
  'select emisor_id from public.comprobantes where id::text like ''a0000000%'' or id::text like ''b0000000%''',
  $$ values ('bbbbbbbb-0000-4000-8000-000000000002'::uuid) $$,
  'Lo emitido por Beto sigue ahí');

select * from finish();
rollback;
