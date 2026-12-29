-- Una nota de crédito anula una factura aceptada por el total y una sola vez, con su propia
-- numeración. Una factura nueva solo reemplaza a una rechazada. Si esto falla, una venta
-- podría restarse dos veces o un cobro quedar en dos facturas válidas.
begin;
select plan(36);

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

insert into public.clientes
  (id, emisor_id, numero_identificacion, nombre, correo, otras_senas)
values
  ('aaaaaaaa-0000-4000-8000-00000000000c', 'aaaaaaaa-0000-4000-8000-000000000001',
   'US1', 'Cliente de Ana', 'cliente-ana@ejemplo.test', '1 Example Street'),
  ('bbbbbbbb-0000-4000-8000-00000000000c', 'bbbbbbbb-0000-4000-8000-000000000002',
   'US2', 'Cliente de Beto', 'cliente-beto@ejemplo.test', null);

-- Emite un borrador de dos líneas, de 100 y de 10.
create function pg_temp.emitir(p_id uuid) returns public.comprobantes language sql as $$
  select public.emitir_comprobante(
    p_id, (select emisor_id from public.comprobantes where id = p_id),
    '2026-12-13T23:30:00-06:00', 445.67, '12345678',
    '[{"numero": 1, "monto_total": 100, "sub_total": 100, "tarifa": 0, "impuesto": 0, "monto_total_linea": 100},
      {"numero": 2, "monto_total": 10, "sub_total": 10, "tarifa": 0, "impuesto": 0, "monto_total_linea": 10}]',
    110, 110, 110, 110, 0, 110)
$$;

create function pg_temp.sumar_lineas(p_id uuid) returns void language sql as $$
  insert into public.lineas_comprobante
    (comprobante_id, numero, codigo_cabys, detalle, unidad_medida, cantidad, precio_unitario)
  values
    (p_id, 1, '8314300000000', 'Desarrollo de software', 'h', 2, 50),
    (p_id, 2, '8313100000100', 'Consultoría', 'Sp', 1, 10)
$$;

-- Una factura de Ana en cada estado, y una de Beto aceptada y otra rechazada.
create temp table caso (id uuid, emisor text, nombre text, pasos text[]);
insert into caso values
  ('a0000000-0000-4000-8000-000000000001', 'a', 'aceptado', '{enviado,aceptado}'),
  ('a0000000-0000-4000-8000-000000000002', 'a', 'en_cola', '{}'),
  ('a0000000-0000-4000-8000-000000000003', 'a', 'enviado', '{enviado}'),
  ('a0000000-0000-4000-8000-000000000004', 'a', 'rechazado', '{enviado,rechazado}'),
  ('a0000000-0000-4000-8000-000000000005', 'a', 'error', '{error}'),
  ('a0000000-0000-4000-8000-000000000006', 'a', 'borrador', null),
  ('b0000000-0000-4000-8000-000000000001', 'b', 'aceptado', '{enviado,aceptado}'),
  ('b0000000-0000-4000-8000-000000000002', 'b', 'rechazado', '{enviado,rechazado}');
grant select on caso to service_role;

-- La base donde corre esto puede tener notas de otros.
create temp view nota as
  select * from public.comprobantes where tipo = '03' and emisor_id = 'aaaaaaaa-0000-4000-8000-000000000001';
grant select, update on nota to service_role;

do $$
declare
  v_caso record;
  v_estado text;
begin
  for v_caso in select * from caso order by id loop
    insert into public.comprobantes (id, emisor_id, cliente_id)
    select v_caso.id, emisor_id, id from public.clientes
    where id = (repeat(v_caso.emisor, 8) || '-0000-4000-8000-00000000000c')::uuid;
    perform pg_temp.sumar_lineas(v_caso.id);
    if v_caso.pasos is not null then
      perform pg_temp.emitir(v_caso.id);
      foreach v_estado in array v_caso.pasos loop
        update public.comprobantes set estado = v_estado where id = v_caso.id;
      end loop;
    end if;
  end loop;
end;
$$;

create function pg_temp.anular(
  p_factura uuid,
  p_codigo text default '87654321',
  p_emisor uuid default 'aaaaaaaa-0000-4000-8000-000000000001'
) returns public.comprobantes language sql as $$
  select public.emitir_nota_de_credito(p_factura, p_emisor, '2026-12-20T10:00:00-06:00', p_codigo)
$$;

-- Quién llega a qué.
select is(
  has_function_privilege('authenticated', 'public.emitir_nota_de_credito(uuid, uuid, timestamptz, text)', 'execute'),
  false, 'Una sesión no emite una nota por su cuenta');
select is(
  has_function_privilege('anon', 'public.emitir_nota_de_credito(uuid, uuid, timestamptz, text)', 'execute'),
  false, 'Una visita sin sesión tampoco');
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}',
  true
);
select throws_ok(
  $$ insert into public.comprobantes (cliente_id, referencia_id)
     values ('aaaaaaaa-0000-4000-8000-00000000000c', 'a0000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'Ana no elige desde su sesión a qué comprobante se refiere otro');
reset role;

-- Después de emitir la factura cambian los datos de Ana, los de su cliente y su ambiente.
update public.emisores
set tipo_identificacion = '02', numero_identificacion = '3000000009', nombre = 'Otro nombre',
  correo = 'otro@ejemplo.test', codigo_postal = '70101', otras_senas = 'Otra casa',
  actividad_economica = '111111', ambiente = 'pruebas'
where id = 'aaaaaaaa-0000-4000-8000-000000000001';
update public.clientes
set numero_identificacion = 'US9', nombre = 'Otro cliente', correo = 'otro@ejemplo.test',
  otras_senas = 'Otra calle'
where id = 'aaaaaaaa-0000-4000-8000-00000000000c';

-- Emite el servidor. Primero, lo que no se puede anular.
set local role service_role;
select throws_ok(
  $$ select pg_temp.anular('b0000000-0000-4000-8000-000000000001') $$,
  'P0002', null, 'La factura tiene que ser del emisor que dice el servidor');
select throws_ok(
  format('select pg_temp.anular(%L)', id),
  '23514', format('Un comprobante 03 no se refiere a uno 09 en estado %s.', nombre),
  format('Una factura en %s no se anula', nombre))
from caso
where emisor = 'a' and nombre <> 'aceptado'
order by id;

-- El código de seguridad se revisa al guardar, cuando el número ya está reservado.
select throws_ok(
  $$ select pg_temp.anular('a0000000-0000-4000-8000-000000000001', 'corto') $$,
  '23514', null, 'Una nota que falla después de reservar el número no se emite');
select results_eq(
  $$ select (select count(*)::int from nota),
       (select count(*)::int from public.consecutivos
        where tipo = '03' and emisor_id = 'aaaaaaaa-0000-4000-8000-000000000001') $$,
  'values (0, 0)', 'No queda la nota ni su número');

select results_eq(
  $$ select tipo, estado, referencia_id, ambiente, consecutivo, fecha_emision, codigo_seguridad
     from pg_temp.anular('a0000000-0000-4000-8000-000000000001') $$,
  $$ values ('03', 'en_cola', 'a0000000-0000-4000-8000-000000000001'::uuid, 'simulado',
             '00100001030000000001', '2026-12-20 16:00:00+00'::timestamptz, '87654321') $$,
  'La primera nota lleva el número 1 de su serie, en el ambiente de la factura');
select results_eq(
  $$ select tipo, ambiente, ultimo_numero from public.consecutivos
     where emisor_id = 'aaaaaaaa-0000-4000-8000-000000000001' order by tipo $$,
  $$ values ('03', 'simulado', 1::bigint), ('09', 'simulado', 5::bigint) $$,
  'La numeración de las facturas sigue donde estaba');

-- Hacienda compara la nota con su factura: solo cambia lo que identifica a cada una.
select is(
  (select to_jsonb(nota) - propias from nota),
  (select to_jsonb(factura) - propias from public.comprobantes factura
   where id = 'a0000000-0000-4000-8000-000000000001'),
  'La nota lleva el emisor, el cliente, el tipo de cambio y los totales de la factura')
from (values (array[
  'id', 'tipo', 'estado', 'creado_en', 'consecutivo', 'fecha_emision', 'codigo_seguridad',
  'referencia_id'
])) as columnas (propias);
select results_eq(
  $$ select to_jsonb(linea) - 'comprobante_id' from public.lineas_comprobante linea
     join nota on nota.id = linea.comprobante_id order by numero $$,
  $$ select to_jsonb(linea) - 'comprobante_id' from public.lineas_comprobante linea
     where comprobante_id = 'a0000000-0000-4000-8000-000000000001' order by numero $$,
  'Y sus mismas líneas, con los montos');

-- La segunda llamada trae otro código: si emitiera otra, se vería.
select results_eq(
  $$ select consecutivo, codigo_seguridad
     from pg_temp.anular('a0000000-0000-4000-8000-000000000001', '99999999') $$,
  $$ values ('00100001030000000001', '87654321') $$,
  'Anular otra vez devuelve la nota que ya existe');
select results_eq(
  $$ select ultimo_numero from public.consecutivos
     where tipo = '03' and emisor_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  array[1::bigint], 'Y no gasta otro número');

-- Si Hacienda rechaza la nota, la factura sigue sin anular.
update nota set estado = 'enviado';
update nota set estado = 'rechazado';
select results_eq(
  $$ select consecutivo from pg_temp.anular('a0000000-0000-4000-8000-000000000001') $$,
  array['00100001030000000002'], 'Con la nota rechazada se puede emitir otra');
update nota set estado = 'enviado' where consecutivo = '00100001030000000002';
update nota set estado = 'aceptado' where consecutivo = '00100001030000000002';
select throws_ok(
  format('select pg_temp.anular(%L)', id),
  '23514', 'Un comprobante 03 no se refiere a uno 03 en estado aceptado.',
  'Una nota de crédito aceptada no se anula con otra')
from nota where consecutivo = '00100001030000000002';
select throws_ok(
  $$ insert into public.comprobantes (emisor_id, cliente_id, tipo)
     values ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000c', '03') $$,
  '23514', null, 'No hay una nota de crédito sin su factura');
select throws_ok(
  $$ insert into public.comprobantes (emisor_id, cliente_id, tipo)
     values ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000c', '01') $$,
  '23514', null, 'Solo hay facturas de exportación y notas de crédito');

-- La reemisión: un borrador que se refiere a una factura rechazada.
create function pg_temp.reemplazar(p_id uuid) returns uuid language sql as $$
  insert into public.comprobantes (id, emisor_id, cliente_id, referencia_id)
  values ('a0000000-0000-4000-8000-000000000009', 'aaaaaaaa-0000-4000-8000-000000000001',
          'aaaaaaaa-0000-4000-8000-00000000000c', p_id)
  returning id
$$;
select throws_ok(
  format('select pg_temp.reemplazar(%L)', id),
  '23514', format('Un comprobante 09 no se refiere a uno 09 en estado %s.', nombre),
  format('Una factura en %s no se reemplaza', nombre))
from caso
where emisor = 'a' and nombre <> 'rechazado'
order by id;
select throws_ok(
  $$ select pg_temp.reemplazar('b0000000-0000-4000-8000-000000000002') $$,
  '23514', null, 'La factura rechazada tiene que ser del mismo emisor');
select throws_ok(
  format('select pg_temp.reemplazar(%L)', id),
  '23514', null, 'Una factura no reemplaza a una nota rechazada')
from nota where consecutivo = '00100001030000000001';

select lives_ok(
  $$ select pg_temp.reemplazar('a0000000-0000-4000-8000-000000000004') $$,
  'Un borrador se puede referir a una factura rechazada');
select throws_ok(
  $$ update public.comprobantes set referencia_id = 'a0000000-0000-4000-8000-000000000001'
     where id = 'a0000000-0000-4000-8000-000000000009' $$,
  '23514', null, 'Y no pasa después a una aceptada');
select throws_ok(
  $$ insert into public.comprobantes (emisor_id, cliente_id, referencia_id)
     values ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000c',
             'a0000000-0000-4000-8000-000000000004') $$,
  '23505', null, 'Una factura rechazada no se reemplaza dos veces');

-- El trigger corre también acá, con los permisos de Ana.
set local role authenticated;
select results_eq(
  $$ update public.comprobantes set cliente_id = cliente_id
     where id = 'a0000000-0000-4000-8000-000000000009' returning referencia_id $$,
  array['a0000000-0000-4000-8000-000000000004'::uuid],
  'Ana corrige desde su sesión el borrador que reemplaza a la rechazada');
reset role;

select pg_temp.sumar_lineas('a0000000-0000-4000-8000-000000000009');
select throws_ok(
  $$ select pg_temp.emitir('a0000000-0000-4000-8000-000000000009') $$,
  '23514', 'Un comprobante no se refiere a uno de otro ambiente.',
  'En otro ambiente nadie conoce la factura rechazada');
update public.emisores set ambiente = 'simulado'
where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select results_eq(
  $$ select tipo, consecutivo, receptor_nombre, referencia_id
     from pg_temp.emitir('a0000000-0000-4000-8000-000000000009') $$,
  $$ values ('09', '00100001090000000006', 'Otro cliente',
             'a0000000-0000-4000-8000-000000000004'::uuid) $$,
  'La reemisión sale con los datos corregidos, el número que sigue y su referencia');
select throws_ok(
  $$ update public.comprobantes set referencia_id = null
     where id = 'a0000000-0000-4000-8000-000000000009' $$,
  '23001', null, 'Ya emitida, la referencia no cambia');

select lives_ok(
  $$ delete from auth.users where id = '11111111-1111-4111-8111-111111111111' $$,
  'Borrar la cuenta borra también los comprobantes que se refieren a otros');

select * from finish();
rollback;
