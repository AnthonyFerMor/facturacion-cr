# Diseño

## Dirección

- Producto. Una persona que trabaja por su cuenta en Costa Rica emite su factura de exportación en dólares, la ve aceptada por Hacienda y la deja archivada.
- Carácter. Meticulosa, tranquila, de archivo.
- Mundo. El archivo de una oficina contable: la hoja con su membrete, la carpeta con pestañas, la tinta azul del lapicero y el sello de recibido.
- Momentos. El membrete del emisor tal como sale en la factura: en el inicio y, en vivo, al editar el emisor. Más adelante, el comprobante dibujado como una hoja con su sello, en el detalle y en la vista previa al emitir, y en el resumen del mes el total en colones y las barras de los últimos doce meses.
- Firma. Los números oficiales partidos en sus partes, con el nombre de cada una debajo: la numeración (sucursal, terminal, tipo y número) y la clave de 50 dígitos (país, fecha, emisor, consecutivo, situación y código de seguridad), cada vez que se identifica un comprobante.

## Reglas

- Cada pantalla es una hoja blanca sobre el escritorio gris, con esquinas de 4 px. Las secciones son pestañas de carpeta pegadas al borde de arriba de la hoja; la de la pantalla actual es del mismo papel que la hoja.
- Las superficies usan una sola escala de grises apenas fríos. El color está en el acento y en los estados.
- Un solo acento, el azul de tinta, para la acción principal, la selección, la parte del número que dice el tipo y el mes en curso.
- Las listas son renglones de libro: una raya firme bajo el encabezado y rayas finas entre filas, sin tarjetas. La misma raya firme cierra el membrete.
- El estado de un comprobante se muestra con un punto de color y su texto, y en el detalle con el sello. Nunca solo con color.
- Tipografía: Source Serif 4 para los títulos, el membrete y las cifras grandes; Public Sans en pesos 400 y 500 para la interfaz; IBM Plex Mono solo para los números partidos en sus partes y las horas de la bitácora.
- Las cifras usan un solo formato, el de `es-CR`, con dos decimales y números tabulares.
- Iconos de lucide, de 18 px y trazo de 1,5.
- Espacios en múltiplos de 4 px.
- La versión 1 solo tiene tema claro.
- El modo simulado se dice siempre en la barra superior, con texto.
- El borde de un campo tiene contraste de 3:1 con su fondo, porque es lo único que lo delimita.

Los valores están una sola vez en `src/app/globals.css`, y los componentes compartidos en `src/componentes/` ([decisión 0012](decisiones/0012-estilos-con-css-modules.md)).
