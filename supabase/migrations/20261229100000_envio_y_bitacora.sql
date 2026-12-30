-- Lo que necesitan los trabajos `enviar` y `consultar` (decisiones 0007, 0008 y 0021): la
-- bitácora, el mensaje de cada comprobante y un cierre que guarda el resultado del paso.
-- También corrige cuántos trabajos toma la cola.

-- Qué pasó con cada comprobante, y cuándo. Solo se agregan filas.
create table public.eventos_comprobante (
  id bigint generated always as identity primary key,
  comprobante_id uuid not null references public.comprobantes (id) on delete cascade,
  creado_en timestamptz not null default now(),
  -- estado: pasó a otro estado. firma: se guardó el XML firmado. envio y consulta: lo que
  -- contestó Hacienda, o que no contestó.
  tipo text not null check (tipo in ('estado', 'firma', 'envio', 'consulta')),
  resultado text not null check (resultado <> ''),
  -- El motivo, si lo hay. Puede ser texto de Hacienda.
  detalle text
);

create index eventos_comprobante_comprobante_id_idx
  on public.eventos_comprobante (comprobante_id, id);

-- La persona la lee y la escribe el servidor, que tampoco puede cambiar lo ya anotado.
revoke all on table public.eventos_comprobante from anon, authenticated, service_role;
grant select on table public.eventos_comprobante to authenticated;
grant select, insert on table public.eventos_comprobante to service_role;

alter table public.eventos_comprobante enable row level security;

create policy "El dueño ve la bitácora de sus comprobantes" on public.eventos_comprobante
  for select to authenticated
  using (
    comprobante_id in (
      select id from public.comprobantes where emisor_id = (select public.emisor_actual())
    )
  );

-- Por qué está en `rechazado` o en `error`, escrito para la persona.
alter table public.comprobantes add column mensaje text;

-- La misma función del 13 de diciembre, con un cambio: el mensaje sigue al estado.
create or replace function public.proteger_comprobante_emitido() returns trigger
language plpgsql
-- Corre con los permisos del dueño de la tabla: la regla no depende de lo que pueda ver
-- quien hace el cambio.
security definer
set search_path = ''
as $$
declare
  -- Lo único que sigue cambiando. Una columna nueva queda protegida si no se suma acá.
  v_libres text[] := array['estado', 'mensaje'];
begin
  if old.estado = 'borrador' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    -- Se va solo con su emisor: cuando el borrado llega en cascada, el emisor ya no está.
    if exists (select 1 from public.emisores where id = old.emisor_id) then
      raise exception 'Un comprobante emitido no se borra.' using errcode = 'restrict_violation';
    end if;
    return old;
  end if;

  -- La clave se escribe una vez, al armar el XML.
  if old.clave is null then
    v_libres := array_append(v_libres, 'clave');
  end if;
  -- Tampoco vuelve a borrador: la tabla pide un borrador sin estos datos, y vaciarlos es
  -- cambiarlos.
  if to_jsonb(new) - v_libres <> to_jsonb(old) - v_libres then
    raise exception 'Un comprobante emitido no se cambia.' using errcode = 'restrict_violation';
  end if;
  return new;
end;
$$;

create function public.anotar_cambio_de_estado() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.eventos_comprobante (comprobante_id, tipo, resultado, detalle)
  values (new.id, 'estado', new.estado, new.mensaje);
  return null;
end;
$$;

create trigger anotar_cambio_de_estado
  after update on public.comprobantes
  for each row when (old.estado is distinct from new.estado)
  execute function public.anotar_cambio_de_estado();

-- La clave se escribe después de guardar el XML firmado.
create function public.anotar_firma() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.eventos_comprobante (comprobante_id, tipo, resultado)
  values (new.id, 'firma', 'firmado');
  return null;
end;
$$;

create trigger anotar_firma
  after update on public.comprobantes
  for each row when (old.clave is null and new.clave is not null)
  execute function public.anotar_firma();

-- Lo que entra en la cola siempre tiene quién lo envíe: al emitir y al reintentar.
create function public.crear_trabajo_enviar() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.trabajos (tipo, comprobante_id) values ('enviar', new.id);
  return null;
end;
$$;

create trigger crear_trabajo_enviar
  after update on public.comprobantes
  for each row when (old.estado is distinct from new.estado and new.estado = 'en_cola')
  execute function public.crear_trabajo_enviar();

-- Un trabajo es un solo paso. Los que esperan a Hacienda llevan la cuenta de por dónde van.
alter table public.trabajos
  add column paso integer not null default 0 check (paso >= 0);

-- La misma función del 2 de diciembre, con un cambio: elige los trabajos una sola vez. Con la
-- subconsulta adentro del `where`, Postgres la podía repetir por cada fila de la tabla y
-- tomar más que `p_limite`. El procesador pide uno y ejecuta uno: los demás quedaban tomados
-- dos minutos, con un intento gastado.
create or replace function public.tomar_trabajos(p_limite integer default 1)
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
  with candidatos as materialized (
    select candidato.id
    from public.trabajos candidato
    where candidato.estado = 'pendiente'
      and candidato.proximo_intento <= now()
      and (candidato.tomado_hasta is null or candidato.tomado_hasta <= now())
    order by candidato.proximo_intento
    limit p_limite
    for update skip locked
  )
  update public.trabajos t
  set intentos = t.intentos + 1,
      tomado_hasta = now() + interval '2 minutes'
  from candidatos
  where t.id = candidatos.id
  returning t.*;
end;
$$;

-- Un comprobante no queda esperando a un trabajo que nadie va a retomar. El filtro por
-- estado evita que un trabajo de más mueva uno que ya terminó.
create function public.dar_error_por_trabajo_fallido() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.comprobantes
  set estado = 'error',
      mensaje = 'La app no pudo terminar el envío. Reintente más tarde.'
  where id = new.comprobante_id and estado in ('en_cola', 'enviado');
  return null;
end;
$$;

create trigger dar_error_por_trabajo_fallido
  after update on public.trabajos
  for each row when (
    old.estado <> 'fallido' and new.estado = 'fallido' and new.tipo in ('enviar', 'consultar')
  )
  execute function public.dar_error_por_trabajo_fallido();

-- Cierra un trabajo que terminó bien y guarda lo que dejó: el estado nuevo del comprobante
-- y el paso que sigue. Va todo junto, para que un comprobante no quede sin quien lo siga.
-- Devuelve false, sin cambiar nada, si ese intento ya no es el dueño del trabajo: su plazo
-- venció y otro procesador lo tomó, o ya estaba cerrado.
drop function public.cerrar_trabajo(uuid, integer);
create function public.cerrar_trabajo(
  p_id uuid,
  p_intento integer,
  p_estado text default null,
  p_mensaje text default null,
  p_siguiente text default null,
  p_paso integer default 0,
  p_espera_segundos integer default 0
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_comprobante_id uuid;
begin
  update public.trabajos
  set estado = 'hecho',
      tomado_hasta = null
  where id = p_id
    and estado = 'pendiente'
    and intentos = p_intento
  returning comprobante_id into v_comprobante_id;
  if not found then
    return false;
  end if;

  if p_estado is not null then
    update public.comprobantes
    set estado = p_estado, mensaje = p_mensaje
    where id = v_comprobante_id;
  end if;
  if p_siguiente is not null then
    insert into public.trabajos (tipo, comprobante_id, paso, proximo_intento)
    values (
      p_siguiente, v_comprobante_id, p_paso, now() + make_interval(secs => p_espera_segundos)
    );
  end if;
  return true;
end;
$$;

revoke execute on function public.cerrar_trabajo(uuid, integer, text, text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.cerrar_trabajo(uuid, integer, text, text, text, integer, integer)
  to service_role;
