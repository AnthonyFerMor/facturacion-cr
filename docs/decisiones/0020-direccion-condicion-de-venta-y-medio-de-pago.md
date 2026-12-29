# 0020. La dirección del emisor, la condición de venta y el medio de pago

Fecha: 2026-12-22. Estado: aceptada.

## Contexto

Para armar la factura de exportación faltaban tres datos que la app no guardaba:

- La ubicación del emisor. El Anexo y el XSD la piden en toda factura: provincia, cantón, distrito y otras señas. Los tres primeros son códigos de una tabla aparte, `Codificacionubicacion_V4.4` (nota 14).
- La condición de venta (nota 5), obligatoria.
- El medio de pago (nota 6), obligatorio salvo en ventas a crédito.

## Decisión

El emisor guarda su código postal y sus otras señas. El código postal costarricense tiene cinco dígitos: uno de provincia, dos de cantón y dos de distrito. El armado lo parte en los tres códigos del XML.

La dirección se copia al emitir, como los demás datos del emisor ([decisión 0019](0019-que-se-congela-al-emitir.md)). Si falta, `emitir_comprobante` no emite: un número reservado no se devuelve, y sin dirección ese comprobante no se podría armar nunca.

Toda factura sale «Contado» (01) y «Transferencia – depósito bancario» (04). Son dos constantes en `dominio/factura-de-exportacion`. El [producto](../producto.md) es una factura por cada cobro de una empresa del exterior.

## Alternativas descartadas

- Tres listas de provincia, cantón y distrito. La tabla de Hacienda tiene 492 distritos, cambia cuando se crea uno y habría que mantener una copia en el repo.
- Tres campos con los códigos sueltos. Casi nadie sabe el código de su cantón, y el código postal sí se puede buscar.
- Dos columnas para la condición y el medio de pago, con un solo valor posible. Cuando la persona pueda elegir, se agregan con su pantalla.

## Consecuencias

La app revisa la forma del código postal, no que el distrito exista. Hacienda sí lo comprueba contra su tabla.

El 22 de diciembre de 2026 se comparó esa tabla con la [lista de distritos de Wikipedia](https://es.wikipedia.org/wiki/Distritos_de_Costa_Rica), que trae los códigos postales. En 487 de los 492 distritos coinciden. Los otros cinco están en cantones nuevos o reorganizados, y ahí hay que escribir el código de Hacienda: Monteverde (61201), Puerto Jiménez (61301), Puente de Piedra (20306), Bolívar (20307) y Puente Salas (40207).

Una factura a crédito, o pagada por una plataforma digital (07), hoy saldría con un dato que no es. Hace falta que la persona elija antes de usar la app con facturas así.
