// Revisa una llave .p12 antes de guardarla, con el mismo lector del SDK que la abre
// al firmar: una llave que pasa esta revisión es una con la que se puede firmar.

import { X509Certificate } from "node:crypto";

import { loadP12, SigningError } from "@dojocoding/hacienda-sdk";

export type MotivoDeLlaveInvalida =
  "pin" | "llave-corta" | "fuera-de-vigencia" | "no-es-llave";

export type LlaveRevisada =
  { ok: true; venceEn: Date } | { ok: false; motivo: MotivoDeLlaveInvalida };

// loadP12 lanza siempre SigningError, y solo el texto dice qué falló. Son los textos
// de la versión fijada del SDK: si una versión nueva los cambia, las pruebas fallan.
const MOTIVOS_DEL_SDK: readonly [RegExp, MotivoDeLlaveInvalida][] = [
  [/MAC could not be verified/, "pin"],
  [/at least 2048 bits/, "llave-corta"],
  [/not currently valid/, "fuera-de-vigencia"],
];

/**
 * Abre la llave con su PIN y comprueba que sea RSA de 2048 bits o más y que el
 * certificado esté vigente. Lo que no cumple vuelve como motivo; una falla que no
 * es de la llave se lanza.
 */
export async function revisarLlave(
  archivo: Buffer,
  pin: string,
): Promise<LlaveRevisada> {
  try {
    const { certificatePem } = await loadP12(archivo, pin);
    return {
      ok: true,
      venceEn: new X509Certificate(certificatePem).validToDate,
    };
  } catch (error) {
    if (!(error instanceof SigningError)) {
      throw error;
    }
    const motivo =
      MOTIVOS_DEL_SDK.find(([texto]) => texto.test(error.message))?.[1] ??
      "no-es-llave";
    return { ok: false, motivo };
  }
}
