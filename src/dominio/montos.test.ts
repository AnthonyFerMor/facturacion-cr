import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  aTexto,
  desdeTexto,
  type Monto,
  multiplicar,
  porcentaje,
  restar,
  type ResultadoLectura,
  sumar,
} from "./montos";

function monto(texto: string): Monto {
  const lectura = desdeTexto(texto);
  if (!lectura.ok) {
    throw new Error(`«${texto}» no es un monto: ${lectura.motivo}`);
  }
  return lectura.monto;
}

/** El texto del resultado, o el motivo del rechazo. */
const ver = (resultado: ResultadoLectura) =>
  resultado.ok ? aTexto(resultado.monto) : resultado.motivo;

const MAXIMO = "9999999999.99999";

describe("leer y escribir un monto", () => {
  it.each([
    ["0", "0.00000"],
    ["1.5", "1.50000"],
    ["1500", "1500.00000"],
    ["0.00001", "0.00001"],
    ["12.34567", "12.34567"],
    // El signo no se puede perder cuando la parte entera es cero.
    ["-0.5", "-0.50000"],
    ["-12.00001", "-12.00001"],
    ["-0", "0.00000"],
    ["007.10", "7.10000"],
  ])("«%s» se escribe %s", (texto, esperado) => {
    expect(ver(desdeTexto(texto))).toBe(esperado);
  });

  it.each([
    ["", "BigInt lo leería como cero"],
    [" 1", "lleva un espacio"],
    ["1\n", "lleva un salto de línea"],
    ["1,5", "lleva coma"],
    ["1 500", "lleva separador de miles"],
    ["1.", "no tiene decimales después del punto"],
    [".5", "no tiene parte entera"],
    ["1.2.3", "tiene dos puntos"],
    ["1e3", "está en notación científica"],
    ["0x10", "está en hexadecimal"],
    ["+1", "lleva signo más"],
    ["--1", "lleva dos signos"],
    ["abc", "no es un número"],
    ["1.000001", "tiene seis decimales, y leer no redondea"],
  ])("rechaza «%s»: %s", (texto) => {
    expect(desdeTexto(texto)).toEqual({
      ok: false,
      motivo: "formato-invalido",
    });
  });
});

describe("operaciones", () => {
  it("suma sin el error de los números de JavaScript", () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(ver(sumar(monto("0.1"), monto("0.2")))).toBe("0.30000");
  });

  it("resta, también por debajo de cero", () => {
    expect(ver(restar(monto("10"), monto("0.00001")))).toBe("9.99999");
    expect(ver(restar(monto("1"), monto("1.5")))).toBe("-0.50000");
  });

  it("multiplica", () => {
    expect(ver(multiplicar(monto("3"), monto("1.5")))).toBe("4.50000");
    expect(ver(multiplicar(monto("1200.50"), monto("508.25")))).toBe(
      "610154.12500",
    );
    expect(ver(multiplicar(monto("-3"), monto("1.5")))).toBe("-4.50000");
  });

  it("calcula un porcentaje", () => {
    expect(ver(porcentaje(monto("100"), monto("13")))).toBe("13.00000");
    expect(ver(porcentaje(monto("250.40"), monto("0.5")))).toBe("1.25200");
  });
});

// Un número de JavaScript guarda exactas 15 cifras. Por encima del tope, el monto que
// se le pasa al SDK podría no ser el calculado.
describe("tope de diez mil millones", () => {
  it.each([MAXIMO, `-${MAXIMO}`])("acepta %s", (texto) => {
    expect(ver(desdeTexto(texto))).toBe(texto);
  });

  it.each(["10000000000", "-10000000000", "99999999999999999999"])(
    "rechaza %s",
    (texto) => {
      expect(desdeTexto(texto)).toEqual({
        ok: false,
        motivo: "fuera-de-rango",
      });
    },
  );

  it("rechaza una operación cuyo resultado se pasa, sin lanzar una excepción", () => {
    const maximo = monto(MAXIMO);
    const minimo = monto(`-${MAXIMO}`);
    const minima = monto("0.00001");

    expect(ver(sumar(maximo, minima))).toBe("fuera-de-rango");
    expect(ver(restar(minimo, minima))).toBe("fuera-de-rango");
    expect(ver(multiplicar(monto("100000"), monto("100000")))).toBe(
      "fuera-de-rango",
    );
    expect(ver(porcentaje(maximo, monto("101")))).toBe("fuera-de-rango");
  });

  // 99999,99999 × 100000,00001 da 9999999999,9999999999: cabe, pero redondeado no.
  it("rechaza un producto que llega al tope al redondearse", () => {
    expect(ver(multiplicar(monto("99999.99999"), monto("100000.00001")))).toBe(
      "fuera-de-rango",
    );
  });
});

describe("redondeo HALF_UP", () => {
  it.each([
    ["0.00001", "0.5", "0.00001", "la mitad exacta sube"],
    ["0.00001", "0.49999", "0.00000", "debajo de la mitad baja"],
    ["0.00003", "0.5", "0.00002", "1,5 sube a 2"],
    ["0.00005", "0.5", "0.00003", "2,5 sube a 3, no al par"],
    ["-0.00001", "0.5", "-0.00001", "en un negativo se aleja del cero"],
    [
      "-0.00001",
      "0.49999",
      "0.00000",
      "un negativo debajo de la mitad da cero",
    ],
  ])("%s × %s da %s: %s", (a, b, esperado) => {
    expect(ver(multiplicar(monto(a), monto(b)))).toBe(esperado);
  });

  // El producto exacto termina justo en la mitad, pero el número de JavaScript más
  // cercano queda un poco por debajo y `toFixed` baja. Así redondea el SDK.
  it.each([
    ["0.5", "10.00005", "5.00003", "5.00002"],
    ["1.5", "33.33333", "50.00000", "49.99999"],
    ["0.7", "14.28575", "10.00003", "10.00002"],
  ])("%s × %s da %s, y con toFixed daría %s", (a, b, esperado, conToFixed) => {
    expect((Number(a) * Number(b)).toFixed(5)).toBe(conToFixed);
    expect(ver(multiplicar(monto(a), monto(b)))).toBe(esperado);
  });

  // 0,00137 × 13,5 / 100 es 0,00018495. Redondeando antes de dividir entre cien
  // quedaría 0,01850 / 100 = 0,000185, que sube a 0,00019.
  it("un porcentaje se redondea una sola vez", () => {
    expect(ver(porcentaje(monto("0.00137"), monto("13.5")))).toBe("0.00018");
  });
});

describe("propiedades", () => {
  const ESCALA = 100_000n;
  const UNO = monto("1");
  const CIEN = monto("100");

  const montoHasta = (cienmilesimas: bigint) =>
    fc
      .bigInt({ min: -cienmilesimas, max: cienmilesimas })
      .map((valor) => valor as Monto);

  const cualquierMonto = montoHasta(monto(MAXIMO));
  // Dos factores de menos de cien mil: su producto siempre cabe en el tope.
  const factor = montoHasta(monto("99999"));

  it("un monto escrito y vuelto a leer es el mismo", () => {
    fc.assert(
      fc.property(cualquierMonto, (valor) => {
        expect(desdeTexto(aTexto(valor))).toEqual({ ok: true, monto: valor });
      }),
    );
  });

  it("redondear dos veces no cambia el valor", () => {
    fc.assert(
      fc.property(factor, factor, (a, b) => {
        const producto = multiplicar(a, b);
        if (!producto.ok) {
          throw new Error(producto.motivo);
        }
        expect(multiplicar(producto.monto, UNO)).toEqual(producto);
        expect(porcentaje(producto.monto, CIEN)).toEqual(producto);
      }),
    );
  });

  it("el producto redondeado queda a lo sumo a media cienmilésima del exacto", () => {
    fc.assert(
      fc.property(factor, factor, (a, b) => {
        const producto = multiplicar(a, b);
        if (!producto.ok) {
          throw new Error(producto.motivo);
        }
        const diferencia = producto.monto * ESCALA - a * b;
        expect(diferencia * 2n).toBeLessThanOrEqual(ESCALA);
        expect(diferencia * 2n).toBeGreaterThanOrEqual(-ESCALA);
      }),
    );
  });
});
