-- Cola de trabajos (decisión 0004). Cada fila es un paso pendiente: enviar un
-- comprobante, consultar su estado, entregar un correo. El procesador de la app toma
-- los vencidos, ejecuta un paso corto de cada uno y lo cierra o lo reprograma.
create table public.trabajos (
  id uuid primary key default gen_random_uuid(),
  -- Qué paso hay que ejecutar. El procesador busca el ejecutor por este nombre.
  tipo text not null check (tipo <> ''),
  -- El comprobante sobre el que actúa. La referencia a `comprobantes` se agrega
  -- en la migración que crea esa tabla.
  comprobante_id uuid,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'hecho', 'fallido')),
  -- Cuántas veces lo tomó un procesador. También identifica cada intento: quien
  -- cierra o reprograma un trabajo dice qué intento era el suyo.
  intentos integer not null default 0 check (intentos >= 0),
  max_intentos integer not null default 5 check (max_intentos > 0),
  proximo_intento timestamptz not null default now(),
  -- Hasta cuándo lo tiene tomado un procesador. Si el procesador muere, el plazo
  -- vence y otra ejecución toma el trabajo.
  tomado_hasta timestamptz,
  ultimo_error text,
  creado_en timestamptz not null default now()
);

-- La consulta de `tomar_trabajos` solo mira los pendientes, por orden de vencimiento.
create index trabajos_pendientes_idx on public.trabajos (proximo_intento)
  where estado = 'pendiente';

-- Solo el servidor, con la llave de servicio, llega a la cola. Con RLS activa y sin
-- políticas, una sesión de usuario no ve ni cambia ningún trabajo.
revoke all on table public.trabajos from anon, authenticated;
alter table public.trabajos enable row level security;

-- Toma hasta `p_limite` trabajos vencidos y los deja tomados por dos minutos.
-- `for update skip locked` hace que dos procesadores que llaman a la vez se repartan
-- las filas en vez de esperarse o de tomar la misma.
create function public.tomar_trabajos(p_limite integer default 1)
returns setof public.trabajos
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Un trabajo que agotó sus intentos y cuyo último procesador murió sin avisar
  -- no se vuelve a tomar: queda como fallido.
  update public.trabajos
  set estado = 'fallido',
      tomado_hasta = null,
      ultimo_error = coalesce(ultimo_error, 'El procesador no terminó el trabajo a tiempo.')
  where estado = 'pendiente'
    and tomado_hasta <= now()
    and intentos >= max_intentos;

  return query
  update public.trabajos t
  set intentos = t.intentos + 1,
      tomado_hasta = now() + interval '2 minutes'
  where t.id in (
    select candidato.id
    from public.trabajos candidato
    where candidato.estado = 'pendiente'
      and candidato.proximo_intento <= now()
      and (candidato.tomado_hasta is null or candidato.tomado_hasta <= now())
    order by candidato.proximo_intento
    limit p_limite
    for update skip locked
  )
  returning t.*;
end;
$$;

-- Cierra un trabajo que terminó bien. Devuelve false si ese intento ya no es el
-- dueño del trabajo: su plazo venció y otro procesador lo tomó, o ya estaba cerrado.
create function public.cerrar_trabajo(p_id uuid, p_intento integer)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.trabajos
  set estado = 'hecho',
      tomado_hasta = null
  where id = p_id
    and estado = 'pendiente'
    and intentos = p_intento;
  return found;
end;
$$;

-- Anota la falla de un intento. Si quedan intentos, el trabajo vuelve a la cola para
-- dentro de `p_espera_segundos`; si no, queda como fallido. Devuelve el estado en que
-- quedó, o null si ese intento ya no es el dueño del trabajo.
create function public.reprogramar_trabajo(
  p_id uuid,
  p_intento integer,
  p_error text,
  p_espera_segundos integer
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_estado text;
begin
  update public.trabajos
  set estado = case when intentos >= max_intentos then 'fallido' else 'pendiente' end,
      proximo_intento = now() + make_interval(secs => p_espera_segundos),
      tomado_hasta = null,
      ultimo_error = p_error
  where id = p_id
    and estado = 'pendiente'
    and intentos = p_intento
  returning estado into v_estado;
  return v_estado;
end;
$$;

-- Supabase da permiso de ejecución a todos los roles sobre cada función nueva del
-- esquema público. Estas tres son solo del servidor.
revoke execute on function public.tomar_trabajos(integer) from public, anon, authenticated;
revoke execute on function public.cerrar_trabajo(uuid, integer) from public, anon, authenticated;
revoke execute on function public.reprogramar_trabajo(uuid, integer, text, integer)
  from public, anon, authenticated;
grant execute on function public.tomar_trabajos(integer) to service_role;
grant execute on function public.cerrar_trabajo(uuid, integer) to service_role;
grant execute on function public.reprogramar_trabajo(uuid, integer, text, integer) to service_role;
grant select, insert, update, delete on table public.trabajos to service_role;
