import { crearClienteDeServicio } from "../supabase/servicio";

/**
 * Devuelve a la cola un comprobante en `error`. La base crea su trabajo `enviar`, que manda
 * el XML ya guardado, con la misma clave (decisión 0007). Devuelve `false` si no hay un
 * comprobante en `error` con ese id en ese emisor, que tiene que venir de una lectura hecha
 * con la sesión del usuario.
 */
export async function reintentarComprobante(
  emisorId: string,
  comprobanteId: string,
): Promise<boolean> {
  const { data, error } = await crearClienteDeServicio()
    .from("comprobantes")
    .update({ estado: "en_cola", mensaje: null })
    .eq("id", comprobanteId)
    .eq("emisor_id", emisorId)
    .eq("estado", "error")
    .select("id");
  if (error) {
    throw new Error(`No se pudo reintentar el comprobante: ${error.code}`);
  }
  return data.length > 0;
}
