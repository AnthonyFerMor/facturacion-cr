# 0023. La referencia de una nota de crédito y de una reemisión

Fecha: 2026-12-29. Estado: aceptada.

## Contexto

Una factura que Hacienda aceptó no se borra. Se anula con una nota de crédito (artículo 10 del [reglamento](https://www.hacienda.go.cr/docs/REGLAMENTO_DE_COMPROBANTES_ELECTRONICOS.pdf)). Una rechazada no tiene validez: se emite otra que diga a cuál sustituye, sin nota de crédito (artículo 19). En los dos casos, el XML nuevo lleva en `InformacionReferencia` los datos del otro comprobante.

El 29 de diciembre de 2026 se compararon los códigos del [plan](../plan.md) con las notas 9 y 10 del [Anexo](https://www.hacienda.go.cr/docs/ANEXOS_Y_ESTRUCTURAS_V4.4.pdf), y coinciden. El Anexo pide además:

- Una razón de 3 a 180 caracteres. El XSD la deja opcional.
- Que los datos correspondan al comprobante de referencia: nombra el encabezado, el tipo de cambio y el CAByS. Una nota con otra identificación del receptor se rechaza. Entre una factura y su nota pueden cambiar el emisor, el cliente y el tipo de cambio del día.
- Que las notas de una factura no sumen más que ella.

## Decisión

| | Anular una factura aceptada | Reemitir una rechazada |
| --- | --- | --- |
| Qué se emite | Nota de crédito (03) por el total | Factura de exportación (09) |
| `Codigo` (nota 9) | 01, «Anula Documento de Referencia» | 16, «Sustituye comprobante electrónico rechazado» |
| `TipoDocIR` (nota 10) | 19, «Factura Electrónica de Exportación» | 10, «Comprobante electrónico rechazado por el Ministerio de Hacienda» |

- `Razon` es el nombre que la nota 9 le da al código.
- De la referencia se guarda solo `referencia_id`. La clave y la fecha se leen del otro comprobante, que ya no cambia: `aceptado` y `rechazado` son estados finales.
- `dominio/referencia` arma la referencia o dice por qué no se puede. La base vuelve a comprobar la misma regla en un trigger, y que los dos comprobantes sean del mismo emisor y del mismo ambiente.
- `emitir_nota_de_credito` crea la nota y la emite en una transacción. Todo sale de la copia que guardó la factura ([decisión 0019](0019-que-se-congela-al-emitir.md)), también el ambiente y el tipo de cambio. El número es de la serie del tipo 03.
- A un comprobante lo anula o lo reemplaza uno solo, sin contar los que Hacienda rechazó. Un segundo clic en anular devuelve la nota que ya existe.
- Una reemisión es un borrador con `referencia_id`. Se corrige y se emite como cualquier otro, con los datos y el tipo de cambio de ese día.

## Alternativas descartadas

- Guardar también los códigos y la razón: cada caso tiene un solo valor posible. Si la persona va a escribir la razón, la columna se agrega con esa pantalla.
- Emitir la nota con `emitir_comprobante`: copia el emisor y el cliente de hoy, y pide el tipo de cambio del día.
- Dejar la nota en borrador hasta que la persona la emita: una línea cambiada en el medio, y ya no es por el total.
- Los códigos 13 y 15, «por error material»: llevan el efecto contable al período de la factura. Con el 01 queda en el de la nota.

## Consecuencias

Facturar de nuevo después de anular con el 01 pide el código 07 en la factura nueva. La app no lo pone.

Si Hacienda rechaza una nota de crédito, se puede emitir otra. Esa nota se refiere a la factura y no dice a qué nota sustituye.

El Anexo rechaza una referencia de más de diez años. La app no lo comprueba.
