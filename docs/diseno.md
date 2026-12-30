# Diseño

La razón de la dirección y lo que se descartó están en la [decisión 0018](decisiones/0018-direccion-visual.md).

## Dirección

- Producto. Una persona que trabaja por su cuenta en Costa Rica emite su factura de exportación en dólares, la ve aceptada por Hacienda y la deja archivada.
- Carácter. Exacta, oficial, con oficio de imprenta.
- Mundo. El papel de valor: los billetes, los timbres fiscales y su guilloché, el dibujo de curvas finas que se cruzan. La tinta es verde y la segunda tinta, de color guayaba.
- Momento. La factura, dibujada como un papel sobre una plancha verde. Está en la entrada (con datos inventados), en el inicio y, en vivo, al editar el emisor, un cliente, un servicio o una factura.
- Firma. El sello: una roseta de guilloché que sale de los dígitos de una identificación. La misma identificación da siempre el mismo sello. Va en el timbre de la factura, en la lista de clientes y en el PDF. Es un adorno para reconocer de un vistazo: no firma ni comprueba nada, y ninguna pantalla tiene que dar a entender lo contrario.

## Reglas

- El color a fondo está solo en la plancha. La barra, los formularios y las listas son tarjetas blancas sobre un gris con apenas verde.
- Un solo acento, el verde de tinta, para la acción principal, la selección y la parte del número que dice el tipo. El color guayaba va solo en el dibujo del sello.
- La plancha aparece una vez por pantalla. Lo que falta de la factura queda como un renglón en blanco, nunca con datos inventados, salvo en la entrada, donde la leyenda dice que es un ejemplo.
- Los números oficiales van partidos en sus partes, con el nombre de cada una debajo: la numeración (sucursal, terminal, tipo y número) y la clave de 50 dígitos (país, fecha, emisor, consecutivo, situación y código de seguridad).
- En una computadora las secciones van en una barra a la izquierda. Hasta 900 px de ancho van fijas abajo, al alcance del pulgar.
- Los grupos de un formulario son tarjetas. Al lado va cómo queda en la factura; por debajo de 1180 px, después del botón de guardar. En la vista previa de una factura el papel va siempre antes del botón: es lo que hay que revisar para emitir.
- Hasta 640 px cada fila de una tabla se apila, con sus datos etiquetados. Ningún dato queda fuera de la pantalla.
- El estado se muestra con un punto de color y su texto, nunca solo con color. Un error general lleva además un ícono.
- Lo que falta para poder seguir no es un error. Lleva el punto de espera, dice qué es y ofrece ir a completarlo.
- Un número que se puede leer de dos maneras tampoco es un error. «1,200» se guarda como uno con veinte, y el campo lo dice mientras se escribe, con el punto de espera. No frena, porque 45,125 es un precio válido.
- Una lista vacía dice qué va a haber ahí, deja marcado el lugar del sello y ofrece crear lo primero.
- Tipografía: Archivo en todo, con los títulos en peso 600 y un ancho de 112 %. IBM Plex Mono solo para los números partidos en sus partes y las horas de la bitácora. El texto de ayuda mide 13 px; nada baja de 12.
- Las cifras usan un solo formato, el de `es-CR`, con dos decimales y números tabulares.
- Iconos de lucide, de 18 px y trazo de 1,5, en `src/componentes/icono.tsx`.
- Espacios en múltiplos de 4 px. Esquinas de 4 px en el papel, 8 en los controles y 12 en las tarjetas.
- La versión 1 solo tiene tema claro.
- El modo simulado se dice siempre en la barra, con texto.
- El borde de un campo tiene contraste de 3:1 con su fondo, porque es lo único que lo delimita. El texto llega a 4,5:1.

Los valores están una sola vez en `src/app/globals.css`, y los componentes compartidos en `src/componentes/` ([decisión 0012](decisiones/0012-estilos-con-css-modules.md)). El PDF repite los colores y la letra en `src/servidor/pdf/documento.tsx`.
