-- Lo que falta para armar y guardar el XML firmado: la dirección del emisor, que el Anexo
-- pide en toda factura (decisión 0020), y el bucket de los archivos.

-- Quedan vacías en los emisores que ya existen. El formulario las exige al guardar, y sin
-- ellas no se emite.
alter table public.emisores
  -- Provincia (1), cantón (2) y distrito (2): los tres códigos de la nota 14 del Anexo.
  add column codigo_postal text
    check (codigo_postal ~ '^[1-7](?!00)[0-9]{2}(?!00)[0-9]{2}$'),
  add column otras_senas text check (char_length(otras_senas) between 5 and 250);

-- La copia que se congela al emitir. El trigger que protege lo emitido ya las cubre.
alter table public.comprobantes
  add column emisor_codigo_postal text,
  add column emisor_otras_senas text;

-- La misma función del 13 de diciembre, con dos cambios: copia la dirección del emisor y no
-- emite si falta.
create or replace function public.emitir_comprobante(
  p_comprobante_id uuid,
  -- El servidor entra con la llave de servicio, que no pasa por RLS: dice de qué emisor
  -- tiene que ser el comprobante.
  p_emisor_id uuid,
  -- Los pone la app: con este mismo instante eligió el tipo de cambio del día.
  p_fecha_emision timestamptz,
  p_tipo_cambio numeric,
  p_codigo_seguridad text,
  p_lineas jsonb,
  p_total_serv_exentos numeric,
  p_total_exento numeric,
  p_total_venta numeric,
  p_total_venta_neta numeric,
  p_total_impuesto numeric,
  p_total_comprobante numeric
)
returns public.comprobantes
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_comprobante public.comprobantes;
  v_emisor public.emisores;
  v_cliente public.clientes;
  v_lineas record;
  v_numero bigint;
begin
  -- Un segundo clic espera acá a que termine el primero y después lo ve emitido.
  select * into v_comprobante
  from public.comprobantes
  where id = p_comprobante_id and emisor_id = p_emisor_id
  for update;
  if not found then
    raise exception 'Ese comprobante no existe.' using errcode = 'no_data_found';
  end if;
  if v_comprobante.estado <> 'borrador' then
    return v_comprobante;
  end if;

  -- Las líneas van primero: con el comprobante ya emitido, el trigger no deja tocarlas.
  update public.lineas_comprobante linea
  set monto_total = calculada.monto_total,
      sub_total = calculada.sub_total,
      tarifa = calculada.tarifa,
      impuesto = calculada.impuesto,
      monto_total_linea = calculada.monto_total_linea
  from jsonb_to_recordset(p_lineas) as calculada (
    numero integer,
    monto_total numeric,
    sub_total numeric,
    tarifa numeric,
    impuesto numeric,
    monto_total_linea numeric
  )
  where linea.comprobante_id = p_comprobante_id and linea.numero = calculada.numero;

  -- La app leyó el borrador en otra transacción. Si en el medio alguien le sumó o le quitó
  -- una línea, los montos que mandó ya no son los de este comprobante. Si cambió un precio
  -- o una cantidad, ya falló la restricción de la línea.
  select count(*) filter (where monto_total is null) as sin_monto,
    sum(monto_total) as venta,
    sum(impuesto) as impuesto,
    sum(monto_total_linea) as comprobante
  into v_lineas
  from public.lineas_comprobante
  where comprobante_id = p_comprobante_id;
  if v_lineas.sin_monto > 0
    or v_lineas.venta is distinct from p_total_venta
    or v_lineas.impuesto is distinct from p_total_impuesto
    or v_lineas.comprobante is distinct from p_total_comprobante
  then
    raise exception 'Los montos no corresponden a las líneas del borrador.'
      using errcode = 'check_violation';
  end if;

  select * into strict v_emisor from public.emisores where id = v_comprobante.emisor_id;
  if v_emisor.codigo_postal is null or v_emisor.otras_senas is null then
    raise exception 'Al emisor le falta la dirección.' using errcode = 'check_violation';
  end if;
  select * into strict v_cliente from public.clientes where id = v_comprobante.cliente_id;

  -- Otra emisión de la misma serie espera acá hasta que esta transacción termine. Por eso
  -- no se repite un número ni queda un hueco si esta se revierte.
  insert into public.consecutivos as serie
    (emisor_id, ambiente, tipo, sucursal, terminal, ultimo_numero)
  values
    (v_emisor.id, v_emisor.ambiente, v_comprobante.tipo, v_emisor.sucursal, v_emisor.terminal, 1)
  on conflict (emisor_id, ambiente, tipo, sucursal, terminal)
    do update set ultimo_numero = serie.ultimo_numero + 1
  returning ultimo_numero into v_numero;

  update public.comprobantes
  set estado = 'en_cola',
      ambiente = v_emisor.ambiente,
      consecutivo = v_emisor.sucursal || v_emisor.terminal || v_comprobante.tipo
        || lpad(v_numero::text, 10, '0'),
      fecha_emision = p_fecha_emision,
      codigo_seguridad = p_codigo_seguridad,
      tipo_cambio = p_tipo_cambio,
      emisor_tipo_identificacion = v_emisor.tipo_identificacion,
      emisor_numero_identificacion = v_emisor.numero_identificacion,
      emisor_nombre = v_emisor.nombre,
      emisor_correo = v_emisor.correo,
      emisor_actividad_economica = v_emisor.actividad_economica,
      emisor_codigo_postal = v_emisor.codigo_postal,
      emisor_otras_senas = v_emisor.otras_senas,
      receptor_tipo_identificacion = v_cliente.tipo_identificacion,
      receptor_numero_identificacion = v_cliente.numero_identificacion,
      receptor_nombre = v_cliente.nombre,
      receptor_correo = v_cliente.correo,
      receptor_otras_senas = v_cliente.otras_senas,
      total_serv_exentos = p_total_serv_exentos,
      total_exento = p_total_exento,
      total_venta = p_total_venta,
      total_venta_neta = p_total_venta_neta,
      total_impuesto = p_total_impuesto,
      total_comprobante = p_total_comprobante
  where id = p_comprobante_id
  returning * into v_comprobante;
  return v_comprobante;
end;
$$;

-- El bucket de los archivos de cada comprobante. Es privado y no tiene políticas: solo
-- llega el servidor, con la llave de servicio.
insert into storage.buckets (id, name, public) values ('comprobantes', 'comprobantes', false);
