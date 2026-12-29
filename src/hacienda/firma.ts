// La firma de un comprobante ya armado. Un XML que no cumple el XSD no se firma, y la
// llave se pide recién cuando el XML ya pasó.

import { signXml } from "@dojocoding/hacienda-sdk";

import type { ComprobanteArmado } from "./armado";
import { type MotivoDeLlaveInvalida, revisarLlave } from "./llave";
import type { ComprobanteFirmado } from "./pasarela";
import { validarContraXsd, type ResultadoDelXsd } from "./xsd";

/** El archivo .p12 y su PIN, sin cifrar. Viven en memoria mientras se firma. */
export type LlaveAbierta = { llave: Buffer; pin: string };

export type ResultadoDeFirma =
  | { ok: true; firmado: ComprobanteFirmado }
  | Exclude<ResultadoDelXsd, { ok: true }>
  | { ok: false; motivo: "sin-llave" }
  /** Pasó la revisión al cargarla, pero ya no sirve: lo común es que haya vencido. */
  | { ok: false; motivo: "llave-invalida"; detalle: MotivoDeLlaveInvalida };

/**
 * Valida y firma. `abrirLlave` devuelve `null` si el emisor no cargó una llave para
 * el ambiente del comprobante.
 */
export async function firmarComprobante(
  { xmlSinFirma, ...datos }: ComprobanteArmado,
  abrirLlave: () => Promise<LlaveAbierta | null>,
): Promise<ResultadoDeFirma> {
  const sinFirma = await validarContraXsd(xmlSinFirma, { firmado: false });
  if (!sinFirma.ok) {
    return sinFirma;
  }

  const abierta = await abrirLlave();
  if (!abierta) {
    return { ok: false, motivo: "sin-llave" };
  }
  const revision = await revisarLlave(abierta.llave, abierta.pin);
  if (!revision.ok) {
    return { ok: false, motivo: "llave-invalida", detalle: revision.motivo };
  }

  const xml = await signXml(xmlSinFirma, abierta.llave, abierta.pin);
  const conFirma = await validarContraXsd(xml, { firmado: true });
  return conFirma.ok ? { ok: true, firmado: { ...datos, xml } } : conFirma;
}
