// La representación gráfica de un comprobante, guardada como `clave.pdf` junto al XML
// firmado.

import { datosDelPdf } from "../pdf/datos";
import { generarPdf, type ResultadoDelPdf } from "../pdf/documento";
import { crearClienteDeServicio } from "../supabase/servicio";
import { bajarArchivo, guardarArchivo, rutaDelArchivo } from "./archivos";
import { leerEmitido } from "./xml-firmado";

/**
 * El PDF de un comprobante que ya tiene su XML firmado. La primera vez lo guarda; después
 * devuelve el guardado, que es el que recibió el cliente. No comprueba de quién es el
 * comprobante: lo hace antes quien la llama. Una falla de la base o de Storage se lanza y
 * se puede repetir. Si el PDF no se puede dibujar, devuelve el motivo y no guarda nada.
 */
export async function obtenerPdf(
  comprobanteId: string,
): Promise<
  | { ok: true; clave: string; pdf: Buffer }
  | Exclude<ResultadoDelPdf, { ok: true }>
> {
  const supabase = crearClienteDeServicio();
  const comprobante = await leerEmitido(supabase, comprobanteId);
  const { clave } = comprobante;
  // La clave se escribe después de guardar el XML: sin ella, todavía no hay XML.
  if (!clave) {
    throw new Error("El PDF se hace después de firmar el XML.");
  }

  const ruta = rutaDelArchivo(comprobante, `${clave}.pdf`);
  const resultado = await generarPdf(datosDelPdf(comprobante, clave));
  if (!resultado.ok) {
    return resultado;
  }
  const { pdf } = resultado;
  // Se arma antes de saber si ya está: tarda una décima de segundo, y así dos llamadas a la
  // vez se resuelven igual que una repetida, con el archivo que se guardó primero.
  const esNuevo = await guardarArchivo(supabase, ruta, {
    contenido: pdf,
    tipo: "application/pdf",
  });
  return {
    ok: true,
    clave,
    pdf: esNuevo ? pdf : await bajarArchivo(supabase, ruta),
  };
}
