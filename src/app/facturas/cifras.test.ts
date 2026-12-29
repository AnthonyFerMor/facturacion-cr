import { describe, expect, it } from "vitest";

import { desdeTexto, type Monto } from "@/dominio/montos";

import {
  avisoDeLaCantidad,
  cantidadEnTexto,
  enDolares,
  equivalenteEnColones,
  fechaDelInstante,
  horaDelInstante,
  montoGuardado,
  tipoDeCambioEnTexto,
  totalEnColones,
} from "./cifras";

// La persona decide si emite mirando estas cifras. Si la pantalla redondeara, corriera un
// día o perdiera un decimal, revisaría una factura distinta de la que sale.

const monto = (texto: string): Monto => {
  const lectura = desdeTexto(texto);
  if (!lectura.ok) {
    throw new Error(`Monto de prueba inválido: ${texto}`);
  }
  return lectura.monto;
};

/** El separador de miles y el de la moneda son espacios que no se parten. */
const conEspacios = (texto: string | null) => texto?.replace(/\s/g, " ");

describe("los montos en pantalla", () => {
  it.each([
    ["3000", "USD 3 000,00"],
    ["0", "USD 0,00"],
    ["1481481.18518", "USD 1 481 481,18518"],
    ["9999999999.99999", "USD 9 999 999 999,99999"],
  ])("%s dólares se leen %s, sin perder decimales", (texto, esperado) => {
    expect(conEspacios(enDolares(monto(texto)))).toBe(esperado);
  });

  it("el tipo de cambio muestra todos sus decimales", () => {
    expect(conEspacios(tipoDeCambioEnTexto(monto("445.67")))).toBe("₡445,67");
    expect(conEspacios(tipoDeCambioEnTexto(monto("508.12345")))).toBe(
      "₡508,12345",
    );
  });

  // 3000 × 445,67 = 1 337 010,00
  it("el equivalente en colones es el total por el tipo de cambio de venta", () => {
    const total = monto("3000");
    const venta = monto("445.67");

    expect(conEspacios(equivalenteEnColones(total, venta))).toBe(
      "₡1 337 010,00",
    );
    expect(conEspacios(totalEnColones(total, venta))).toBe(
      "₡1 337 010,00 al tipo de cambio de ₡445,67",
    );
  });

  it("un total que en colones pasa del tope no muestra una cifra mala: dice con qué tipo de cambio va", () => {
    const total = monto("9999999999");
    const venta = monto("445.67");

    expect(equivalenteEnColones(total, venta)).toBeNull();
    expect(conEspacios(totalEnColones(total, venta))).toBe(
      "Tipo de cambio de ₡445,67",
    );
  });

  it("un monto guardado que no se puede leer se nota, y no sale como cero", () => {
    expect(() => montoGuardado("")).toThrow();
  });
});

describe("las cantidades en pantalla", () => {
  it.each([
    ["40.000", "40"],
    ["1.500", "1,5"],
    ["9876.125", "9 876,125"],
  ])("%s, como la guarda la base, se lee %s", (guardada, esperada) => {
    expect(conEspacios(cantidadEnTexto(guardada))).toBe(esperada);
  });

  it("en el formulario va sin separador de miles, que ahí no se acepta", () => {
    expect(cantidadEnTexto("9876.125", false)).toBe("9876,125");
  });

  // Con «1,250» horas por mil doscientas cincuenta, la factura sale por mil veces menos.
  it("una cantidad que parece de miles avisa cómo se va a guardar", () => {
    expect(conEspacios(avisoDeLaCantidad("1,250", "h"))).toBe(
      "Se va a guardar como 1,25 h. Si quiso decir 1 250, escriba 1250.",
    );
    // Todavía sin servicio, y por eso sin unidad.
    expect(conEspacios(avisoDeLaCantidad("1.250", ""))).toBe(
      "Se va a guardar como 1,25. Si quiso decir 1 250, escriba 1250.",
    );
    expect(avisoDeLaCantidad("1,25", "h")).toBe("");
  });
});

describe("las fechas en pantalla", () => {
  it("una factura emitida de noche en Costa Rica lleva ese día y no el de UTC", () => {
    expect(fechaDelInstante("2026-12-30T05:30:00+00:00")).toBe(
      "29 de diciembre de 2026",
    );
  });

  it("la hora del guardado es la de Costa Rica, de 00 a 23", () => {
    expect(horaDelInstante("2026-12-29T20:32:10.000Z")).toBe("14:32");
    expect(horaDelInstante("2026-12-30T06:05:00.000Z")).toBe("00:05");
  });
});
