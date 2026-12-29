-- La base rechaza un cambio de estado que el dominio no permite, también al servidor. Si
-- esto falla, un trabajo repetido podría devolver a la cola una factura ya aceptada.
begin;
select plan(29);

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

-- Un comprobante en cada estado: el borrador vacío y los demás con todos sus datos.
insert into public.comprobantes (emisor_id, cliente_id) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000c');

insert into public.comprobantes
  (emisor_id, cliente_id, estado, ambiente, consecutivo, fecha_emision, codigo_seguridad,
   tipo_cambio, emisor_tipo_identificacion, emisor_numero_identificacion, emisor_nombre,
   emisor_correo, emisor_actividad_economica, receptor_tipo_identificacion,
   receptor_numero_identificacion, receptor_nombre, receptor_correo, total_serv_exentos,
   total_exento, total_venta, total_venta_neta, total_impuesto, total_comprobante)
select
  'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000c',
  estado, 'simulado', '0010000109000000000' || numero, now(), '12345678',
  445.67, '01', '000000001', 'Ana Ejemplo',
  'ana@ejemplo.test', '000000', '05',
  'US1', 'Cliente de Ana', 'cliente-ana@ejemplo.test', 100,
  100, 100, 100, 0, 100
from unnest(array['en_cola', 'enviado', 'aceptado', 'rechazado', 'error'])
  with ordinality as emitido (estado, numero);

-- Intenta el cambio y devuelve «permitido» o el error de la base. Termina siempre en una
-- excepción para que el cambio se deshaga y no afecte al intento siguiente.
create function pg_temp.pasar(p_desde text, p_hacia text) returns text
language plpgsql as $$
begin
  update public.comprobantes set estado = p_hacia
  where estado = p_desde and emisor_id = 'aaaaaaaa-0000-4000-8000-000000000001';
  if not found then
    return 'no hay comprobante en ' || p_desde;
  end if;
  raise exception 'permitido';
exception when others then
  return sqlerrm;
end;
$$;

-- Escribe el servidor, que no pasa por RLS. De `borrador` a `en_cola` se pasa con
-- `emitir_comprobante` y lo prueba comprobantes.test.sql: acá faltarían los datos.
set local role service_role;
select is(
  pg_temp.pasar(desde, hacia),
  case
    when (desde, hacia) in (
      ('en_cola', 'enviado'),
      ('en_cola', 'error'),
      ('enviado', 'aceptado'),
      ('enviado', 'rechazado'),
      ('enviado', 'error'),
      ('error', 'en_cola')
    ) then 'permitido'
    else format('Un comprobante no pasa de %s a %s.', desde, hacia)
  end,
  format('De %s a %s', desde, hacia)
)
from unnest(array['borrador', 'en_cola', 'enviado', 'aceptado', 'rechazado', 'error']) as desde
cross join unnest(array['borrador', 'en_cola', 'enviado', 'aceptado', 'rechazado', 'error']) as hacia
where desde <> hacia and (desde, hacia) <> ('borrador', 'en_cola');
reset role;

select * from finish();
rollback;
