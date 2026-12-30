import { describe, expect, it } from "vitest";

import { montoGuardado } from "./cifras";
import {
  clienteDelPapel,
  lineaDelPapel,
  numeroEmitido,
  numeroSinEmitir,
} from "./papel";

// El papel muestra lo que la factura va a llevar. Lo que todavía no se sabe queda en
// blanco: un número o un total supuesto se leería como el de verdad.

describe("el número en el papel", () => {
  it("antes de emitir muestra la serie y deja en blanco el número, que otra factura puede tomar", () => {
    expect(numeroSinEmitir({ sucursal: "002", terminal: "00003" })).toEqual([
      { digitos: "002", nombre: "sucursal" },
      { digitos: "00003", nombre: "terminal" },
      { digitos: "09", nombre: "exportación", destacada: true },
      { nombre: "número, al emitir" },
    ]);
  });

  it("después de emitir muestra el consecutivo partido en sus partes", () => {
    expect(numeroEmitido("00200003090000000017")).toEqual([
      { digitos: "002", nombre: "sucursal" },
      { digitos: "00003", nombre: "terminal" },
      { digitos: "09", nombre: "exportación", destacada: true },
      { digitos: "0000000017", nombre: "número" },
    ]);
  });
});

describe("las líneas y el cliente en el papel", () => {
  const LINEA = {
    detalle: "Desarrollo de software",
    cantidad: "40.000",
    unidad_medida: "h",
  };

  it("una línea con total lleva su cantidad con la unidad", () => {
    const { total, ...linea } = lineaDelPapel(LINEA, montoGuardado("1800"));

    expect(linea).toEqual({
      detalle: "Desarrollo de software",
      cantidad: "40 h",
    });
    expect(total?.replace(/\s/g, " ")).toBe("1 800,00");
  });

  it("una línea que todavía no se puede calcular lleva solo el detalle", () => {
    expect(lineaDelPapel({ ...LINEA, cantidad: "4x" })).toEqual({
      detalle: "Desarrollo de software",
    });
  });

  it("un cliente sin dirección no deja un renglón vacío", () => {
    expect(
      clienteDelPapel({
        nombre: "Estudio Boreal Ejemplo GmbH",
        numero_identificacion: "DE000000017",
        correo: "cuentas@boreal-ejemplo.test",
        otras_senas: null,
      }).datos,
    ).toEqual(["DE000000017", "cuentas@boreal-ejemplo.test"]);
  });
});
