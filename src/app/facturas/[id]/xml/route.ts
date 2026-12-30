import { obtenerXmlFirmado } from "@/servidor/comprobantes/xml-firmado";
import { esId } from "@/servidor/formulario";
import { codigoDeLectura, registrarError } from "@/servidor/registro";
import { clienteConSesion } from "@/servidor/supabase/cliente";

/** El XML firmado de una factura propia, para guardarlo como `clave.xml`. */
export async function GET(
  _solicitud: Request,
  { params }: RouteContext<"/facturas/[id]/xml">,
) {
  const { id } = await params;
  const { supabase } = await clienteConSesion();
  if (!esId(id)) {
    return noHay();
  }
  // El archivo se lee con la llave de servicio, que no pasa por RLS: esta lectura es la
  // comprobación de que la factura es de quien la pide.
  const { data, error, status } = await supabase
    .from("comprobantes")
    .select("clave")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    return noSePudo(id, codigoDeLectura(error, status));
  }
  if (!data?.clave) {
    return noHay();
  }

  try {
    const resultado = await obtenerXmlFirmado(id);
    return resultado.ok
      ? archivo(resultado.firmado.xml, data.clave)
      : noSePudo(id, resultado.motivo);
  } catch {
    // La base o Storage no contestaron.
    return noSePudo(id, "falla");
  }
}

function archivo(xml: string, clave: string) {
  return new Response(xml, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "content-disposition": `attachment; filename="${clave}.xml"`,
      "cache-control": "private, no-store",
    },
  });
}

function noSePudo(comprobante: string, codigo: string) {
  registrarError("No se pudo descargar el XML firmado", {
    codigo,
    comprobante,
  });
  return mensaje(
    "No se pudo descargar el XML. Vuelva atrás e intente de nuevo en un momento.",
    503,
  );
}

const noHay = () =>
  mensaje("Esa factura no existe o todavía no tiene su XML firmado.", 404);

function mensaje(texto: string, status: number) {
  return new Response(texto, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "private, no-store",
    },
  });
}
