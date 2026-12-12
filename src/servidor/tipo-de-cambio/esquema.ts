import { z } from "zod";

import {
  leerTipoDeCambio,
  type LecturaDelTipoDeCambio,
} from "@/dominio/tipo-de-cambio";
import type { Monto } from "@/dominio/montos";

import { erroresPorCampo, valoresDe } from "../formulario";

export type ValoresDelTipoDeCambio = { venta: string };
export type ErroresDelTipoDeCambio = Partial<ValoresDelTipoDeCambio>;

type Motivo = Extract<LecturaDelTipoDeCambio, { ok: false }>["motivo"];

const MENSAJES: Record<Motivo, string> = {
  "formato-invalido":
    "Escriba el tipo de cambio con números, hasta 5 decimales y sin separador de miles, como 508,25",
  "no-positivo": "El tipo de cambio tiene que ser mayor que cero",
  "fuera-de-rango": "El tipo de cambio admite hasta 10 enteros",
};

const esquemaTipoDeCambio = z.object({
  venta: z
    .string()
    .min(1, "Escriba el tipo de cambio de venta")
    .transform((texto, contexto) => {
      // En Costa Rica los decimales se separan con coma.
      const lectura = leerTipoDeCambio(texto.replace(",", "."));
      if (!lectura.ok) {
        contexto.addIssue({
          code: "custom",
          message: MENSAJES[lectura.motivo],
        });
        return z.NEVER;
      }
      return lectura.monto;
    }),
});

export type RevisionDelTipoDeCambio =
  { ok: true; venta: Monto } | { ok: false; errores: ErroresDelTipoDeCambio };

/**
 * Revisa el tipo de cambio que la persona escribió a mano. Sirve para el formulario,
 * antes de enviar, y para la acción del servidor, antes de guardar.
 */
export function revisarTipoDeCambio(
  valores: ValoresDelTipoDeCambio,
): RevisionDelTipoDeCambio {
  const resultado = esquemaTipoDeCambio.safeParse(valores);
  return resultado.success
    ? { ok: true, venta: resultado.data.venta }
    : { ok: false, errores: erroresPorCampo(resultado.error) };
}

/** Lee del formulario la venta, sin espacios a los lados. */
export function valoresDelFormulario(datos: FormData): ValoresDelTipoDeCambio {
  return valoresDe(datos, ["venta"]);
}
