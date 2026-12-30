// Los archivos de un comprobante, en el bucket privado. Una vez guardado, uno no cambia.

import type { SupabaseClient } from "@supabase/supabase-js";

import { diaDeCostaRica } from "@/dominio/fechas";

import type { Database } from "../supabase/tipos";

/** El bucket privado con los archivos de los comprobantes. Lo crea una migración. */
export const BUCKET_DE_COMPROBANTES = "comprobantes";

// Lo que contesta Storage cuando ya hay un archivo en esa ruta y cuando no hay ninguno.
const YA_EXISTE = "409";
const NO_EXISTE = "404";

type Servicio = SupabaseClient<Database>;

/** De qué comprobante es el archivo. La ruta sale de estos datos y no se guarda. */
export type DuenoDelArchivo = {
  emisor_id: string;
  ambiente: string;
  fecha_emision: string;
};

/** `emisor/ambiente/año/mes/nombre`, con el mes de Costa Rica en que se emitió. */
export function rutaDelArchivo(
  comprobante: DuenoDelArchivo,
  nombre: string,
): string {
  const emision = diaDeCostaRica(new Date(comprobante.fecha_emision));
  if (!emision.ok) {
    throw new Error(`El comprobante no tiene carpeta: ${emision.motivo}`);
  }
  const [anio, mes] = emision.dia.split("-");
  return `${comprobante.emisor_id}/${comprobante.ambiente}/${anio}/${mes}/${nombre}`;
}

/** El contenido de un archivo, o `null` si no está. Cualquier otra falla se lanza. */
export async function buscarArchivo(
  supabase: Servicio,
  ruta: string,
): Promise<Buffer | null> {
  const { data, error } = await supabase.storage
    .from(BUCKET_DE_COMPROBANTES)
    .download(ruta);
  if (!error) {
    return Buffer.from(await data.arrayBuffer());
  }
  if ("statusCode" in error && error.statusCode === NO_EXISTE) {
    return null;
  }
  throw new Error(`No se pudo leer un archivo guardado: ${error.message}`);
}

/** El contenido de un archivo que ya se guardó. Si falta, lanza. */
export async function bajarArchivo(
  supabase: Servicio,
  ruta: string,
): Promise<Buffer> {
  const contenido = await buscarArchivo(supabase, ruta);
  if (!contenido) {
    throw new Error("Falta un archivo guardado de un comprobante.");
  }
  return contenido;
}

/** Guarda un archivo. Devuelve `false`, sin cambiar nada, si ya había uno en esa ruta. */
export async function guardarArchivo(
  supabase: Servicio,
  ruta: string,
  { contenido, tipo }: { contenido: Buffer; tipo: string },
): Promise<boolean> {
  const { error } = await supabase.storage
    .from(BUCKET_DE_COMPROBANTES)
    .upload(ruta, contenido, { contentType: tipo, upsert: false });
  if (error && error.statusCode !== YA_EXISTE) {
    throw new Error(`No se pudo guardar un archivo: ${error.message}`);
  }
  return !error;
}
