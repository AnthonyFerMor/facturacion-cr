-- pg_cron llama al procesador de trabajos cada minuto por pg_net (decisión 0004).
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- La dirección del procesador y su secreto están en Supabase Vault, con los nombres
-- `procesador_url` y `procesador_secreto`. Donde no están cargados (la base local,
-- una base recién creada) la función no hace nada: en local un script hace de cron.
create function public.llamar_al_procesador()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_url text;
  v_secreto text;
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'procesador_url';
  select decrypted_secret into v_secreto
  from vault.decrypted_secrets where name = 'procesador_secreto';

  if v_url is null or v_secreto is null then
    return;
  end if;

  -- pg_net corta la llamada a los pocos segundos si no se le indica otra cosa. El
  -- procesador trabaja hasta 25 segundos por llamada, así que se le dan 30: más que
  -- eso y menos que el minuto que separa una llamada de la siguiente.
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secreto),
    timeout_milliseconds := 30000
  );
end;
$$;

-- Lee secretos: solo la ejecuta el dueño, que es quien corre el cron.
revoke execute on function public.llamar_al_procesador() from public, anon, authenticated;

select cron.schedule('procesar-trabajos', '* * * * *', 'select public.llamar_al_procesador()');
