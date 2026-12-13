# 0014. El PDF del comprobante con @react-pdf/renderer

Fecha: 2026-12-11. Estado: aceptada.

## Contexto

El comprobante se entrega con su representación gráfica en PDF, que se arma en el servidor y se guarda como `clave.pdf` ([arquitectura](../arquitectura.md)). El [plan](../plan.md) pedía probar primero @react-pdf/renderer en una ruta del servidor y pasar a pdfmake si fallaba.

La prueba es `GET /api/pdf/prueba`: una página con un comprobante inventado. Con la app compilada (Next.js 16.4.6, React 19.3.1 y Node 24) respondió un PDF de 12 KB en 0,2 s la primera vez y en 0,03 s las siguientes, con las tildes, la eñe, el signo de colón, los montos y la clave en texto que se puede copiar y buscar.

## Decisión

- El PDF se arma con `@react-pdf/renderer`, fijado en la versión 4.9.2. El documento es un componente de React, como el resto de la interfaz.
- El documento recibe todos los datos como texto, ya calculados y con su formato. No suma, no redondea y no formatea: un monto del PDF solo puede ser el que le pasaron.
- La fuente es Archivo, la de la interfaz desde la [decisión 0018](0018-direccion-visual.md) (antes, Public Sans), guardada en `src/servidor/pdf/fuentes/` con su licencia (SIL Open Font License 1.1). Con Helvetica, la fuente por defecto, la librería escribe «¡508,25» donde va «₡508,25» y no da ningún error.
- Las palabras no se cortan con guion. Por defecto la librería las corta con reglas del inglés.
- Las pruebas leen el PDF con `pdfjs-dist`, el lector de PDF de Firefox, como dependencia de desarrollo. No va en la app.

## Alternativas descartadas

- pdfmake: era el plan si la primera fallaba, y no falló, así que no se probó. Escribe el PDF con la misma librería de base, pdfkit, y describe el documento con objetos propios en vez de componentes.
- Imprimir una pantalla con un navegador en el servidor: hay que llevar un Chrome entero a la función para armar una hoja.
- Buscar los textos en los bytes del PDF, sin un lector: el contenido va comprimido y las letras van como números de glifo de la fuente, así que la prueba tendría que repetir el trabajo de un lector.

## Consecuencias

- La fuente se lee del disco. El build la incluye entre los archivos de la función porque su ruta se arma con `process.cwd()` y textos fijos; si se mueve o la ruta pasa a depender de una variable, hay que volver a revisar `.next/server/app/api/pdf/prueba/route.js.nft.json`. En Vercel todavía no se probó.
- Están el peso normal, el medio y el seminegro ancho de los títulos, un archivo cada uno. Otro peso pide guardar y registrar su archivo.
- Una palabra más larga que su columna, como la clave, no se corta: se sale. La clave va en una línea del ancho de la página.
- El PDF sale sin etiquetas de estructura, así que un lector de pantalla lee el texto pero no sabe qué es un título o una tabla.
- La ruta y los datos de prueba se borran cuando exista el PDF del comprobante de verdad.
