"use server";

import { revisarLlave, type MotivoDeLlaveInvalida } from "@/hacienda/llave";

import { registrarError } from "../registro";
import { clienteConSesion } from "../supabase/cliente";
import { revisarCredenciales, type ErroresDeCredenciales } from "./esquema";

export type EstadoDeCredenciales = {
  /** La llave se abrió con su PIN. Lleva el vencimiento del certificado, en ISO 8601. */
  revisada?: { venceEn: string };
  /** Errores que van junto a su campo. */
  errores?: ErroresDeCredenciales;
  /** Un error que no es de ningún campo. */
  error?: string;
};

// Ningún mensaje repite lo que dijo el lector de la llave: puede traer detalles internos.
const ERRORES_DE_LA_LLAVE: Record<
  MotivoDeLlaveInvalida,
  ErroresDeCredenciales
> = {
  pin: { pin: "El PIN no abre esta llave. Revise el PIN o el archivo" },
  "no-es-llave": {
    llave: "El archivo no es una llave .p12 que se pueda leer",
  },
  "llave-corta": {
    llave: "La llave tiene menos de 2048 bits y no sirve para firmar",
  },
  "fuera-de-vigencia": {
    llave: "El certificado de la llave está vencido o todavía no rige",
  },
};

/**
 * Revisa las credenciales de Hacienda del emisor del usuario. La llave y el PIN se
 * abren solo acá y no vuelven al navegador.
 */
export async function guardarCredenciales(
  _anterior: EstadoDeCredenciales,
  datos: FormData,
): Promise<EstadoDeCredenciales> {
  // La sesión va primero: sin ella nadie llega a abrir un archivo en el servidor.
  const { supabase } = await clienteConSesion();

  const revision = revisarCredenciales(datos);
  if (!revision.ok) {
    return { errores: revision.errores };
  }

  // El emisor sale de la sesión, nunca del formulario: RLS solo deja ver el propio.
  const { data: emisor, error } = await supabase
    .from("emisores")
    .select("id")
    .maybeSingle();
  if (error) {
    registrarError("No se pudo leer el emisor", { codigo: error.code });
    return {
      error: "No se pudieron revisar las credenciales. Intente de nuevo.",
    };
  }
  if (!emisor) {
    return {
      error: "Antes de cargar las credenciales, complete los datos del emisor.",
    };
  }

  const { llave, pin } = revision.credenciales;
  const resultado = await revisarLlave(
    Buffer.from(await llave.arrayBuffer()),
    pin,
  );
  if (!resultado.ok) {
    return { errores: ERRORES_DE_LA_LLAVE[resultado.motivo] };
  }
  return { revisada: { venceEn: resultado.venceEn.toISOString() } };
}
