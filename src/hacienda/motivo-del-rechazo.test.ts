import { describe, expect, it } from "vitest";

import { motivoDelRechazo } from "./motivo-del-rechazo";

const respuesta = (detalle: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><MensajeHacienda xmlns="https://cdn.comprobanteselectronicos.go.cr/xml-schemas/v4.4/mensajeHacienda"><Mensaje>3</Mensaje><EstadoMensaje>Rechazado</EstadoMensaje>${detalle}<TotalFactura>100</TotalFactura></MensajeHacienda>`;

describe("motivo del rechazo", () => {
  it.each([
    [
      "el texto, con sus líneas",
      "<DetalleMensaje>\n  Errores:\n-37, La firma no es válida\n</DetalleMensaje>",
      "Errores:\n-37, La firma no es válida",
    ],
    [
      "los escapes del XML",
      "<DetalleMensaje>Falta &lt;Clave&gt; &amp; el &quot;total&quot;&#13;&#xF3;</DetalleMensaje>",
      'Falta <Clave> & el "total"\ró',
    ],
    [
      "un escape doble una sola vez",
      "<DetalleMensaje>&amp;lt;b&amp;gt;</DetalleMensaje>",
      "&lt;b&gt;",
    ],
    [
      "un CDATA tal cual",
      "<DetalleMensaje><![CDATA[a < b &amp; c]]></DetalleMensaje>",
      "a < b &amp; c",
    ],
    [
      "un elemento con prefijo y atributos",
      '<mh:DetalleMensaje xml:space="preserve">Clave repetida</mh:DetalleMensaje>',
      "Clave repetida",
    ],
    [
      "un carácter que no existe, sin fallar",
      "<DetalleMensaje>a&#99999999;</DetalleMensaje>",
      "a&#99999999;",
    ],
  ])("lee %s", (_caso, detalle, motivo) => {
    expect(motivoDelRechazo(respuesta(detalle))).toBe(motivo);
  });

  it.each(["", "<DetalleMensaje/>", "<DetalleMensaje> </DetalleMensaje>"])(
    "sin texto no hay motivo: «%s»",
    (detalle) => {
      expect(motivoDelRechazo(respuesta(detalle))).toBeUndefined();
    },
  );
});
