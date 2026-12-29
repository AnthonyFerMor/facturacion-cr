import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { loadP12, verifySignedDocumentXml } from "@dojocoding/hacienda-sdk";

import {
  DIAS_DE_VIGENCIA,
  generarLlaveDePrueba,
} from "../../scripts/generar-llave.mjs";
import { armarXml } from "./armado";
import { comprobanteEmitido } from "./comprobantes-de-prueba";
import { firmarComprobante, type LlaveAbierta } from "./firma";

const PIN = "4821";
const UN_DIA_MS = 24 * 60 * 60 * 1000;

let abierta: LlaveAbierta;
const abrirLlave = vi.fn<() => Promise<LlaveAbierta | null>>();

beforeAll(() => {
  abierta = { llave: generarLlaveDePrueba({ pin: PIN }), pin: PIN };
});

beforeEach(() => {
  abrirLlave.mockReset().mockResolvedValue(abierta);
});

describe("firma de un comprobante armado", () => {
  it("el XML firmado se verifica con el certificado del emisor", async () => {
    const armado = armarXml(comprobanteEmitido());

    const resultado = await firmarComprobante(armado, abrirLlave);

    const { clave, fechaEmision, emisor } = armado;
    expect(resultado).toEqual({
      ok: true,
      firmado: { clave, fechaEmision, emisor, xml: expect.any(String) },
    });
    const { certificatePem } = await loadP12(abierta.llave, PIN);
    const verificacion = await verifySignedDocumentXml(
      resultado.ok ? resultado.firmado.xml : "",
      { trustedSignerCertificates: [certificatePem] },
    );
    expect(verificacion).toMatchObject({ valid: true, errors: [] });
  });

  // El SDK firma cualquier XML bien formado: lo que frena a uno inválido es esta función.
  it("un XML que no cumple el XSD no se firma, y la llave ni se abre", async () => {
    const sinNombre = armarXml(
      comprobanteEmitido(undefined, { receptor_nombre: "X" }),
    );

    expect(await firmarComprobante(sinNombre, abrirLlave)).toEqual({
      ok: false,
      motivo: "xml-invalido",
      detalle: expect.stringContaining("Nombre"),
    });
    expect(abrirLlave).not.toHaveBeenCalled();
  });

  // El SDK valida cuatro a la vez y da por inválido el quinto. Si eso pasara por un XML
  // malo, una factura correcta quedaría en `error`.
  it("con el validador ocupado lo dice, y no da el XML por malo", async () => {
    const armado = armarXml(comprobanteEmitido());

    const resultados = await Promise.all(
      Array.from({ length: 5 }, () => firmarComprobante(armado, abrirLlave)),
    );

    expect(resultados).toContainEqual({
      ok: false,
      motivo: "validador-ocupado",
    });
    expect(resultados).not.toContainEqual(
      expect.objectContaining({ motivo: "xml-invalido" }),
    );
  });

  it("sin una llave cargada no firma", async () => {
    abrirLlave.mockResolvedValue(null);

    expect(
      await firmarComprobante(armarXml(comprobanteEmitido()), abrirLlave),
    ).toEqual({ ok: false, motivo: "sin-llave" });
  });

  it("con el certificado vencido no firma", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + (DIAS_DE_VIGENCIA + 1) * UN_DIA_MS);
    try {
      expect(
        await firmarComprobante(armarXml(comprobanteEmitido()), abrirLlave),
      ).toEqual({
        ok: false,
        motivo: "llave-invalida",
        detalle: "fuera-de-vigencia",
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
