import { COMPROBANTE_DE_PRUEBA } from "@/servidor/pdf/comprobante-de-prueba";
import { generarPdf } from "@/servidor/pdf/documento";
import { clienteConSesion } from "@/servidor/supabase/cliente";

/**
 * Prueba de la librería de PDF (decisión 0014): responde un comprobante inventado.
 * Se borra cuando exista el PDF del comprobante de verdad.
 */
export async function GET() {
  // El proxy ya pide sesión. Se comprueba acá también, como en las pantallas, para que
  // la ruta no dependa solo de la lista de rutas públicas.
  await clienteConSesion();

  const pdf = await generarPdf(COMPROBANTE_DE_PRUEBA);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${COMPROBANTE_DE_PRUEBA.clave}.pdf"`,
      "cache-control": "private, no-store",
    },
  });
}
