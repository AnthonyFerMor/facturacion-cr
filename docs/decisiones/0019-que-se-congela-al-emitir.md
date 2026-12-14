# 0019. Qué se congela al emitir y quién lo cuida

Fecha: 2026-12-13. Estado: aceptada.

## Contexto

Las decisiones [0006](0006-consecutivos-en-la-base.md) y [0007](0007-emision-y-envio-idempotentes.md) dicen que `emitir_comprobante` saca un borrador de `borrador` y reserva su número en una sola transacción. Faltaba decidir quién la llama, dónde viven los montos y cómo se impide cambiar lo emitido.

- El servidor lee el borrador en una transacción y lo emite en otra. En el medio, la misma persona puede cambiar una línea desde otra pestaña.
- Una sesión puede llamar a la API de la base sin pasar por la pantalla.
- Las llaves foráneas no pasan por RLS: con una llave simple, un borrador podría apuntar al cliente de otro emisor, y al emitirlo se copiarían sus datos.

## Decisión

- Solo el servidor llama a `emitir_comprobante`, con la llave de servicio. Dice de qué emisor tiene que ser el comprobante, y si no coincide, la función responde que no existe.
- Un borrador no guarda montos: la pantalla los calcula con `dominio/` cada vez que lo muestra. Al emitir, el servidor los calcula y la función los escribe. Una sesión solo tiene permiso sobre las columnas que llena la persona.
- La base no calcula los montos, los comprueba: cada línea tiene que dar cantidad por precio, y la venta, el impuesto y el total tienen que ser la suma de las líneas. Si el borrador cambió en el medio, no se emite.
- El emisor y el cliente se copian en columnas propias del comprobante, en la misma transacción.
- Un trigger rechaza cualquier cambio a un comprobante emitido y a sus líneas, también del servidor. Quedan libres el estado y la clave, que se escribe una sola vez. Compara la fila entera, así que una columna nueva queda protegida si nadie dice lo contrario.
- Un comprobante emitido se borra solo junto con su emisor, al borrar la cuenta.
- `comprobantes` apunta al cliente con `(cliente_id, emisor_id)`.

## Alternativas descartadas

- Dejar que la sesión llame a la función: la persona podría emitir con montos o con un tipo de cambio que el servidor no calculó.
- Guardar los montos también en el borrador: habría que recalcularlos igual al emitir, y mientras tanto podrían no corresponder a sus líneas.
- Que la función reemplace las líneas por las que manda el servidor: una línea agregada desde otra pestaña desaparecería sin aviso.
- Guardar las copias en una columna `jsonb`: menos columnas, pero sin tipos de TypeScript y sin que la base pida cada dato.
- Cuidar lo emitido solo con políticas RLS: la llave de servicio no pasa por ellas, y a una sesión le responderían con cero filas cambiadas en vez de un error.

## Consecuencias

Los nombres de las columnas son los del XML. Quien arme el XML lee el comprobante guardado y no vuelve a calcular.

Sumar una columna que cambia después de emitir, como la ruta de un archivo, pide agregarla a la lista del trigger.

Los totales que la app repite en la factura de exportación (servicios exentos, exento y venta neta) no se comprueban contra las líneas. Los da `calcularResumen`, con sus propias pruebas.
