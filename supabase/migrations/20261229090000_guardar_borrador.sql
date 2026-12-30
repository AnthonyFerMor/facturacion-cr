-- Guarda un borrador entero, su cliente y todas sus líneas, en una sola transacción
-- (decisión 0022). La app no puede abrir una: con llamadas sueltas, una que fallara en el
-- medio dejaría la factura con parte de las líneas.
--
-- `p_lineas` es una lista en el orden de la factura, con un objeto por línea: codigo_cabys,
-- detalle, unidad_medida, cantidad, precio_unitario y codigo_tarifa. Reemplaza a las que
-- había. Devuelve el id del borrador, o nulo si ese borrador no existe para quien lo pide.
create function public.guardar_borrador(
  p_cliente_id uuid,
  p_lineas jsonb,
  -- Sin id, crea uno.
  p_comprobante_id uuid default null
)
returns uuid
language plpgsql
-- Corre con la sesión de la persona: valen los permisos por columna y las políticas de las
-- dos tablas, y los triggers no dejan tocar un comprobante emitido.
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_comprobante_id is null then
    insert into public.comprobantes (cliente_id) values (p_cliente_id) returning id into v_id;
  else
    -- Va primero para que otra pestaña que guarde o emita el mismo borrador espere acá.
    update public.comprobantes set cliente_id = p_cliente_id
    where id = p_comprobante_id
    returning id into v_id;
    if v_id is null then
      return null;
    end if;
    delete from public.lineas_comprobante where comprobante_id = v_id;
  end if;

  insert into public.lineas_comprobante (
    comprobante_id, numero, codigo_cabys, detalle, unidad_medida, cantidad, precio_unitario,
    codigo_tarifa
  )
  select v_id, lista.posicion, lista.linea ->> 'codigo_cabys', lista.linea ->> 'detalle',
    lista.linea ->> 'unidad_medida', (lista.linea ->> 'cantidad')::numeric,
    (lista.linea ->> 'precio_unitario')::numeric, lista.linea ->> 'codigo_tarifa'
  from jsonb_array_elements(p_lineas) with ordinality as lista (linea, posicion);
  return v_id;
end;
$$;

revoke execute on function public.guardar_borrador(uuid, jsonb, uuid) from public, anon;
grant execute on function public.guardar_borrador(uuid, jsonb, uuid) to authenticated;
