# 0021. Un trabajo por paso, y el cierre guarda el resultado

Fecha: 2026-12-29. Estado: aceptada.

## Contexto

La [decisión 0007](0007-emision-y-envio-idempotentes.md) pide esperas que no son fallas: hasta cuatro envíos con cinco consultas cada uno y, una vez recibido el comprobante, consultas durante un día. La cola solo sabe reintentar un trabajo que falló, cinco veces ([decisión 0004](0004-cola-de-trabajos-en-postgres.md)).

Además, cada paso cambia varias cosas: cierra su trabajo, mueve el comprobante y deja listo el paso siguiente. Si el procesador muere en el medio, el comprobante puede quedar en `enviado` sin ningún trabajo que lo consulte.

## Decisión

Cada paso es un trabajo nuevo, con su número en la columna `paso`. Los cinco intentos de la cola quedan para las fallas de la app: la base, Storage o el validador del XSD ocupado.

El ejecutor devuelve el resultado y no lo escribe. `cerrar_trabajo` recibe el estado nuevo del comprobante, su mensaje y el paso que sigue, y los guarda en la misma transacción en que cierra el trabajo. Si ese intento ya no es el dueño del trabajo, no guarda nada.

Tres reglas valen para cualquiera que mueva un comprobante, así que están en triggers de la base:

- Un comprobante que entra en `en_cola` crea su trabajo `enviar`. Así, `emitir_comprobante` y un reintento lo crean en su propia transacción.
- Cada cambio de estado y la firma quedan en `eventos_comprobante`.
- Si un `enviar` o un `consultar` agota sus intentos, su comprobante pasa a `error`.

Las llamadas a Hacienda las anota la app apenas vuelven, antes de cerrar el trabajo. Un envío y una falla se anotan siempre. Una consulta que contesta lo mismo que la llamada anterior no se anota.

Los tiempos están en `src/servidor/trabajos/tiempos.ts`:

| Trabajo | Esperas |
| --- | --- |
| `enviar`, después de un envío sin respuesta | Consulta a los 20 segundos y después espera 40, 80, 160 y 300 segundos entre una y otra. Suman diez minutos. Entonces reenvía, tres veces como mucho. |
| `consultar` | 5 segundos, el doble cada vez hasta llegar a 10 minutos, y después cada 10 minutos hasta cumplir tres horas. De ahí en adelante, cada hora hasta cumplir un día. Son 45 consultas. |

Reintentar un comprobante en `error` lo devuelve a `en_cola` y empieza otra vez desde el primer envío, con el archivo guardado. Si Hacienda ya lo tenía, contesta que está repetido y la consulta sigue desde ahí.

## Alternativas descartadas

- Reprogramar el mismo trabajo en cada espera. El contador de intentos dejaría de decir cuántas veces falló, y es también lo que identifica al dueño del trabajo.
- Esperar dentro del paso. Una función de Vercel tiene un tiempo máximo, y la cola da dos minutos a cada trabajo.
- Que la app escriba el estado y cree el paso siguiente con llamadas separadas. No hay transacción entre ellas.
- Copiar `emitir_comprobante` para que inserte el trabajo. Son 110 líneas por un `insert`, y el reintento necesitaría el suyo.

## Consecuencias

Un comprobante que Hacienda contesta enseguida deja tres o cuatro filas en `trabajos`. El peor caso, 69: 24 de `enviar` y 45 de `consultar`.

En la nube pg_cron llama al procesador una vez por minuto, así que las primeras consultas salen más separadas que en la tabla.
