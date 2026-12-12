-- Tipo de cambio del dólar, uno por día de Costa Rica (decisión 0017). El de Hacienda
-- es el mismo para todos y no tiene emisor. El que una persona escribe a mano vale solo
-- para el suyo: si fuera de todos, alguien podría cambiar las facturas de los demás.
create table public.tipos_cambio (
  id uuid primary key default gen_random_uuid(),
  -- El día de Costa Rica. Lo calcula la app en `dominio/fechas`: el current_date de la
  -- base está en UTC y cambia de día a las 6 de la tarde.
  fecha date not null,
  -- Quien lo escribe a mano no dice de qué emisor es: la base pone el suyo.
  emisor_id uuid default public.emisor_actual()
    references public.emisores (id) on delete cascade,
  fuente text not null check (fuente in ('hacienda', 'manual')),
  -- Colones por dólar. Decisión 0003: numeric(18,5) y por debajo de diez mil millones.
  venta numeric(18, 5) not null check (venta > 0 and venta < 10000000000),
  -- La factura usa solo la venta, así que a mano no se pide la compra.
  compra numeric(18, 5) check (compra > 0 and compra < 10000000000),
  constraint tipos_cambio_manual_con_emisor
    check ((fuente = 'manual') = (emisor_id is not null)),
  constraint tipos_cambio_hacienda_con_compra
    check ((fuente = 'hacienda') = (compra is not null)),
  -- Sin `nulls not distinct`, dos nulos cuentan como distintos y el de Hacienda se
  -- podría guardar dos veces el mismo día.
  constraint tipos_cambio_uno_por_dia unique nulls not distinct (fecha, emisor_id)
);

-- El de Hacienda lo guarda solo el servidor. Una sesión escribe únicamente el suyo.
revoke all on table public.tipos_cambio from anon, authenticated, service_role;
grant select, insert, update on table public.tipos_cambio to authenticated;
grant select, insert on table public.tipos_cambio to service_role;

alter table public.tipos_cambio enable row level security;

create policy "Todos ven el tipo de cambio de Hacienda y el dueño, el suyo"
  on public.tipos_cambio
  for select to authenticated
  using (emisor_id is null or emisor_id = (select public.emisor_actual()));

create policy "El dueño escribe el tipo de cambio de su emisor" on public.tipos_cambio
  for insert to authenticated
  with check (emisor_id = (select public.emisor_actual()));

create policy "El dueño corrige el tipo de cambio de su emisor" on public.tipos_cambio
  for update to authenticated
  using (emisor_id = (select public.emisor_actual()))
  with check (emisor_id = (select public.emisor_actual()));
