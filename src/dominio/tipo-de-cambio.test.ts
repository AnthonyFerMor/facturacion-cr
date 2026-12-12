import { describe, expect, it } from "vitest";

import { aTexto } from "./montos";
import { leerTipoDeCambio } from "./tipo-de-cambio";

// Con un tipo de cambio de cero, Hacienda rechaza la factura. Esta es la única regla
// para los dos caminos: lo que contesta la API y lo que la persona escribe a mano.

describe("lectura de un tipo de cambio", () => {
  it.each([
    ["508.25", "508.25000"],
    ["0.00001", "0.00001"],
  ])("lee %s", (texto, esperado) => {
    const lectura = leerTipoDeCambio(texto);
    expect(lectura.ok && aTexto(lectura.monto)).toBe(esperado);
  });

  it.each(["0", "0.00000", "-0", "-0.00001", "-508.25"])(
    "rechaza %s porque no es mayor que cero",
    (texto) => {
      expect(leerTipoDeCambio(texto)).toEqual({
        ok: false,
        motivo: "no-positivo",
      });
    },
  );

  it.each([
    ["", "formato-invalido"],
    ["NaN", "formato-invalido"],
    ["508.123456", "formato-invalido"],
    ["10000000000", "fuera-de-rango"],
  ])("rechaza «%s» por %s", (texto, motivo) => {
    expect(leerTipoDeCambio(texto)).toEqual({ ok: false, motivo });
  });
});
