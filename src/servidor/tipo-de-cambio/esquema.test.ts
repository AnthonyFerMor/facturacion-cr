import { describe, expect, it } from "vitest";

import { aTexto } from "@/dominio/montos";

import { revisarTipoDeCambio, valoresDelFormulario } from "./esquema";

// Lo que la persona escribe cuando Hacienda no responde. Va a la factura tal cual, así
// que un valor dudoso se rechaza en vez de adivinarlo.

describe("tipo de cambio escrito a mano", () => {
  it.each(["508,25", "508.25", " 508,25 "])("acepta «%s»", (venta) => {
    const datos = new FormData();
    datos.set("venta", venta);

    const revision = revisarTipoDeCambio(valoresDelFormulario(datos));

    expect(revision.ok && aTexto(revision.venta)).toBe("508.25000");
  });

  it.each([
    ["", /^Escriba el tipo de cambio de venta$/],
    ["0", /mayor que cero/],
    ["0,00", /mayor que cero/],
    ["-508,25", /mayor que cero/],
    ["1.508,25", /sin separador de miles/],
    ["508,123456", /hasta 5 decimales/],
    ["quinientos", /con números/],
    ["99999999999", /hasta 10 enteros/],
  ])("rechaza «%s» con su mensaje", (venta, mensaje) => {
    expect(revisarTipoDeCambio({ venta })).toEqual({
      ok: false,
      errores: { venta: expect.stringMatching(mensaje) },
    });
  });
});
