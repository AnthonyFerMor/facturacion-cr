import { describe, expect, it } from "vitest";

import { ESTADOS } from "./estados";
import {
  type ComprobanteReferido,
  referenciaParaAnular,
  referenciaParaReemitir,
} from "./referencia";

// Los códigos y las razones están escritos a mano con las notas 9 y 10 del Anexo 4.4, sin
// pasar por el código.
const CLAVE = "50610122600010000004200100001090000000001112345678";

const factura = (cambios: Partial<ComprobanteReferido>) => ({
  tipo: "09",
  estado: "aceptado" as const,
  clave: CLAVE,
  // Las 11:30 de la noche del 10 en Costa Rica: en UTC ya es el 11.
  emision: new Date("2026-12-11T05:30:00Z"),
  ...cambios,
});

const menos = (estado: ComprobanteReferido["estado"]) =>
  ESTADOS.filter((otro) => otro !== estado);

describe("anular con una nota de crédito", () => {
  it("una factura de exportación aceptada lleva el 01 de la nota 9 y el 19 de la nota 10", () => {
    expect(referenciaParaAnular(factura({ estado: "aceptado" }))).toEqual({
      ok: true,
      referencia: {
        tipoDoc: "19",
        numero: CLAVE,
        fechaEmision: "2026-12-10T23:30:00-06:00",
        codigo: "01",
        razon: "Anula Documento de Referencia",
      },
    });
  });

  // Una rechazada no tiene validez: su nota restaría un ingreso que no existe (artículo 10
  // del reglamento).
  it.each(menos("aceptado"))("una factura en %s no se anula", (estado) => {
    expect(referenciaParaAnular(factura({ estado }))).toEqual({
      ok: false,
      motivo: "no-esta-aceptado",
    });
  });

  it("una nota de crédito no se anula con otra", () => {
    expect(referenciaParaAnular(factura({ tipo: "03" }))).toEqual({
      ok: false,
      motivo: "no-es-factura-de-exportacion",
    });
  });
});

describe("reemitir", () => {
  // El artículo 19 del reglamento habla de todo comprobante rechazado, no solo de facturas.
  it.each(["09", "03"])(
    "uno rechazado del tipo %s lleva el 16 de la nota 9 y el 10 de la nota 10",
    (tipo) => {
      expect(
        referenciaParaReemitir(factura({ tipo, estado: "rechazado" })),
      ).toEqual({
        ok: true,
        referencia: {
          tipoDoc: "10",
          numero: CLAVE,
          fechaEmision: "2026-12-10T23:30:00-06:00",
          codigo: "16",
          razon: "Sustituye comprobante electrónico rechazado",
        },
      });
    },
  );

  // Con una aceptada, el mismo cobro quedaría en dos facturas válidas. Una en `error` se
  // reintenta con su mismo número (decisión 0007).
  it.each(menos("rechazado"))("uno en %s no se reemite", (estado) => {
    expect(referenciaParaReemitir(factura({ estado }))).toEqual({
      ok: false,
      motivo: "no-esta-rechazado",
    });
  });
});

// Hacienda rechaza una referencia que no es una clave o que no tiene fecha.
it.each<[Partial<ComprobanteReferido>, string]>([
  [{ clave: "00100001090000000001" }, "clave-invalida"],
  [{ emision: new Date("no") }, "fecha-invalida"],
])("con %j no arma ninguna de las dos: %s", (cambio, motivo) => {
  expect(referenciaParaAnular(factura(cambio))).toEqual({ ok: false, motivo });
  expect(
    referenciaParaReemitir(factura({ ...cambio, estado: "rechazado" })),
  ).toEqual({ ok: false, motivo });
});
