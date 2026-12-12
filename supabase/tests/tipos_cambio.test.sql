-- El tipo de cambio de Hacienda es de todos y solo lo escribe el servidor; el manual es
-- de un emisor. Si esto falla, una persona podría cambiar el tipo de cambio con que
-- facturan las demás.
begin;
select plan(20);

-- Dos usuarios con emisor y uno sin emisor, con datos inventados.
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'ana@ejemplo.test'),
  ('22222222-2222-4222-8222-222222222222', 'beto@ejemplo.test'),
  ('33333333-3333-4333-8333-333333333333', 'carla@ejemplo.test');

insert into public.emisores
  (id, usuario_id, tipo_identificacion, numero_identificacion, nombre, correo, actividad_economica)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
   '01', '000000001', 'Ana Ejemplo', 'ana@ejemplo.test', '000000'),
  ('bbbbbbbb-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222',
   '01', '000000002', 'Beto Ejemplo', 'beto@ejemplo.test', '000000');

-- Beto ya escribió el suyo para el mismo día. La fecha es vieja para no chocar con lo
-- que la base local ya tenga guardado.
insert into public.tipos_cambio (fecha, emisor_id, fuente, venta) values
  ('2001-01-01', 'bbbbbbbb-0000-4000-8000-000000000002', 'manual', 999);

-- El servidor guarda el de Hacienda.
set local role service_role;
select lives_ok(
  $$ insert into public.tipos_cambio (fecha, emisor_id, fuente, venta, compra)
     values ('2001-01-01', null, 'hacienda', 445.67, 439.93) $$,
  'El servidor guarda el tipo de cambio de Hacienda'
);

select throws_ok(
  $$ insert into public.tipos_cambio (fecha, emisor_id, fuente, venta, compra)
     values ('2001-01-01', null, 'hacienda', 500, 490) $$,
  '23505',
  null,
  'El de Hacienda se guarda una sola vez por día'
);

select throws_ok(
  $$ update public.tipos_cambio set venta = 1 $$,
  '42501',
  null,
  'Ni el servidor cambia uno ya guardado'
);

select throws_ok(
  $$ insert into public.tipos_cambio (fecha, emisor_id, fuente, venta)
     values ('2001-01-02', null, 'hacienda', 445.67) $$,
  '23514',
  null,
  'El de Hacienda trae la compra'
);

select throws_ok(
  $$ insert into public.tipos_cambio (fecha, emisor_id, fuente, venta)
     values ('2001-01-02', null, 'manual', 445.67) $$,
  '23514',
  null,
  'Uno manual siempre tiene emisor'
);
reset role;

-- Sesión de Ana.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}',
  true
);

select results_eq(
  $$ select venta from public.tipos_cambio where fecha = '2001-01-01' $$,
  array[445.67::numeric(18, 5)],
  'Ana ve el de Hacienda y no el que escribió Beto'
);

-- Quien lo escribe no dice de qué emisor es: la base pone el suyo.
select lives_ok(
  $$ insert into public.tipos_cambio (fecha, fuente, venta)
     values ('2001-01-01', 'manual', 446.10) $$,
  'Ana escribe el suyo aunque ese día ya esté el de Hacienda'
);

select results_eq(
  $$ select emisor_id from public.tipos_cambio where fuente = 'manual' and fecha = '2001-01-01' $$,
  $$ values ('aaaaaaaa-0000-4000-8000-000000000001'::uuid) $$,
  'El manual queda en el emisor de Ana'
);

select lives_ok(
  $$ insert into public.tipos_cambio (fecha, fuente, venta)
     values ('2001-01-01', 'manual', 446.20)
     on conflict (fecha, emisor_id) do update set venta = excluded.venta $$,
  'Ana corrige el que escribió'
);

select throws_ok(
  $$ insert into public.tipos_cambio (fecha, emisor_id, fuente, venta, compra)
     values ('2001-01-02', null, 'hacienda', 1, 1) $$,
  '42501',
  null,
  'Ana no escribe uno para todos'
);

select throws_ok(
  $$ insert into public.tipos_cambio (fecha, fuente, venta, compra)
     values ('2001-01-02', 'hacienda', 1, 1) $$,
  '23514',
  null,
  'Ana no hace pasar el suyo por uno de Hacienda'
);

select throws_ok(
  $$ insert into public.tipos_cambio (fecha, emisor_id, fuente, venta)
     values ('2001-01-02', 'bbbbbbbb-0000-4000-8000-000000000002', 'manual', 1) $$,
  '42501',
  null,
  'Ana no escribe uno en el emisor de Beto'
);

select throws_ok(
  $$ insert into public.tipos_cambio (fecha, fuente, venta)
     values ('2001-01-02', 'manual', 0) $$,
  '23514',
  null,
  'Cero no es un tipo de cambio'
);

select throws_ok(
  $$ insert into public.tipos_cambio (fecha, fuente, venta)
     values ('2001-01-02', 'manual', -445.67) $$,
  '23514',
  null,
  'Un negativo tampoco'
);

-- Un cambio sin WHERE no pasa por la política de lectura: solo la de cambio frena que
-- Ana pise el de Hacienda o el de Beto.
update public.tipos_cambio set venta = 1;
reset role;
select results_eq(
  $$ select venta from public.tipos_cambio
     where fecha = '2001-01-01'
       and emisor_id is distinct from 'aaaaaaaa-0000-4000-8000-000000000001'
     order by venta $$,
  array[445.67::numeric(18, 5), 999::numeric(18, 5)],
  'Un cambio de Ana no toca el de Hacienda ni el de Beto'
);
set local role authenticated;

select throws_ok(
  $$ update public.tipos_cambio set emisor_id = null, fuente = 'hacienda', compra = 1
     where fuente = 'manual' $$,
  '42501',
  null,
  'Ana no convierte el suyo en el de todos'
);

select throws_ok(
  'delete from public.tipos_cambio',
  '42501',
  null,
  'Un usuario no borra tipos de cambio'
);

-- Carla tiene sesión pero no emisor.
select set_config(
  'request.jwt.claims',
  '{"sub": "33333333-3333-4333-8333-333333333333", "role": "authenticated"}',
  true
);
select results_eq(
  $$ select venta from public.tipos_cambio where fecha = '2001-01-01' $$,
  array[445.67::numeric(18, 5)],
  'Sin emisor se ve solo el de Hacienda'
);

select throws_ok(
  $$ insert into public.tipos_cambio (fecha, fuente, venta)
     values ('2001-01-02', 'manual', 445.67) $$,
  '42501',
  null,
  'Quien no tiene emisor no escribe ninguno'
);

-- Sin sesión no se llega a la tabla.
set local role anon;
select throws_ok(
  'select 1 from public.tipos_cambio',
  '42501',
  null,
  'Sin sesión no se lee ninguno'
);

select * from finish();
rollback;
