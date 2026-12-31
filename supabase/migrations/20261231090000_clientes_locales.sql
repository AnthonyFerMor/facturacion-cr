-- Clientes de Costa Rica (#50). El formato del número depende del tipo (notas del nodo
-- Numero del receptor en el Anexo de la versión 4.4), igual que en
-- `src/dominio/identificacion.ts`.
alter table public.clientes
  drop constraint clientes_tipo_identificacion_check,
  drop constraint clientes_numero_identificacion_check,
  -- Un tipo que no está en la lista no tiene formato, y `else false` lo rechaza.
  add constraint clientes_identificacion_check check (
    case tipo_identificacion
      when '01' then numero_identificacion ~ '^[1-9][0-9]{8}$'
      when '02' then numero_identificacion ~ '^[0-9]{10}$'
      when '03' then numero_identificacion ~ '^[1-9][0-9]{10,11}$'
      when '04' then numero_identificacion ~ '^[0-9]{10}$'
      when '05' then numero_identificacion ~ '^[A-Za-z0-9]{1,20}$'
      else false
    end
  );

-- La factura de exportación (09) no sale a nombre de un cliente local, aunque el cliente
-- cambie de tipo mientras se emite. En un borrador el dato es nulo y la restricción no opina.
alter table public.comprobantes
  add constraint comprobantes_exportacion_a_extranjero
    check (tipo <> '09' or receptor_tipo_identificacion = '05');
