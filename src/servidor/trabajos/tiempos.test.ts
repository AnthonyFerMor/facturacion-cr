import { describe, expect, it } from "vitest";

import {
  esperaDeConsultar,
  esperaDeEnviar,
  esperaTrasFallo,
  tocaEnviar,
} from "./tiempos";

const MINUTO = 60;
const HORA = 60 * MINUTO;

/** Las esperas de todos los pasos de un trabajo, hasta que no quedan más. */
function todas(espera: (paso: number) => number | undefined): number[] {
  const esperas: number[] = [];
  for (;;) {
    const siguiente = espera(esperas.length);
    if (siguiente === undefined) {
      return esperas;
    }
    esperas.push(siguiente);
  }
}

const suma = (numeros: readonly number[]) =>
  numeros.reduce((total, numero) => total + numero, 0);

// Hacienda puede estar caída minutos u horas. Si los reintentos fueran seguidos, la
// cola gastaría todos los intentos de un comprobante antes de que Hacienda vuelva.
describe("esperaTrasFallo", () => {
  it("espera cada vez más: 30 segundos, 2, 8 y 32 minutos", () => {
    expect([1, 2, 3, 4].map(esperaTrasFallo)).toEqual([30, 120, 480, 1920]);
  });

  it("nunca espera más de una hora", () => {
    expect(esperaTrasFallo(5)).toBe(3600);
    expect(esperaTrasFallo(40)).toBe(3600);
  });
});

// Decisión 0007: cinco consultas a lo largo de diez minutos, y tres reenvíos.
describe("los pasos de enviar", () => {
  const esperas = todas(esperaDeEnviar);
  const envios = esperas.flatMap((_, paso) => (tocaEnviar(paso) ? [paso] : []));

  it("son un envío y tres reenvíos", () => {
    expect(envios).toHaveLength(4);
    expect(envios[0]).toBe(0);
  });

  it("después de cada envío hay cinco consultas, repartidas en diez minutos", () => {
    for (const envio of envios) {
      const consultas = esperas.slice(envio + 1, envio + 6);

      expect(consultas).toHaveLength(5);
      expect(suma(consultas)).toBe(10 * MINUTO);
    }
    expect(esperas).toHaveLength(4 * 6);
  });

  it("un reenvío sale apenas falla la última consulta", () => {
    expect(envios.map((paso) => esperas[paso])).toEqual([0, 0, 0, 0]);
  });
});

// Decisión 0007: de cinco segundos a diez minutos durante las tres horas del plazo, y
// después una vez por hora hasta completar un día.
describe("los pasos de consultar", () => {
  const esperas = todas(esperaDeConsultar);
  /** Cuántos segundos pasaron desde el envío al terminar la espera de cada paso. */
  const momentos = esperas.map((_, paso) => suma(esperas.slice(0, paso + 1)));

  it("empiezan a los cinco segundos y cada espera es igual o mayor que la anterior", () => {
    expect(esperas[0]).toBe(5);
    expect(esperas).toEqual([...esperas].sort((a, b) => a - b));
  });

  it("dentro del plazo no pasan más de diez minutos entre una y otra", () => {
    const dentro = esperas.filter((_, paso) => momentos[paso] <= 3 * HORA);

    expect(Math.max(...dentro)).toBe(10 * MINUTO);
  });

  it("después van una por hora, hasta cumplir un día", () => {
    const despues = esperas.filter(
      (espera, paso) => momentos[paso] - espera >= 3 * HORA,
    );

    expect(new Set(despues)).toEqual(new Set([HORA]));
    expect(momentos.at(-1)).toBeGreaterThanOrEqual(24 * HORA);
    expect(momentos.at(-2)).toBeLessThan(24 * HORA);
  });
});
