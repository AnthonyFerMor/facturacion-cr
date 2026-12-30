# 0014. El PDF del comprobante con @react-pdf/renderer

Fecha: 2026-12-11. Revisada: 2026-12-29. Estado: aceptada.

## Contexto

El comprobante se entrega con su representación gráfica en PDF, que se arma en el servidor y se guarda como `clave.pdf` ([arquitectura](../arquitectura.md)). El [plan](../plan.md) pedía probar primero @react-pdf/renderer en una ruta del servidor y pasar a pdfmake si fallaba.

La prueba fue `GET /api/pdf/prueba`: una página con un comprobante inventado. Con la app compilada (Next.js 16.4.6, React 19.3.1 y Node 24) respondió un PDF de 12 KB en 0,2 s la primera vez y en 0,03 s las siguientes, con las tildes, la eñe, el signo de colón, los montos y la clave en texto que se puede copiar y buscar.

## Decisión

- El PDF se arma con `@react-pdf/renderer`, fijado en la versión 4.9.2. El documento es un componente de React, como el resto de la interfaz.
- El documento recibe todos los datos como texto, ya calculados y con su formato. No suma, no redondea y no formatea: un monto del PDF solo puede ser el que le pasaron.
- La fuente es Archivo, la de la interfaz desde la [decisión 0018](0018-direccion-visual.md) (antes, Public Sans), guardada en `src/servidor/pdf/fuentes/` con su licencia (SIL Open Font License 1.1). Con Helvetica, la fuente por defecto, la librería escribe «¡508,25» donde va «₡508,25» y no da ningún error.
- Antes de dibujar, `generarPdf` busca cada letra del comprobante en la fuente. Si falta alguna, devuelve `ok: false` con las que faltan. La librería no avisa: usa Helvetica y escribe otra letra, así que «Ромашка ООО» salía «><0H:0». También falta la tilde que la fuente no tiene unida a su letra, como en «Fẹ́mi»: la librería la corre sobre la letra siguiente. `obtenerPdf` devuelve ese motivo sin guardar nada. No lanza, porque la cola repite lo que lanza y esto daría siempre lo mismo.
- Las palabras no se cortan con guion. Por defecto la librería las corta con reglas del inglés. Una de más de 20 letras, como un correo o una dirección web, se corta donde haga falta y sin guion.
- `src/servidor/pdf/datos.ts` pasa el comprobante emitido a esos textos. Muestra los montos con hasta cinco decimales, los que guarda la base, y no hace ninguna cuenta. Por eso el PDF no trae el total en colones: el comprobante no lo tiene.
- El contenido sale de la norma. El artículo 5 de la [resolución](../referencias.md) pide mostrar el contenido del comprobante. La nota 1 del Anexo pide juntos el tipo de documento, la clave y el consecutivo. El tipo va con su nombre de la nota 3, también en una nota de crédito. Los códigos de condición de venta, medio de pago y unidad van con su descripción. El código QR no va: su entrada en vigor está suspendida (transitorio III).
- Un comprobante del modo simulado lleva la marca «Simulado» en todas las páginas.
- `obtenerPdf` guarda `clave.pdf` junto al XML firmado, y solo si el XML ya está. Una vez guardado no cambia: el que se descarga es el que recibió el cliente.
- Las pruebas leen el PDF con `pdfjs-dist`, el lector de PDF de Firefox, como dependencia de desarrollo. No va en la app.

## Alternativas descartadas

- pdfmake: era el plan si la primera fallaba, y no falló, así que no se probó. Escribe el PDF con la misma librería de base, pdfkit, y describe el documento con objetos propios en vez de componentes.
- Imprimir una pantalla con un navegador en el servidor: hay que llevar un Chrome entero a la función para armar una hoja.
- Buscar los textos en los bytes del PDF, sin un lector: el contenido va comprimido y las letras van como números de glifo de la fuente, así que la prueba tendría que repetir el trabajo de un lector.

## Consecuencias

- La fuente se lee del disco. El build la incluye entre los archivos de la función porque su ruta se arma con `process.cwd()` y textos fijos; si se mueve o la ruta pasa a depender de una variable, hay que volver a revisar el archivo `route.js.nft.json` de la ruta que lo use, dentro de `.next/server/app`. En Vercel todavía no se probó.
- Están el peso normal, el medio y el seminegro ancho de los títulos, un archivo cada uno. Otro peso pide guardar y registrar su archivo.
- La fuente tiene las letras latinas, con las tildes del vietnamita, el polaco o el turco. Del griego tiene solo Δ, Ω, μ y π. No tiene ninguna del cirílico, el árabe, el chino ni el japonés, ni la ʻokina de «Hawaiʻi», ni las letras con dos tildes del yoruba. Un comprobante con una letra que falta, en cualquiera de sus textos, se queda sin PDF.
- El tiempo crece con las líneas: 45 tardaron 0,1 s y mil, el máximo del Anexo, 8 s. `obtenerPdf` arma el PDF cada vez, aunque ya esté guardado.
- El PDF sale sin etiquetas de estructura, así que un lector de pantalla lee el texto pero no sabe qué es un título o una tabla.
- La ruta de prueba se borró al llegar el PDF del comprobante. Ninguna ruta lo usa todavía: el primer recorrido de Playwright que lo pida va con los correos o con las descargas.
