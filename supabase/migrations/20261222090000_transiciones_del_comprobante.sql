-- La base vuelve a comprobar los cambios de estado de un comprobante, los pida quien los
-- pida. Es la misma lista de `src/dominio/estados.ts`: si cambia una, cambia la otra.
create function public.validar_transicion() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (old.estado, new.estado) not in (
    ('borrador', 'en_cola'),
    ('en_cola', 'enviado'),
    ('en_cola', 'error'),
    ('enviado', 'aceptado'),
    ('enviado', 'rechazado'),
    ('enviado', 'error'),
    ('error', 'en_cola')
  ) then
    raise exception 'Un comprobante no pasa de % a %.', old.estado, new.estado
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- Guardar otra columna, o repetir el mismo estado, no es una transición.
create trigger validar_transicion
  before update on public.comprobantes
  for each row when (old.estado is distinct from new.estado)
  execute function public.validar_transicion();
