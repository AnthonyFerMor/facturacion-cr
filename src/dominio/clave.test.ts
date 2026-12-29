import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  armarClave,
  armarConsecutivo,
  partirClave,
  partirConsecutivo,
} from "./clave";

const DATOS_DEL_CONSECUTIVO = {
  sucursal: "001",
  terminal: "00001",
  tipo: "09",
  numero: 1,
};

describe("consecutivo", () => {
  it.each<[Partial<typeof DATOS_DEL_CONSECUTIVO>, string, string]>([
    [{}, "00100001090000000001", "la primera factura de exportación"],
    [{ tipo: "03" }, "00100001030000000001", "una nota de crédito"],
    [
      { sucursal: "012", terminal: "00345", numero: 9_999_999_999 },
      "01200345099999999999",
      "el último número",
    ],
  ])("con %j da %s: %s", (cambio, consecutivo) => {
    expect(consecutivo).toHaveLength(20);
    expect(armarConsecutivo({ ...DATOS_DEL_CONSECUTIVO, ...cambio })).toEqual({
      ok: true,
      consecutivo,
    });
  });

  it.each([
    [{ sucursal: "000" }, "sucursal-invalida"],
    [{ sucursal: "1" }, "sucursal-invalida"],
    [{ sucursal: "1234" }, "sucursal-invalida"],
    [{ terminal: "00000" }, "terminal-invalida"],
    [{ terminal: "0001" }, "terminal-invalida"],
    [{ terminal: "0000A" }, "terminal-invalida"],
    [{ tipo: "01" }, "tipo-invalido"],
    [{ tipo: "9" }, "tipo-invalido"],
    [{ numero: 0 }, "numero-fuera-de-rango"],
    [{ numero: -1 }, "numero-fuera-de-rango"],
    [{ numero: 1.5 }, "numero-fuera-de-rango"],
    [{ numero: NaN }, "numero-fuera-de-rango"],
    [{ numero: 10_000_000_000 }, "numero-fuera-de-rango"],
  ])("rechaza %j: %s", (cambio, motivo) => {
    expect(armarConsecutivo({ ...DATOS_DEL_CONSECUTIVO, ...cambio })).toEqual({
      ok: false,
      motivo,
    });
  });
});

// La pantalla muestra el número por partes: si una se corre, la persona lee otro número.
describe("partes del consecutivo", () => {
  it("separa sucursal, terminal, tipo y número", () => {
    expect(partirConsecutivo("01200345099999999999")).toEqual({
      sucursal: "012",
      terminal: "00345",
      tipo: "09",
      numero: "9999999999",
    });
  });

  it.each([
    ["19 dígitos", "0010000109000000001"],
    ["21 dígitos", "001000010900000000001"],
    ["una letra", "0010000109000000000A"],
    ["nada", ""],
  ])("con %s no hay partes", (_caso, consecutivo) => {
    expect(partirConsecutivo(consecutivo)).toBeNull();
  });
});

const DATOS_DE_LA_CLAVE = {
  emision: new Date("2026-12-10T15:00:00-06:00"),
  identificacionEmisor: "100000042",
  consecutivo: "00100001090000000001",
  situacion: "1",
  codigoDeSeguridad: "01234567",
};

// Escritas a mano con la tabla de la nota 3 del Anexo, sin pasar por el código.
const PARTES = {
  pais: "506",
  fecha: "101226",
  emisor: "000100000042",
  consecutivo: "00100001090000000001",
  situacion: "1",
  codigoDeSeguridad: "01234567",
};
const CLAVE = "50610122600010000004200100001090000000001101234567";

describe("clave", () => {
  it("junta las seis partes en 50 dígitos", () => {
    expect(CLAVE).toHaveLength(50);
    expect(armarClave(DATOS_DE_LA_CLAVE)).toEqual({ ok: true, clave: CLAVE });
  });

  // La fecha de la clave tiene que ser la de emisión en hora de Costa Rica. Con el
  // día de UTC, toda factura emitida después de las 6 de la tarde saldría mal.
  it.each([
    ["2026-12-11T05:30:00Z", "101226", "las 11:30 de la noche del 10"],
    ["2027-01-01T05:59:59Z", "311226", "el último segundo del año"],
  ])("emitida en %s lleva %s: %s", (instante, fecha) => {
    const resultado = armarClave({
      ...DATOS_DE_LA_CLAVE,
      emision: new Date(instante),
    });
    expect(resultado.ok && resultado.clave.slice(3, 9)).toBe(fecha);
  });

  it.each([
    [{ emision: new Date("no") }, "fecha-invalida"],
    [{ identificacionEmisor: "10000004" }, "identificacion-invalida"],
    [{ identificacionEmisor: "1000000000042" }, "identificacion-invalida"],
    [{ identificacionEmisor: "10000004A" }, "identificacion-invalida"],
    [{ consecutivo: "0010000109000000001" }, "consecutivo-invalido"],
    [{ consecutivo: "001000010900000000001" }, "consecutivo-invalido"],
    [{ situacion: "0" }, "situacion-invalida"],
    [{ situacion: "4" }, "situacion-invalida"],
    [{ codigoDeSeguridad: "1234567" }, "codigo-de-seguridad-invalido"],
    [{ codigoDeSeguridad: "123456789" }, "codigo-de-seguridad-invalido"],
  ])("rechaza %j: %s", (cambio, motivo) => {
    expect(armarClave({ ...DATOS_DE_LA_CLAVE, ...cambio })).toEqual({
      ok: false,
      motivo,
    });
  });
});

describe("partes de la clave", () => {
  it("separa las seis partes", () => {
    expect(partirClave(CLAVE)).toEqual({ ok: true, partes: PARTES });
  });

  it.each([
    ["49 dígitos", CLAVE.slice(0, -1)],
    ["51 dígitos", `${CLAVE}0`],
    ["una letra", `${CLAVE.slice(0, -1)}A`],
    ["otro país", `507${CLAVE.slice(3)}`],
    ["una situación 4", `${CLAVE.slice(0, 41)}4${CLAVE.slice(42)}`],
    ["nada", ""],
  ])("rechaza una clave con %s", (_caso, clave) => {
    expect(partirClave(clave)).toEqual({ ok: false, motivo: "clave-invalida" });
  });

  it("devuelve los datos con que se armó cualquier clave", () => {
    const digitos = (minimo: number, maximo = minimo) =>
      fc.stringMatching(new RegExp(`^[0-9]{${minimo},${maximo}}$`));

    fc.assert(
      fc.property(
        fc.record({
          sucursal: digitos(3).filter((sucursal) => sucursal !== "000"),
          terminal: digitos(5).filter((terminal) => terminal !== "00000"),
          tipo: fc.constantFrom("09", "03"),
          numero: fc.integer({ min: 1, max: 9_999_999_999 }),
        }),
        fc.record({
          identificacionEmisor: digitos(9, 12),
          situacion: fc.constantFrom("1", "2", "3"),
          codigoDeSeguridad: digitos(8),
        }),
        (datosDelConsecutivo, datosDeLaClave) => {
          const armado = armarConsecutivo(datosDelConsecutivo);
          if (!armado.ok) throw new Error(armado.motivo);
          const { consecutivo } = armado;
          expect(consecutivo).toHaveLength(20);

          const resultado = armarClave({
            ...datosDeLaClave,
            emision: DATOS_DE_LA_CLAVE.emision,
            consecutivo,
          });
          if (!resultado.ok) throw new Error(resultado.motivo);
          expect(resultado.clave).toHaveLength(50);
          expect(partirClave(resultado.clave)).toEqual({
            ok: true,
            partes: {
              pais: "506",
              fecha: "101226",
              emisor: datosDeLaClave.identificacionEmisor.padStart(12, "0"),
              consecutivo,
              situacion: datosDeLaClave.situacion,
              codigoDeSeguridad: datosDeLaClave.codigoDeSeguridad,
            },
          });
        },
      ),
    );
  });
});
