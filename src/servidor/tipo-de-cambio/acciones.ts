"use server";

import { revalidatePath } from "next/cache";

import { diaDeCostaRica } from "@/dominio/fechas";

import { registrarError } from "../registro";
import { clienteConSesion } from "../supabase/cliente";
import {
  revisarTipoDeCambio,
  valoresDelFormulario,
  type ErroresDelTipoDeCambio,
} from "./esquema";
import { guardarManual } from "./tipo-de-cambio";

export type EstadoDelTipoDeCambio = {
  /** Quedó guardado para ese día de Costa Rica, como «2026-12-12». */
  guardado?: { dia: string };
  /** Errores que van junto a su campo. */
  errores?: ErroresDelTipoDeCambio;
  /** Un error que no es de ningún campo. */
  error?: string;
};

// Código de Postgres cuando una política RLS no deja pasar la fila.
const SIN_PERMISO = "42501";

const NO_SE_GUARDO = {
  error:
    "No se pudo guardar el tipo de cambio. Intente de nuevo en un momento.",
};

/** Guarda el tipo de cambio de hoy que la persona escribió porque Hacienda no respondió. */
export async function guardarTipoDeCambioManual(
  _anterior: EstadoDelTipoDeCambio,
  datos: FormData,
): Promise<EstadoDelTipoDeCambio> {
  const revision = revisarTipoDeCambio(valoresDelFormulario(datos));
  if (!revision.ok) {
    return { errores: revision.errores };
  }

  const { supabase } = await clienteConSesion();
  // El día lo pone el servidor: el reloj del navegador puede estar en otra zona.
  const hoy = diaDeCostaRica(new Date());
  if (!hoy.ok) {
    registrarError("El reloj del servidor no da una fecha válida", {
      codigo: hoy.motivo,
    });
    return NO_SE_GUARDO;
  }

  const guardado = await guardarManual(supabase, hoy.dia, revision.venta);
  if (guardado.ok) {
    // La vista previa de una factura lo muestra y calcula con él el total en colones.
    revalidatePath("/facturas", "layout");
    return { guardado: { dia: hoy.dia } };
  }
  if (guardado.codigo === SIN_PERMISO) {
    // La política solo frena a quien todavía no tiene emisor.
    return {
      error:
        "Antes de guardar el tipo de cambio, complete los datos del emisor.",
    };
  }
  registrarError("No se pudo guardar el tipo de cambio escrito a mano", {
    codigo: guardado.codigo,
  });
  return NO_SE_GUARDO;
}
