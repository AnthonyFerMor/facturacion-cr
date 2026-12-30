# 0015. Qué funciones del SDK se usan y con qué límites

Fecha: 2026-12-11. Revisada: 2026-12-29. Estado: aceptada.

## Contexto

La [decisión 0002](0002-sdk-detras-de-un-adaptador.md) deja el armado, la validación y la firma en manos del SDK. Antes de construir encima se probó la versión 0.13.0 con una factura de exportación inventada: receptor del exterior (identificación tipo 05), dos líneas con tarifa exenta (código 10) y una llave .p12 generada en local. Las pruebas están en `src/hacienda/sdk.test.ts`.

El XSD que trae el SDK para la factura de exportación es, byte por byte, el que Hacienda publicaba el 11 de diciembre de 2026 (modificado el 22/04/2026, SHA-256 `e571d8296bb74e86cb9ef7889601844c61ac50bedca90aa8d52badf15198242e`). El de la nota de crédito también, comparado el 29 de diciembre (SHA-256 `b7ed3347c5599e78e5683d9ae83842695ab9497e173df9cd3be8d77c0851f556`).

## Decisión

La app usa estas funciones, todas desde `src/hacienda/`:

| Función | Para qué | Límite |
| --- | --- | --- |
| `buildFacturaExportacionXml` | Armar el XML | No calcula ni redondea. Comprueba que la clave, el consecutivo, la cédula y la fecha coincidan, y lanza un error si no. Sin moneda, escribe colones con tipo de cambio 1. |
| `buildNotaCreditoXml` | Armar el XML de la nota de crédito | Los mismos. Si una línea no trae la base imponible ni el impuesto neto, escribe el subtotal y 0. |
| `validateDocumentXml` | Validar contra el XSD, antes y después de firmar | Revisa la estructura, no las reglas del Anexo. Un XML sin firma pasa, salvo que se pida `requireSignature: true`. |
| `loadP12` y `signXml` | Abrir la llave y firmar (XAdES-EPES) | `signXml` firma cualquier XML bien formado, también uno que no pasa el XSD. |
| `verifySignedDocumentXml` | Verificar la firma, en las pruebas y en el simulador | Hay que pasarle el certificado esperado. Sin él nunca da la firma por buena, y tampoco acepta el de una autoridad (`CA:TRUE`). El simulador le pasa el que viene en el XML: comprueba que nadie cambió el comprobante después de firmarlo, no de quién es la llave. |
| `TokenManager` | Pedir el token con el usuario y la contraseña | El código HTTP de una falla solo está en el texto del error. Al renovar un token vencido, el error ni siquiera lo dice: la pasarela pide uno nuevo en cada operación. |
| `submitDocument` | Enviar el comprobante, una vez | No reintenta. Con un error 400 descarta el encabezado `X-Error-Cause`, donde Hacienda escribe la causa: la pasarela lo lee con su propio `fetch`. |
| `getStatus` | Consultar el estado por clave | Repite la consulta hasta tres veces, salvo con `maxRetries: 0`. No comprueba que la respuesta tenga la forma esperada ni que sea de esa clave. |

Los montos llegan al SDK ya redondeados. El texto de cinco decimales que da el módulo de montos se convierte con `Number()` al llenar la entrada del SDK, y con ese `number` no se hace ninguna cuenta: `0.1 + 0.2` sale en el XML como `0.30000000000000004` y el XSD lo rechaza.

El tope de diez mil millones de la [decisión 0003](0003-montos-con-aritmetica-decimal.md) se queda. Con trece enteros, que el Anexo admite, `1234567890123.12345` sale como `1234567890123.1235`, y el XSD lo acepta.

Lo que el XSD deja pasar lo revisa la app antes de armar:

- La identificación del receptor. El Anexo la hace obligatoria en la factura de exportación; en el XSD es opcional.
- El medio de pago, obligatorio en el Anexo salvo en ventas a crédito.
- Que los totales sean la suma de las líneas.
- La moneda y un tipo de cambio mayor que cero.

## Alternativas descartadas

- `extractRejectionReason` para el motivo de un rechazo. Busca un `<Codigo>` que no está en el XSD de la respuesta, lo describe en inglés y deja los escapes del XML (`&lt;`) sin convertir. El motivo se lee de `DetalleMensaje` en `src/hacienda/motivo-del-rechazo.ts`.
- Pasarle los montos al SDK como texto, forzando el tipo. Hoy funciona y quitaría el tope, pero depende de que el SDK no los mire: una versión nueva puede rechazarlos o convertirlos.
- Guardar en el repo una copia del XSD y validar también contra ella. Es el mismo archivo que trae el SDK, y habría que sumar un validador.
- Bajar el XSD de Hacienda en cada corrida de la integración continua. Avisaría de un cambio, pero una caída del sitio de Hacienda dejaría en rojo un PR que no tiene nada que ver.

## Consecuencias

`validateDocumentXml` atiende cuatro validaciones a la vez por proceso. La quinta vuelve con `valid: false` y el mensaje «XML validation is busy», aunque el XML esté bien. Quien la llame tiene que tratar ese caso como una falla pasajera y reintentar, no como un comprobante mal armado.

`validateDocumentXml` abre `xmllint.wasm`, un archivo que está al lado de su código. Next empaqueta el SDK y le cambia esa ruta: en la app, todo XML volvía inválido, y en Vitest pasaba. `next.config.ts` deja el SDK fuera del empaquetado con `serverExternalPackages`, y un recorrido de Playwright firma una factura con la app compilada.

Si Hacienda cambia el XSD, las pruebas no se enteran: siguen usando el del SDK. Al actualizar el SDK se vuelve a comparar con el publicado.

La firma también se verificó una vez sin el SDK: los dos resúmenes con lxml y la firma RSA con OpenSSL. El identificador de la política y su resumen son los del ejemplo del Anexo.

Queda sin probar, porque hacen falta credenciales: que Hacienda reciba y acepte el comprobante, y que el SDK abra una llave emitida por Hacienda.
