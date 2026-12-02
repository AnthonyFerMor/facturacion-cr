import { randomBytes } from "node:crypto";

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { generarLlaveDePrueba } from "../../scripts/generar-llave.mjs";
import { revisarLlave } from "./llave";

const PIN = "4821";
const UN_DIA = 24 * 60 * 60 * 1000;

let llave: Buffer;
let llaveCorta: Buffer;

beforeAll(() => {
  llave = generarLlaveDePrueba({ pin: PIN });
  llaveCorta = generarLlaveDePrueba({ pin: PIN, bits: 1024 });
});

afterEach(() => {
  vi.useRealTimers();
});

function enLaFecha(fecha: number) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(fecha);
}

// La llave que pasa esta revisión es la que después firma. Si deja pasar una que no
// sirve, el error aparece recién al emitir la primera factura.
describe("revisión de la llave antes de guardarla", () => {
  it("acepta la llave con su PIN y dice cuándo vence el certificado", async () => {
    const revision = await revisarLlave(llave, PIN);

    expect(revision.ok).toBe(true);
    const venceEn = revision.ok ? revision.venceEn.getTime() : 0;
    // La llave de prueba vence en 365 días.
    expect(venceEn - Date.now()).toBeGreaterThan(364 * UN_DIA);
    expect(venceEn - Date.now()).toBeLessThan(366 * UN_DIA);
  });

  it("rechaza un PIN equivocado", async () => {
    expect(await revisarLlave(llave, "0000")).toEqual({
      ok: false,
      motivo: "pin",
    });
  });

  it.each([
    ["bytes al azar", randomBytes(2048)],
    ["un texto", Buffer.from("no soy una llave")],
    ["un archivo vacío", Buffer.alloc(0)],
  ])(
    "rechaza %s como archivo que no es una llave",
    async (_nombre, archivo) => {
      expect(await revisarLlave(archivo, PIN)).toEqual({
        ok: false,
        motivo: "no-es-llave",
      });
    },
  );

  it("rechaza una llave RSA de menos de 2048 bits", async () => {
    expect(await revisarLlave(llaveCorta, PIN)).toEqual({
      ok: false,
      motivo: "llave-corta",
    });
  });

  it("rechaza la llave cuando el certificado ya venció", async () => {
    enLaFecha(Date.now() + 400 * UN_DIA);

    expect(await revisarLlave(llave, PIN)).toEqual({
      ok: false,
      motivo: "fuera-de-vigencia",
    });
  });

  it("rechaza la llave cuando el certificado todavía no rige", async () => {
    enLaFecha(Date.now() - 2 * UN_DIA);

    expect(await revisarLlave(llave, PIN)).toEqual({
      ok: false,
      motivo: "fuera-de-vigencia",
    });
  });
});
