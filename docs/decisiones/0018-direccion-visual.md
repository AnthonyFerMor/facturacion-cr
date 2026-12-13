# 0018. Dirección visual: el papel de valor y el sello de guilloché

Fecha: 2026-12-13. Estado: propuesta. Reemplaza la dirección anterior de [diseño](../diseno.md), la del archivo de una oficina contable.

## Contexto

La primera versión del diseño era una hoja blanca sobre gris, con pestañas de carpeta, títulos con serifa y un azul. Se recorrieron todas las pantallas a 1280 y a 390 px y se anotó esto:

- El inicio repetía las pestañas en forma de lista. Nada mostraba una factura, que es lo que la app produce.
- La entrada era una caja de 400 px en medio de un fondo gris.
- A 390 px la tabla de servicios cortaba el código y dejaba la unidad y el precio fuera de la pantalla, y la de clientes, el correo. Se llegaba a ellos solo desplazando la tabla, sin nada que lo avisara.
- En los formularios de cliente, de servicio y de credenciales, más de la mitad de la hoja quedaba vacía. La ayuda medía 12 px.
- El PDF era texto sin jerarquía: el total pesaba lo mismo que la fecha.

También se miraron las páginas públicas de Stripe Invoicing, FreshBooks, Wave, Invoice Ninja, Xero, Quipu y Alegra. Casi todas ponen una factura o una lista de facturas en la imagen principal. De ahí sale ponerla en el centro. Casi todas usan azul o morado, y Alegra, que opera en Costa Rica, un turquesa.

## Decisión

- El mundo del diseño pasa a ser el papel de valor: billetes y timbres. Es propio de un documento fiscal y ninguna de esas páginas lo usa.
- La factura dibujada es el centro de la entrada y del inicio, y acompaña a los formularios con lo que se va escribiendo.
- Cada identificación tiene un sello de guilloché, calculado en `src/componentes/roseta.ts` con su texto como semilla. Se dibuja en SVG, sin imágenes ni dependencias, y el PDF usa la misma función.
- Las secciones pasan de pestañas a una barra lateral, y en un teléfono a una barra fija abajo.
- Las filas de una tabla se apilan en un teléfono. Las filas y las celdas llevan su `role` escrito, porque al cambiar su `display` el navegador les puede quitar el de tabla.
- Archivo reemplaza a Public Sans y a Source Serif 4. Tiene eje de ancho, así que una sola familia da los títulos anchos y el texto.

## Alternativas descartadas

- Retocar los colores y los espacios de la versión anterior: arreglaba la tabla y los huecos, pero no mostraba lo que hace la app.
- Un panel con gráficos y montos: la app todavía no emite, así que los datos serían inventados. El resumen del mes tiene su propia tarea.
- Una ilustración o una foto: no dice nada del emisor y hay que mantenerla.
- Las iniciales de cada cliente: dos clientes con las mismas se ven iguales.

## Consecuencias

- Las pantallas que faltan (nueva factura, detalle y lista de comprobantes) parten de `Factura`, `Plancha` y `Sello`.
- El sello no es un mecanismo de seguridad. Dos identificaciones pueden dar dibujos parecidos, y alguna vez el mismo.
- Cambiar los rangos de `roseta.ts` cambia el sello de todos, también en los PDF que se generen después. Conviene no tocarlos cuando la app emita.
- La entrada usa los datos de `comprobante-de-prueba.ts`. Si ese archivo se borra con la ruta de prueba del PDF, sus datos se mudan.
