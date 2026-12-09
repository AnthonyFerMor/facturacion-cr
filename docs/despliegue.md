# Despliegue

La app corre en Vercel y la base en un proyecto de Supabase en la nube, en `us-east-1`, la misma región de las funciones de Vercel (`iad1`). Todo se hace por CLI y Vercel no está conectado con GitHub: un merge a `main` no despliega nada ([arquitectura](arquitectura.md#entornos)).

Hacen falta las sesiones de las dos CLIs (`npx supabase login` y `npx vercel@latest login`) y una API key de Resend con permiso de envío, que los comandos de Auth leen de la variable `RESEND_API_KEY`.

## Primera vez

1. Crear el proyecto de Supabase y enlazar el repo con él:

   ```bash
   npx supabase orgs list
   npx supabase projects create facturacion-cr --org-id <org> --region us-east-1 --db-password <contraseña>
   npx supabase link --project-ref <ref>
   ```

2. Aplicar las migraciones: `npx supabase db push --remote`. Sin `--remote`, la CLI las aplica en la base local.
3. Crear el proyecto de Vercel y desconectar GitHub. Cuando `vercel link --yes` crea el proyecto, también conecta el repo de GitHub, y con esa conexión cada push a `main` desplegaría:

   ```bash
   npx vercel@latest link --yes --project facturacion-cr
   npx vercel@latest git disconnect --yes
   ```

   El link también escribe en `.env.local` un token de Vercel que la app no usa.

4. Cargar las variables y desplegar:

   ```bash
   npx vercel@latest env add NEXT_PUBLIC_SUPABASE_URL production
   npx vercel@latest env add NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY production
   npx vercel@latest deploy --prod
   ```

   La URL y la llave pública salen de `npx supabase projects api-keys`.

5. Configurar Auth con `RESEND_API_KEY` cargada: `npx supabase config diff` muestra qué cambia y `npx supabase config push` lo aplica. El bloque `[remotes.nube]` de `supabase/config.toml` vale solo para el proyecto de la nube: pone la URL de Vercel como `site_url`, cierra el registro y manda los correos por Resend. Sin ese SMTP, Supabase rechaza el push entero en el plan gratis (400 `entitlement_required`), porque no deja usar plantillas propias con su correo incorporado.

   Lo mismo se puede hacer en el panel, que es como se hizo la primera vez: Authentication, Emails, SMTP Settings con los valores del bloque `[remotes.nube.auth.email.smtp]`, y en Templates el asunto y el cuerpo de `supabase/templates/enlace-de-entrada.html` en «Magic link or OTP» y en «Confirm sign up». La plantilla importa: el enlace tiene que llevar `token_hash`, que es lo que canjea `/auth/confirmar`.
6. Crear la cuenta del dueño en el panel de Supabase: Authentication, Users, Add user, Create new user, con Auto Confirm User. Sin dominio propio, Resend solo entrega al correo de su cuenta, así que la cuenta del dueño usa ese correo. Con el registro cerrado nadie más puede crearse una cuenta.

7. Encender la cola de trabajos ([decisión 0004](decisiones/0004-cola-de-trabajos-en-postgres.md)). En Vercel, las variables del procesador:

   ```bash
   npx vercel@latest env add SUPABASE_SECRET_KEY production --sensitive
   npx vercel@latest env add SECRETO_TRABAJOS production --sensitive
   ```

   La llave de servicio es la secret key del proyecto (panel, Settings, API Keys) y el secreto, un valor al azar (`openssl rand -hex 32`). Después de desplegar, en el SQL Editor de Supabase:

   ```sql
   select vault.create_secret('https://facturacion-cr.vercel.app/api/trabajos/procesar', 'procesador_url');
   select vault.create_secret('<el mismo valor de SECRETO_TRABAJOS>', 'procesador_secreto');
   ```

   Desde el minuto siguiente, `net._http_response` muestra la respuesta del procesador: 200 y el resumen. Si `SECRETO_TRABAJOS` no coincide con el de Vault, 401.

8. Antes de cargar credenciales de Hacienda, la llave maestra del cifrado ([decisión 0005](decisiones/0005-credenciales-cifradas.md)):

   ```bash
   npx vercel@latest env add LLAVE_MAESTRA_V1 production --sensitive
   npx vercel@latest env add LLAVE_MAESTRA_ACTUAL production
   ```

   La llave es `openssl rand -base64 32` y la versión actual, `1`. Guardar una copia de la llave fuera de Vercel: si se pierde, cada emisor tiene que volver a cargar sus credenciales. Para cambiarla se agrega `LLAVE_MAESTRA_V2`, `LLAVE_MAESTRA_ACTUAL` pasa a `2` y se vuelve a desplegar; la V1 se queda mientras haya datos cifrados con ella.

## Cada despliegue

Desde `main` al día y sin cambios pendientes, porque la CLI de Vercel sube la carpeta como está:

1. Si hay migraciones nuevas: `npx supabase db push --remote --dry-run` para ver cuáles se aplican, y después sin `--dry-run`.
2. Si cambió `supabase/config.toml`: `npx supabase config diff` y `npx supabase config push`, con `RESEND_API_KEY` cargada.
3. `npx vercel@latest deploy --prod`.

En un checkout nuevo, primero `npx supabase link --project-ref <ref>` y `npx vercel@latest link --yes --project facturacion-cr`. Enlazar un proyecto de Vercel que ya existe no conecta GitHub.

## Comprobar

- La app responde en su URL de Vercel.
- La cuenta del dueño pide un enlace, lo abre y entra.
- Un correo sin cuenta ve la misma pantalla que uno con cuenta y no recibe nada.
- `select status_code, content from net._http_response order by id desc limit 1` da 200 con el resumen del procesador.

## Proyecto pausado

En el plan gratis, Supabase pausa un proyecto que pasa una semana sin uso. La app sigue respondiendo en Vercel, pero no puede leer la base ni mandar el enlace de entrada. Se reanuda desde el panel (Project Overview, Resume project) y tarda unos minutos; los datos y la configuración de Auth se conservan.
