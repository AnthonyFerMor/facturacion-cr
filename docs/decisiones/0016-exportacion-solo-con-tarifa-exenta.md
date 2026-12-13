# 0016. La factura de exportación, solo con tarifa exenta

Fecha: 2026-12-12. Estado: aceptada.

## Contexto

Cada línea de la factura de exportación lleva un código de tarifa de la nota 8.1 del Anexo 4.4, y el resumen suma las líneas en un total distinto según ese código. El XSD acepta los once códigos, pero las reglas del Anexo los reparten así:

- 10, «Tarifa Exenta»: suma en `TotalServExentos` y `TotalExento`.
- 01, «Tarifa 0%», y 11, «Tarifa 0% sin derecho a crédito»: son «no sujetos» y suman en `TotalServNoSujeto` y `TotalNoSujeto`. El Anexo marca esos dos campos como inexistentes en la factura de exportación, y el XSD no los tiene.
- 02, 03, 04, 08 y 09: llevan IVA y suman en `TotalServGravados` y `TotalGravado`.
- 05, 06 y 07: son solo para notas de crédito y de débito.

`TotalVenta` es la suma de lo gravado, lo exento, lo exonerado y lo no sujeto. En una factura de exportación, una línea con el código 01 o el 11 no entra en ningún total, y el resumen no cuadra con las líneas.

## Decisión

El cálculo de la factura de exportación admite solo el código 10, que es también el que la app propone. Con cualquier otro no calcula la línea y devuelve `tarifa-no-admitida`.

Las líneas no llevan descuento. El Anexo lo deja opcional y el [producto](../producto.md) no lo pide.

## Alternativas descartadas

- Aceptar los once códigos y calcular todo como exento: con una línea al 13 %, el total saldría sin el impuesto.
- Sumar las líneas con código 01 u 11 en `TotalServExentos`: el Anexo define ese campo para el código 10 y rechaza el comprobante si el cálculo no se cumple.
- Calcular también las tarifas gravadas: el IVA es de la factura local, en la última etapa.

## Consecuencias

La pantalla de nueva factura tiene una sola tarifa para ofrecer, con el enlace a la norma. Si un contador dice que a una exportación le toca otra, hace falta una decisión nueva. Para el código 01 o el 11, antes hay que saber en qué total los espera Hacienda.

Sumar descuentos cambia el subtotal de la línea y agrega `TotalDescuentos` al resumen.
