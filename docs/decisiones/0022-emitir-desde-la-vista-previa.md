# 0022. La factura se emite desde su vista previa

Fecha: 2026-12-29. Estado: aceptada.

## Contexto

Emitir gasta un número y no tiene vuelta atrás: después la base rechaza cualquier cambio ([decisión 0019](0019-que-se-congela-al-emitir.md)). La pantalla tiene que dejar ver lo que se va a emitir y aguantar un doble clic.

- `emitir_comprobante` no emite dos veces el mismo borrador. Si un solo botón guardara y emitiera una factura nueva, dos clics crearían dos borradores, y cada uno saldría con su número.
- Entre que la persona mira la vista previa y aprieta «Emitir» puede cambiar el borrador en otra pestaña, el emisor, el cliente o el tipo de cambio.
- El cliente de Supabase no abre transacciones. Guardar el cliente y cada línea por separado puede dejar una factura con parte de las líneas.
- Sin una llave vigente, la factura quedaría emitida y sin XML hasta que la persona cargue una.

## Decisión

- Son dos pantallas. El formulario guarda el borrador, y la vista previa, que el servidor arma con lo guardado, es la única que lo emite. «Guardar borrador» deja a la persona en el formulario y dice a qué hora guardó; los guardados que siguen cambian ese mismo borrador.
- «Emitir» no manda montos ni datos de la factura: manda su `id` y una huella de lo que se mostró. El servidor vuelve a leer todo, lo valida, calcula los montos y compara la huella. Si algo cambió, no emite y pide revisarla otra vez.
- Antes de reservar el número, el servidor comprueba los datos del emisor, con su dirección, y que haya una llave sin vencer para su ambiente. Lo que falta se dice con el enlace a la pantalla donde se completa.
- `guardar_borrador` guarda el cliente y reemplaza todas las líneas en una transacción, con la sesión de la persona.
- Cada línea sale de un servicio en dólares y se queda con su copia del código CAByS, el detalle y la unidad. La cantidad y el precio se escriben en la factura. La tarifa se elige una vez y vale para todas las líneas.
- Mientras no exista el trabajo `enviar`, la acción de emitir firma apenas emite. Si la firma falla, la factura sigue emitida y su pantalla ofrece firmarla de nuevo.
- El XML se descarga por una ruta que comprueba la sesión y de quién es la factura.

## Alternativas descartadas

- Un botón «Emitir» en el formulario, con una confirmación encima: lo que se confirma es lo que hay en el navegador y no lo que guardó el servidor.
- Mandar los montos de la vista previa y compararlos: no se ve un cambio en el cliente ni en el detalle de una línea.
- Guardar cada línea al escribirla, sin un botón: son más llamadas y más estados a medias, para una factura que en general lleva una o dos líneas.
- Guardar en la línea el `id` del servicio: si el servicio cambia, un borrador viejo cambiaría sin que nadie lo toque.
- Mostrar el número que va a llevar: hasta emitir no está reservado, y otra factura puede tomarlo antes.

## Consecuencias

Cambiar el detalle de una línea pide editar el servicio o crear otro.

Cuando el trabajo `enviar` se encargue de firmar, la acción de emitir deja de hacerlo. La pantalla ya muestra una factura emitida que todavía no tiene clave y se actualiza sola hasta que aparece.

El tipo de cambio de la vista previa vale hasta la medianoche. Una factura que se revisó antes y se emite después pide revisarla otra vez.
