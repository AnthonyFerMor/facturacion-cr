// El XML firmado de un comprobante, guardado como `clave.xml` en el bucket privado. Una
// vez guardado no cambia: repetir la firma devuelve el mismo archivo (decisión 0007).

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Ambiente } from "@/dominio/ambientes";
import {
  armarXml,
  type ComprobanteEmitido,
  datosDelEnvio,
} from "@/hacienda/armado";
import { firmarComprobante, type ResultadoDeFirma } from "@/hacienda/firma";

import { abrirLlave } from "../credenciales/cifradas";
import { crearClienteDeServicio } from "../supabase/servicio";
import type { Database } from "../supabase/tipos";
import {
  bajarArchivo,
  buscarArchivo,
  guardarArchivo,
  rutaDelArchivo,
} from "./archivos";

type Servicio = SupabaseClient<Database>;

/** Un comprobante emitido con sus líneas. Un borrador lanza. */
export async function leerEmitido(
  supabase: Servicio,
  id: string,
): Promise<ComprobanteEmitido> {
  const { data, error } = await supabase
    .from("comprobantes")
    .select(
      "*, lineas:lineas_comprobante(*), referencia:referencia_id(tipo, estado, clave, fecha_emision)",
    )
    .eq("id", id)
    .order("numero", { referencedTable: "lineas" })
    .single();
  if (error) {
    throw new Error(`No se pudo leer el comprobante: ${error.code}`);
  }
  if (data.estado === "borrador") {
    throw new Error("Un borrador no se firma: primero se emite.");
  }
  // Fuera de `borrador`, las funciones que emiten y las restricciones de las tablas no dejan
  // ninguno de estos datos vacío.
  return data as ComprobanteEmitido;
}

/** El XML que ya está guardado. Si falta, lanza. */
async function leerGuardado(supabase: Servicio, ruta: string): Promise<string> {
  return (await bajarArchivo(supabase, ruta)).toString("utf8");
}

/**
 * El XML firmado de un comprobante emitido. La primera vez lo arma, lo firma, lo guarda y
 * escribe la clave; después devuelve el guardado, sin armarlo ni firmarlo. No comprueba de
 * quién es el comprobante: lo hace antes quien la llama. Una falla de la base o de Storage
 * se lanza y se puede repetir.
 */
export async function obtenerXmlFirmado(
  comprobanteId: string,
): Promise<ResultadoDeFirma> {
  const supabase = crearClienteDeServicio();
  const comprobante = await leerEmitido(supabase, comprobanteId);
  const datos = datosDelEnvio(comprobante);
  const ruta = rutaDelArchivo(comprobante, `${datos.clave}.xml`);

  // La clave se escribe después del archivo: si está, el archivo también. Firmar otra vez
  // daría un XML distinto del que pudo haber recibido Hacienda.
  if (comprobante.clave) {
    const xml = await leerGuardado(supabase, ruta);
    return { ok: true, firmado: { ...datos, xml } };
  }

  // Una llamada anterior se pudo cortar antes de escribir la clave.
  let xml = (await buscarArchivo(supabase, ruta))?.toString("utf8");
  if (xml === undefined) {
    const resultado = await firmarComprobante(armarXml(comprobante), () =>
      abrirLlave({
        id: comprobante.emisor_id,
        ambiente: comprobante.ambiente as Ambiente,
      }),
    );
    if (!resultado.ok) {
      return resultado;
    }
    // Otra llamada pudo guardarlo primero. Cada firma lleva su hora y da otro XML: vale el
    // que quedó guardado.
    const esNuevo = await guardarArchivo(supabase, ruta, {
      contenido: Buffer.from(resultado.firmado.xml, "utf8"),
      tipo: "application/xml",
    });
    xml = esNuevo ? resultado.firmado.xml : await leerGuardado(supabase, ruta);
  }

  const { error } = await supabase
    .from("comprobantes")
    .update({ clave: datos.clave })
    .eq("id", comprobanteId);
  if (error) {
    throw new Error(`No se pudo guardar la clave: ${error.code}`);
  }
  return { ok: true, firmado: { ...datos, xml } };
}
