import { desdeTexto, type Monto, type ResultadoLectura } from "./montos";

/** De dónde salió: de la API de Hacienda o escrito a mano por la persona. */
export type FuenteDelTipoDeCambio = "hacienda" | "manual";

/** Colones por dólar en un día de Costa Rica. La factura usa la venta. */
export type TipoDeCambio = {
  /** El día de Costa Rica, como «2026-12-12». */
  dia: string;
  venta: Monto;
  /** El que se escribe a mano no la trae. */
  compra: Monto | null;
  fuente: FuenteDelTipoDeCambio;
};

export type LecturaDelTipoDeCambio =
  ResultadoLectura | { ok: false; motivo: "no-positivo" };

/**
 * Lee un tipo de cambio con punto decimal. Cero y los negativos no sirven: es la única
 * validación que el Anexo describe para este campo.
 */
export function leerTipoDeCambio(texto: string): LecturaDelTipoDeCambio {
  const lectura = desdeTexto(texto);
  if (lectura.ok && lectura.monto <= 0n) {
    return { ok: false, motivo: "no-positivo" };
  }
  return lectura;
}
