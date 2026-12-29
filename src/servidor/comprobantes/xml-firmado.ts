// El XML firmado de un comprobante, guardado como `clave.xml` en el bucket privado. Una
// vez guardado no cambia: repetir la firma devuelve el mismo archivo (decisión 0007).

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Ambiente } from "@/dominio/ambientes";
import { diaDeCostaRica } from "@/dominio/fechas";
import { armarXml, type ComprobanteEmitido } from "@/hacienda/armado";
import { firmarComprobante, type ResultadoDeFirma } from "@/hacienda/firma";

import { abrirLlave } from "../credenciales/cifradas";
import { crearClienteDeServicio } from "../supabase/servicio";
import type { Database } from "../supabase/tipos";

/** El bucket privado con los archivos de los comprobantes. Lo crea una migración. */
export const BUCKET_DE_COMPROBANTES = "comprobantes";

// Lo que contesta Storage cuando ya hay un archivo en esa ruta.
const YA_EXISTE = "409";

type Servicio = SupabaseClient<Database>;

/** `emisor/ambiente/año/mes/`, con el mes de Costa Rica en que se emitió. */
function carpetaDe(comprobante: ComprobanteEmitido): string {
  const emision = diaDeCostaRica(new Date(comprobante.fecha_emision));
  if (!emision.ok) {
    throw new Error(`El comprobante no tiene carpeta: ${emision.motivo}`);
  }
  const [anio, mes] = emision.dia.split("-");
  return `${comprobante.emisor_id}/${comprobante.ambiente}/${anio}/${mes}`;
}

async function leerEmitido(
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

async function bajar(supabase: Servicio, ruta: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET_DE_COMPROBANTES)
    .download(ruta);
  if (error) {
    throw new Error(`No se pudo leer el XML firmado: ${error.message}`);
  }
  return data.text();
}

/** Guarda el XML. Devuelve `false`, sin cambiar nada, si ya había uno. */
async function subir(
  supabase: Servicio,
  ruta: string,
  xml: string,
): Promise<boolean> {
  const { error } = await supabase.storage
    .from(BUCKET_DE_COMPROBANTES)
    .upload(ruta, Buffer.from(xml, "utf8"), {
      contentType: "application/xml",
      upsert: false,
    });
  if (error && error.statusCode !== YA_EXISTE) {
    throw new Error(`No se pudo guardar el XML firmado: ${error.message}`);
  }
  return !error;
}

/**
 * El XML firmado de un comprobante emitido. La primera vez lo arma, lo firma, lo guarda y
 * escribe la clave; después devuelve el guardado. No comprueba de quién es el comprobante:
 * lo hace antes quien la llama. Una falla de la base o de Storage se lanza y se puede
 * repetir.
 */
export async function obtenerXmlFirmado(
  comprobanteId: string,
): Promise<ResultadoDeFirma> {
  const supabase = crearClienteDeServicio();
  const comprobante = await leerEmitido(supabase, comprobanteId);
  const armado = armarXml(comprobante);
  const ruta = `${carpetaDe(comprobante)}/${armado.clave}.xml`;

  // La clave se escribe después del archivo: si está, el archivo también.
  if (comprobante.clave) {
    const { clave, fechaEmision, emisor } = armado;
    const xml = await bajar(supabase, ruta);
    return { ok: true, firmado: { clave, fechaEmision, emisor, xml } };
  }

  const resultado = await firmarComprobante(armado, () =>
    abrirLlave({
      id: comprobante.emisor_id,
      ambiente: comprobante.ambiente as Ambiente,
    }),
  );
  if (!resultado.ok) {
    return resultado;
  }

  let { firmado } = resultado;
  // Otra llamada pudo guardarlo primero, o una anterior se cortó antes de escribir la
  // clave. Cada firma lleva su hora y da otro XML: vale el que quedó guardado.
  if (!(await subir(supabase, ruta, firmado.xml))) {
    firmado = { ...firmado, xml: await bajar(supabase, ruta) };
  }

  const { error } = await supabase
    .from("comprobantes")
    .update({ clave: firmado.clave })
    .eq("id", comprobanteId);
  if (error) {
    throw new Error(`No se pudo guardar la clave: ${error.code}`);
  }
  return { ok: true, firmado };
}
