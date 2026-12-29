-- La nota de crédito y la referencia de un comprobante a otro: la factura que anula la nota,
-- o la rechazada que reemplaza una factura nueva (decisión 0023).

alter table public.comprobantes
  -- 09 es factura de exportación y 03, nota de crédito.
  drop constraint comprobantes_tipo_check,
  add constraint comprobantes_tipo_check check (tipo in ('09', '03')),
  -- Es lo único que se guarda de la referencia. Lo demás se lee del otro comprobante, que ya
  -- no cambia. El trigger que protege lo emitido ya cubre esta columna.
  add column referencia_id uuid references public.comprobantes (id),
  add constraint comprobantes_nota_con_referencia
    check (tipo <> '03' or referencia_id is not null);

-- A un comprobante lo anula o lo reemplaza uno solo: con dos, una factura se restaría dos
-- veces o un cobro saldría en dos facturas. Si Hacienda rechaza ese, puede salir otro.
create unique index comprobantes_una_referencia_vigente
  on public.comprobantes (referencia_id) where estado <> 'rechazado';

-- La base vuelve a comprobar a qué se refiere un comprobante, lo pida quien lo pida. Es la
-- misma regla de `src/dominio/referencia.ts`: si cambia una, cambia la otra.
create function public.validar_referencia() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_referido public.comprobantes;
begin
  select * into v_referido
  from public.comprobantes
  where id = new.referencia_id and emisor_id = new.emisor_id;

  -- `is not true` cubre también al que no existe o es de otro emisor: ahí todo es nulo.
  if (
    (new.tipo, v_referido.tipo, v_referido.estado) in (
      ('03', '09', 'aceptado'),
      ('09', '09', 'rechazado')
    )
  ) is not true then
    raise exception 'Un comprobante % no se refiere a uno % en estado %.',
      new.tipo, v_referido.tipo, v_referido.estado
      using errcode = 'check_violation';
  end if;
  -- Un borrador todavía no tiene ambiente.
  if new.ambiente <> v_referido.ambiente then
    raise exception 'Un comprobante no se refiere a uno de otro ambiente.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger validar_referencia
  before insert or update on public.comprobantes
  for each row when (new.referencia_id is not null)
  execute function public.validar_referencia();

-- Anula una factura aceptada: crea su nota de crédito por el total y la emite. Si algo
-- falla, no queda nada, tampoco el número. Si la factura ya tenía su nota, la devuelve.
--
-- Todo sale de la copia que guardó la factura y no de los datos de hoy: Hacienda rechaza una
-- nota que no coincide con ella.
create function public.emitir_nota_de_credito(
  p_factura_id uuid,
  -- El servidor entra con la llave de servicio, que no pasa por RLS: dice de qué emisor
  -- tiene que ser la factura.
  p_emisor_id uuid,
  p_fecha_emision timestamptz,
  p_codigo_seguridad text
)
returns public.comprobantes
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_factura public.comprobantes;
  v_nota public.comprobantes;
  v_consecutivo text;
begin
  select * into v_factura
  from public.comprobantes
  where id = p_factura_id and emisor_id = p_emisor_id;
  if not found then
    raise exception 'Ese comprobante no existe.' using errcode = 'no_data_found';
  end if;

  -- `validar_referencia` comprueba acá que la factura se pueda anular. Un segundo clic
  -- espera a que termine el primero y después encuentra su nota.
  insert into public.comprobantes (emisor_id, cliente_id, tipo, moneda, referencia_id)
  values (v_factura.emisor_id, v_factura.cliente_id, '03', v_factura.moneda, v_factura.id)
  on conflict (referencia_id) where estado <> 'rechazado' do nothing
  returning * into v_nota;
  if not found then
    select * into strict v_nota
    from public.comprobantes
    where referencia_id = v_factura.id and estado <> 'rechazado';
    return v_nota;
  end if;

  -- Las líneas van con la nota todavía en borrador: después el trigger no deja sumarlas.
  insert into public.lineas_comprobante (
    comprobante_id, numero, codigo_cabys, detalle, unidad_medida, cantidad, precio_unitario,
    codigo_tarifa, monto_total, sub_total, tarifa, impuesto, monto_total_linea
  )
  select v_nota.id, numero, codigo_cabys, detalle, unidad_medida, cantidad, precio_unitario,
    codigo_tarifa, monto_total, sub_total, tarifa, impuesto, monto_total_linea
  from public.lineas_comprobante
  where comprobante_id = v_factura.id;

  -- Las notas de crédito tienen su propia serie. Otra de la misma serie espera acá, igual
  -- que en `emitir_comprobante`.
  insert into public.consecutivos as serie
    (emisor_id, ambiente, tipo, sucursal, terminal, ultimo_numero)
  select id, v_factura.ambiente, v_nota.tipo, sucursal, terminal, 1
  from public.emisores
  where id = v_factura.emisor_id
  on conflict (emisor_id, ambiente, tipo, sucursal, terminal)
    do update set ultimo_numero = serie.ultimo_numero + 1
  returning sucursal || terminal || tipo || lpad(ultimo_numero::text, 10, '0')
  into v_consecutivo;

  update public.comprobantes
  set estado = 'en_cola',
      ambiente = v_factura.ambiente,
      consecutivo = v_consecutivo,
      fecha_emision = p_fecha_emision,
      codigo_seguridad = p_codigo_seguridad,
      tipo_cambio = v_factura.tipo_cambio,
      emisor_tipo_identificacion = v_factura.emisor_tipo_identificacion,
      emisor_numero_identificacion = v_factura.emisor_numero_identificacion,
      emisor_nombre = v_factura.emisor_nombre,
      emisor_correo = v_factura.emisor_correo,
      emisor_actividad_economica = v_factura.emisor_actividad_economica,
      emisor_codigo_postal = v_factura.emisor_codigo_postal,
      emisor_otras_senas = v_factura.emisor_otras_senas,
      receptor_tipo_identificacion = v_factura.receptor_tipo_identificacion,
      receptor_numero_identificacion = v_factura.receptor_numero_identificacion,
      receptor_nombre = v_factura.receptor_nombre,
      receptor_correo = v_factura.receptor_correo,
      receptor_otras_senas = v_factura.receptor_otras_senas,
      total_serv_exentos = v_factura.total_serv_exentos,
      total_exento = v_factura.total_exento,
      total_venta = v_factura.total_venta,
      total_venta_neta = v_factura.total_venta_neta,
      total_impuesto = v_factura.total_impuesto,
      total_comprobante = v_factura.total_comprobante
  where id = v_nota.id
  returning * into v_nota;
  return v_nota;
end;
$$;

-- Como `emitir_comprobante`, solo la llama el servidor.
revoke execute on function public.emitir_nota_de_credito(uuid, uuid, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.emitir_nota_de_credito(uuid, uuid, timestamptz, text)
  to service_role;
