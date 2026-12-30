-- Un borrador se guarda entero o no se guarda. Si esto falla, una factura podría quedar con
-- parte de sus líneas y cobrar de menos, o una persona podría cambiar la factura de otra.
begin;
select plan(19);

-- Ana y Beto con emisor y un cliente cada uno, y Caro sin emisor. Datos inventados.
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'ana@ejemplo.test'),
  ('22222222-2222-4222-8222-222222222222', 'beto@ejemplo.test'),
  ('33333333-3333-4333-8333-333333333333', 'caro@ejemplo.test');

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
  ('aaaaaaaa-0000-4000-8000-00000000000d', 'aaaaaaaa-0000-4000-8000-000000000001',
   'US3', 'Otro cliente de Ana', 'otro-ana@ejemplo.test'),
  ('bbbbbbbb-0000-4000-8000-00000000000c', 'bbbbbbbb-0000-4000-8000-000000000002',
   'US2', 'Cliente de Beto', 'cliente-beto@ejemplo.test');

insert into public.comprobantes (id, emisor_id, cliente_id) values
  ('b0000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002',
   'bbbbbbbb-0000-4000-8000-00000000000c');
insert into public.lineas_comprobante
  (comprobante_id, numero, codigo_cabys, detalle, unidad_medida, cantidad, precio_unitario)
values ('b0000000-0000-4000-8000-000000000001', 1, '8314300000000', 'Lo de Beto', 'h', 2, 50);

-- Una línea como la manda la app: todo en texto.
create function pg_temp.linea(p_detalle text, p_cantidad text, p_precio text)
returns jsonb language sql as $$
  select jsonb_build_object(
    'codigo_cabys', '8314300000000', 'detalle', p_detalle, 'unidad_medida', 'h',
    'cantidad', p_cantidad, 'precio_unitario', p_precio, 'codigo_tarifa', '10')
$$;

-- Lo guardado de un borrador, en el orden de la factura.
create function pg_temp.lineas_de(p_id uuid) returns text language sql as $$
  select string_agg(format('%s %s %s×%s', numero, detalle, cantidad, precio_unitario), ' / '
    order by numero)
  from public.lineas_comprobante where comprobante_id = p_id
$$;

select is(
  has_function_privilege('anon', 'public.guardar_borrador(uuid, jsonb, uuid)', 'execute'),
  false, 'Una visita sin sesión no guarda borradores');
select is(
  has_function_privilege('authenticated', 'public.guardar_borrador(uuid, jsonb, uuid)', 'execute'),
  true, 'Una persona con sesión sí');

-- Sesión de Ana.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}',
  true
);

select set_config('prueba.borrador', public.guardar_borrador(
  'aaaaaaaa-0000-4000-8000-00000000000c',
  jsonb_build_array(
    pg_temp.linea('Primera', '40', '45.00'),
    pg_temp.linea('Segunda', '1.5', '100.12345'))
)::text, true);

select results_eq(
  $$ select cliente_id, estado, emisor_id from public.comprobantes
     where id = current_setting('prueba.borrador')::uuid $$,
  $$ values ('aaaaaaaa-0000-4000-8000-00000000000c'::uuid, 'borrador',
       'aaaaaaaa-0000-4000-8000-000000000001'::uuid) $$,
  'Sin id crea un borrador del emisor de Ana');
select is(
  pg_temp.lineas_de(current_setting('prueba.borrador')::uuid),
  '1 Primera 40.000×45.00000 / 2 Segunda 1.500×100.12345',
  'Las líneas quedan en el orden en que llegan y con todos sus decimales');

select is(
  public.guardar_borrador(
    'aaaaaaaa-0000-4000-8000-00000000000d',
    jsonb_build_array(pg_temp.linea('Única', '3', '10')),
    current_setting('prueba.borrador')::uuid)::text,
  current_setting('prueba.borrador'), 'Con el id de un borrador cambia ese');
select is(
  pg_temp.lineas_de(current_setting('prueba.borrador')::uuid),
  '1 Única 3.000×10.00000', 'Las líneas que había se reemplazan todas');
select is(
  (select cliente_id from public.comprobantes
   where id = current_setting('prueba.borrador')::uuid),
  'aaaaaaaa-0000-4000-8000-00000000000d', 'El cliente también cambia');
select is(
  (select count(*)::int from public.comprobantes), 1, 'Cambiarlo no crea otro');

-- La segunda línea no vale: no se guarda ninguna.
select throws_ok(
  $$ select public.guardar_borrador(
       'aaaaaaaa-0000-4000-8000-00000000000c',
       jsonb_build_array(pg_temp.linea('Buena', '1', '10'), pg_temp.linea('Mala', '0', '10')),
       current_setting('prueba.borrador')::uuid) $$,
  '23514', null, 'Una línea sin cantidad no se guarda');
select is(
  pg_temp.lineas_de(current_setting('prueba.borrador')::uuid),
  '1 Única 3.000×10.00000', 'Si una línea falla, el borrador queda como estaba');
select throws_ok(
  $$ select public.guardar_borrador(
       'aaaaaaaa-0000-4000-8000-00000000000c',
       jsonb_build_array(pg_temp.linea('Buena', '1', '10'), pg_temp.linea('Mala', '0', '10'))) $$,
  '23514', null, 'Tampoco en un borrador nuevo');
select throws_ok(
  $$ select public.guardar_borrador(
       'aaaaaaaa-0000-4000-8000-00000000000c',
       jsonb_build_array(pg_temp.linea('Con IVA', '1', '10') || '{"codigo_tarifa": "08"}')) $$,
  '23514', null, 'Una tarifa que la app no admite no se guarda como otra');
select is(
  (select count(*)::int from public.comprobantes), 1,
  'Y no queda un borrador a medio crear');

-- Lo de Beto.
select throws_ok(
  $$ select public.guardar_borrador(
       'bbbbbbbb-0000-4000-8000-00000000000c',
       jsonb_build_array(pg_temp.linea('Ajena', '1', '10'))) $$,
  '23503', null, 'Ana no le factura al cliente de Beto');
select is(
  public.guardar_borrador(
    'aaaaaaaa-0000-4000-8000-00000000000c',
    jsonb_build_array(pg_temp.linea('Ajena', '1', '10')),
    'b0000000-0000-4000-8000-000000000001'),
  null, 'Para Ana, el borrador de Beto no existe');
reset role;
select is(
  pg_temp.lineas_de('b0000000-0000-4000-8000-000000000001'),
  '1 Lo de Beto 2.000×50.00000', 'El borrador de Beto sigue igual');

-- Una factura ya emitida.
set local role service_role;
select lives_ok(
  $$ select public.emitir_comprobante(
       current_setting('prueba.borrador')::uuid, 'aaaaaaaa-0000-4000-8000-000000000001',
       '2026-12-13T23:30:00-06:00', 445.67, '12345678',
       jsonb_build_array(jsonb_build_object(
         'numero', 1, 'monto_total', 30, 'sub_total', 30, 'tarifa', 0, 'impuesto', 0,
         'monto_total_linea', 30)),
       30, 30, 30, 30, 0, 30) $$,
  'El servidor emite el borrador de Ana');
reset role;
set local role authenticated;
select throws_ok(
  $$ select public.guardar_borrador(
       'aaaaaaaa-0000-4000-8000-00000000000c',
       jsonb_build_array(pg_temp.linea('Tarde', '1', '10')),
       current_setting('prueba.borrador')::uuid) $$,
  '23001', null, 'Una factura emitida ya no se cambia');

-- Sesión de Caro, que todavía no tiene emisor.
select set_config(
  'request.jwt.claims',
  '{"sub": "33333333-3333-4333-8333-333333333333", "role": "authenticated"}',
  true
);
select throws_ok(
  $$ select public.guardar_borrador(
       'aaaaaaaa-0000-4000-8000-00000000000c',
       jsonb_build_array(pg_temp.linea('Sin emisor', '1', '10'))) $$,
  '42501', null, 'Sin emisor no se guarda un borrador');

select * from finish();
rollback;
