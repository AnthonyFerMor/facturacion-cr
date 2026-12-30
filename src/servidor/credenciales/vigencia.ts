import { crearClienteDeServicio } from "../supabase/servicio";
import type { EmisorPropio } from "./cifradas";

export type VigenciaDeLaLlave = "vigente" | "sin-llave" | "llave-vencida";

/**
 * Dice si un emisor tiene una llave cargada para su ambiente y si su certificado rige en
 * `instante`, sin abrirla. No comprueba de quién es el emisor: tiene que venir de una
 * lectura hecha con la sesión del usuario. Una falla de la base se lanza.
 */
export async function vigenciaDeLaLlave(
  emisor: EmisorPropio,
  instante: Date,
): Promise<VigenciaDeLaLlave> {
  const { data, error } = await crearClienteDeServicio()
    .from("credenciales_hacienda")
    .select("certificado_vence_en")
    .eq("emisor_id", emisor.id)
    .eq("ambiente", emisor.ambiente)
    .maybeSingle();
  if (error) {
    throw new Error(`No se pudo leer la vigencia de la llave: ${error.code}`);
  }
  if (!data) {
    return "sin-llave";
  }
  return new Date(data.certificado_vence_en) > instante
    ? "vigente"
    : "llave-vencida";
}
