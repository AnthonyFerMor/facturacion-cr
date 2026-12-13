-- Comprobantes, sus líneas y la función que emite un borrador en una sola transacción
-- (decisiones 0006, 0007 y 0019).

-- Deja que `comprobantes` apunte al cliente junto con su emisor.
alter table public.clientes add constraint clientes_id_emisor_id_key unique (id, emisor_id);

create table public.comprobantes (
  id uuid primary key default gen_random_uuid(),
  -- Quien crea un borrador no dice de qué emisor es: la base pone el suyo.
  emisor_id uuid not null default public.emisor_actual()
    references public.emisores (id) on delete cascade,
  cliente_id uuid not null,
  estado text not null default 'borrador'
    check (estado in ('borrador', 'en_cola', 'enviado', 'aceptado', 'rechazado', 'error')),
  -- 09 es factura de exportación, lo único que se emite por ahora.
  tipo text not null default '09' check (tipo = '09'),
  moneda text not null default 'USD' check (moneda = 'USD'),
  -- El dígito de la clave que dice cómo se emitió: 1 es «normal».
  situacion text not null default '1' check (situacion in ('1', '2', '3')),
  creado_en timestamptz not null default now(),

  -- De acá para abajo, vacío en un borrador. Lo llena `emitir_comprobante`.
  ambiente text check (ambiente in ('simulado', 'pruebas')),
  -- Sucursal (3), terminal (5), tipo (2) y número (10). El SDK rechaza una sucursal o
  -- una terminal en cero, y un consecutivo reservado no se puede cambiar después.
  consecutivo text check (consecutivo ~ '^(?!000)[0-9]{3}(?!00000)[0-9]{5}[0-9]{12}$'),
  -- El instante. El día de Costa Rica lo saca `dominio/fechas`.
  fecha_emision timestamptz,
  codigo_seguridad text check (codigo_seguridad ~ '^[0-9]{8}$'),
  -- Colones por dólar, del día de la emisión.
  tipo_cambio numeric(18, 5) check (tipo_cambio > 0 and tipo_cambio < 10000000000),

  -- La copia del emisor y del cliente: si después cambian, el comprobante no.
  emisor_tipo_identificacion text,
  emisor_numero_identificacion text,
  emisor_nombre text,
  emisor_correo text,
  emisor_actividad_economica text,
  receptor_tipo_identificacion text,
  receptor_numero_identificacion text,
  receptor_nombre text,
  receptor_correo text,
  receptor_otras_senas text,

  -- Los totales del resumen, con los nombres del XML. Decisión 0003: por debajo de diez
  -- mil millones.
  total_serv_exentos numeric(18, 5)
    check (total_serv_exentos >= 0 and total_serv_exentos < 10000000000),
  total_exento numeric(18, 5) check (total_exento >= 0 and total_exento < 10000000000),
  total_venta numeric(18, 5) check (total_venta >= 0 and total_venta < 10000000000),
  total_venta_neta numeric(18, 5)
    check (total_venta_neta >= 0 and total_venta_neta < 10000000000),
  total_impuesto numeric(18, 5) check (total_impuesto >= 0 and total_impuesto < 10000000000),
  total_comprobante numeric(18, 5)
    check (total_comprobante >= 0 and total_comprobante < 10000000000),

  -- La escribe quien arma el XML, con los datos de arriba.
  clave text check (clave ~ '^506[0-9]{47}$'),

  -- Las llaves foráneas no pasan por RLS. Con el emisor adentro, un borrador no puede
  -- apuntar al cliente de otro y copiar sus datos al emitirse.
  constraint comprobantes_cliente_del_emisor_fkey
    foreign key (cliente_id, emisor_id) references public.clientes (id, emisor_id),
  constraint comprobantes_consecutivo_unico unique (emisor_id, ambiente, consecutivo),
  constraint comprobantes_clave_unica unique (ambiente, clave),
  -- Un borrador no tiene ninguno de estos veinte datos y un comprobante emitido los tiene
  -- todos. `receptor_otras_senas` no está porque el cliente puede no tenerlas.
  constraint comprobantes_emitido_completo check (
    num_nulls(
      ambiente, consecutivo, fecha_emision, codigo_seguridad, tipo_cambio,
      emisor_tipo_identificacion, emisor_numero_identificacion, emisor_nombre,
      emisor_correo, emisor_actividad_economica,
      receptor_tipo_identificacion, receptor_numero_identificacion, receptor_nombre,
      receptor_correo,
      total_serv_exentos, total_exento, total_venta, total_venta_neta, total_impuesto,
      total_comprobante
    ) = case when estado = 'borrador' then 20 else 0 end
  ),
  constraint comprobantes_borrador_sin_clave check (estado <> 'borrador' or clave is null)
);

create table public.lineas_comprobante (
  comprobante_id uuid not null references public.comprobantes (id) on delete cascade,
  -- El Anexo admite hasta mil líneas.
  numero integer not null check (numero between 1 and 1000),
  -- Las mismas reglas que en `servicios` (decisión 0013).
  codigo_cabys text not null check (codigo_cabys ~ '^[5-9][0-9]{12}$'),
  detalle text not null,
  unidad_medida text not null check (unidad_medida in ('Sp', 'St', 'Spe', 'Os', 'h', 'D')),
  -- El Anexo admite tres decimales en la cantidad.
  cantidad numeric(16, 3) not null check (cantidad > 0),
  precio_unitario numeric(18, 5) not null
    check (precio_unitario > 0 and precio_unitario < 10000000000),
  -- 10 es «Tarifa Exenta», la única que admite la factura de exportación (decisión 0016).
  codigo_tarifa text not null default '10' check (codigo_tarifa = '10'),

  -- Vacíos en un borrador. Los calcula `dominio/` y los escribe `emitir_comprobante`.
  monto_total numeric(18, 5) check (monto_total >= 0 and monto_total < 10000000000),
  sub_total numeric(18, 5) check (sub_total >= 0 and sub_total < 10000000000),
  tarifa numeric(4, 2) check (tarifa >= 0),
  impuesto numeric(18, 5) check (impuesto >= 0 and impuesto < 10000000000),
  monto_total_linea numeric(18, 5)
    check (monto_total_linea >= 0 and monto_total_linea < 10000000000),

  primary key (comprobante_id, numero),
  constraint lineas_comprobante_montos_completos check (
    num_nulls(monto_total, sub_total, tarifa, impuesto, monto_total_linea) in (0, 5)
  ),
  -- La base no calcula los montos, pero rechaza uno que no salga de su línea. El `round`
  -- de `numeric` aleja del cero la mitad exacta, igual que `dominio/montos`.
  constraint lineas_comprobante_montos_de_la_linea check (
    monto_total = round(cantidad * precio_unitario, 5)
    and monto_total_linea = sub_total + impuesto
  )
);

-- El último número usado de cada serie (decisión 0006). Una serie empieza en 1.
create table public.consecutivos (
  emisor_id uuid not null references public.emisores (id) on delete cascade,
  ambiente text not null check (ambiente in ('simulado', 'pruebas')),
  tipo text not null,
  sucursal text not null,
  terminal text not null,
  -- El número ocupa diez dígitos del consecutivo.
  ultimo_numero bigint not null check (ultimo_numero between 1 and 9999999999),
  primary key (emisor_id, ambiente, tipo, sucursal, terminal)
);

-- La cola ya guardaba de qué comprobante es cada trabajo. Ahora hay tabla a la que apuntar.
alter table public.trabajos add constraint trabajos_comprobante_id_fkey
  foreign key (comprobante_id) references public.comprobantes (id) on delete cascade;

-- Una sesión crea, cambia y borra borradores. Los permisos van por columna: el estado, el
-- consecutivo, las copias y los montos no los escribe nunca.
revoke all on table public.comprobantes, public.lineas_comprobante, public.consecutivos
  from anon, authenticated, service_role;
grant select, delete, insert (cliente_id), update (cliente_id)
  on table public.comprobantes to authenticated;
grant
  select,
  delete,
  insert (
    comprobante_id, numero, codigo_cabys, detalle, unidad_medida, cantidad,
    precio_unitario, codigo_tarifa
  ),
  update (
    comprobante_id, numero, codigo_cabys, detalle, unidad_medida, cantidad,
    precio_unitario, codigo_tarifa
  )
  on table public.lineas_comprobante to authenticated;
grant select on table public.consecutivos to authenticated;

grant select, insert, update
  on table public.comprobantes, public.lineas_comprobante, public.consecutivos
  to service_role;
grant select on table public.emisores, public.clientes to service_role;

alter table public.comprobantes enable row level security;
alter table public.lineas_comprobante enable row level security;
alter table public.consecutivos enable row level security;

-- Las políticas dicen de quién es cada fila. Que un emitido no cambia lo dicen los
-- triggers de abajo, que valen también para el servidor.
create policy "El dueño ve los comprobantes de su emisor" on public.comprobantes
  for select to authenticated
  using (emisor_id = (select public.emisor_actual()));

create policy "El dueño crea borradores en su emisor" on public.comprobantes
  for insert to authenticated
  with check (emisor_id = (select public.emisor_actual()));

create policy "El dueño cambia los borradores de su emisor" on public.comprobantes
  for update to authenticated
  using (emisor_id = (select public.emisor_actual()))
  with check (emisor_id = (select public.emisor_actual()));

create policy "El dueño borra los borradores de su emisor" on public.comprobantes
  for delete to authenticated
  using (emisor_id = (select public.emisor_actual()));

create policy "El dueño maneja las líneas de sus comprobantes" on public.lineas_comprobante
  for all to authenticated
  using (
    comprobante_id in (
      select id from public.comprobantes where emisor_id = (select public.emisor_actual())
    )
  )
  with check (
    comprobante_id in (
      select id from public.comprobantes where emisor_id = (select public.emisor_actual())
    )
  );

create policy "El dueño ve la numeración de su emisor" on public.consecutivos
  for select to authenticated
  using (emisor_id = (select public.emisor_actual()));

-- Un comprobante emitido no cambia, lo pida quien lo pida.
create function public.proteger_comprobante_emitido() returns trigger
language plpgsql
-- Corre con los permisos del dueño de la tabla: la regla no depende de lo que pueda ver
-- quien hace el cambio.
security definer
set search_path = ''
as $$
declare
  -- Lo único que sigue cambiando. Una columna nueva queda protegida si no se suma acá.
  v_libres text[] := array['estado'];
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

create trigger proteger_comprobante_emitido
  before update or delete on public.comprobantes
  for each row execute function public.proteger_comprobante_emitido();

create function public.proteger_lineas_emitidas() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estado text;
begin
  -- `for share` espera a una emisión en curso y después lee el estado que dejó. El filtro
  -- por estado no puede ir en el `where`: miraría el estado de antes de esperar, no
  -- bloquearía nada y la línea entraría en un comprobante recién emitido.
  for v_estado in
    select estado from public.comprobantes
    where id in (old.comprobante_id, new.comprobante_id)
    for share
  loop
    if v_estado <> 'borrador' then
      raise exception 'Las líneas de un comprobante emitido no se cambian.'
        using errcode = 'restrict_violation';
    end if;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger proteger_lineas_emitidas
  before insert or update or delete on public.lineas_comprobante
  for each row execute function public.proteger_lineas_emitidas();

-- Emite un borrador: escribe los montos, reserva el consecutivo y guarda las copias. Si
-- algo falla, no queda nada, tampoco el número. Si ya estaba emitido, lo devuelve igual.
--
-- `p_lineas` es una lista con un objeto por línea del borrador: numero, monto_total,
-- sub_total, tarifa, impuesto y monto_total_linea.
create function public.emitir_comprobante(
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

-- Solo el servidor emite: es quien valida los datos, calcula los montos y toma el tipo de
-- cambio del día.
revoke execute on function public.emitir_comprobante(
  uuid, uuid, timestamptz, numeric, text, jsonb,
  numeric, numeric, numeric, numeric, numeric, numeric
) from public, anon, authenticated;
grant execute on function public.emitir_comprobante(
  uuid, uuid, timestamptz, numeric, text, jsonb,
  numeric, numeric, numeric, numeric, numeric, numeric
) to service_role;
