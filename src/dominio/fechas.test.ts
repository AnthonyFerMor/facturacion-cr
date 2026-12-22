import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { diaDeCostaRica, fechaHoraDeCostaRica } from "./fechas";

// Los instantes llevan siempre «Z» o «-06:00». Sin zona, JavaScript los lee en la
// hora de la máquina y la prueba pasaría en una computadora y fallaría en otra.
describe("día de Costa Rica", () => {
  it.each([
    ["2026-12-11T00:00:00Z", "2026-12-10", "las 6 de la tarde"],
    ["2026-12-10T23:30:00-06:00", "2026-12-10", "las 11:30 de la noche"],
    ["2026-12-11T05:59:59Z", "2026-12-10", "un segundo antes de medianoche"],
    ["2026-12-11T06:00:00Z", "2026-12-11", "la medianoche"],
    ["2027-01-01T05:59:59Z", "2026-12-31", "fin de año"],
    ["2028-03-01T05:59:59Z", "2028-02-29", "un 29 de febrero"],
    ["2000-01-01T06:00:00Z", "2000-01-01", "el primer día admitido"],
    ["2100-01-01T05:59:59Z", "2099-12-31", "el último día admitido"],
  ])("%s cae en %s: %s", (instante, dia) => {
    expect(diaDeCostaRica(new Date(instante))).toEqual({ ok: true, dia });
  });

  it.each([
    ["una fecha que no se pudo leer", new Date("no")],
    ["un día de 1999", new Date("2000-01-01T05:59:59Z")],
    ["un día de 2100", new Date("2100-01-01T06:00:00Z")],
    // Restarle seis horas da una fecha inválida.
    ["el primer instante que admite Date", new Date(-8.64e15)],
  ])("rechaza %s", (_caso, instante) => {
    expect(diaDeCostaRica(instante)).toEqual({
      ok: false,
      motivo: "fecha-invalida",
    });
  });

  // La resta de seis horas supone que Costa Rica no cambia de horario. Si cambia, los
  // datos de zonas de Node lo van a traer y esta prueba va a fallar.
  it("da lo mismo que la zona America/Costa_Rica de Intl", () => {
    const formato = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Costa_Rica",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const diaSegunIntl = (instante: Date) => {
      const [mes, dia, anio] = formato.format(instante).split("/");
      return `${anio}-${mes}-${dia}`;
    };

    fc.assert(
      fc.property(
        fc.date({
          min: new Date("2000-01-01T06:00:00Z"),
          max: new Date("2100-01-01T05:59:59Z"),
          noInvalidDate: true,
        }),
        (instante) => {
          expect(diaDeCostaRica(instante)).toEqual({
            ok: true,
            dia: diaSegunIntl(instante),
          });
        },
      ),
    );
  });
});

describe("fecha y hora de Costa Rica", () => {
  it.each([
    ["2026-12-11T05:30:00Z", "2026-12-10T23:30:00-06:00"],
    ["2026-12-11T06:00:00Z", "2026-12-11T00:00:00-06:00"],
    // Postgres guarda microsegundos. Se cortan: redondear podría pasar al otro día.
    ["2026-12-11T05:59:59.999Z", "2026-12-10T23:59:59-06:00"],
  ])("%s se escribe %s", (instante, fechaHora) => {
    expect(fechaHoraDeCostaRica(new Date(instante))).toEqual({
      ok: true,
      fechaHora,
    });
  });

  it("rechaza una fecha que no se pudo leer", () => {
    expect(fechaHoraDeCostaRica(new Date("no"))).toEqual({
      ok: false,
      motivo: "fecha-invalida",
    });
  });
});
