// Lee una factura para mostrarla o emitirla. Va con la sesión de la persona: las
// políticas RLS esconden las de otro emisor.

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Ambiente } from "@/dominio/ambientes";
import type { EstadoDelComprobante } from "@/dominio/estados";
import type { LineaEnTexto } from "@/dominio/factura-de-exportacion";

import { codigoDeLectura, registrarError } from "../registro";
import type { Database } from "../supabase/tipos";

type Cliente = SupabaseClient<Database>;

// El comprobante entero, con sus líneas y con el emisor y el cliente como están hoy. Los
// números van como texto para no pasar por un número de JavaScript.
const COLUMNAS = `
  id, estado, emisor_id, clave, consecutivo, fecha_emision, ambiente, mensaje,
  tipo_cambio::text, total_comprobante::text,
  emisor_nombre, emisor_tipo_identificacion, emisor_numero_identificacion,
  emisor_actividad_economica, emisor_correo,
  receptor_nombre, receptor_numero_identificacion, receptor_correo, receptor_otras_senas,
  emisor:emisores(
    nombre, tipo_identificacion, numero_identificacion, correo, codigo_postal, otras_senas,
    actividad_economica, sucursal, terminal, ambiente
  ),
  cliente:clientes(
    id, nombre, tipo_identificacion, numero_identificacion, correo, otras_senas
  ),
  lineas:lineas_comprobante(
    numero, codigo_cabys, detalle, unidad_medida, cantidad::text, precio_unitario::text,
    codigo_tarifa, monto_total_linea::text
  )
` as const;

function consultar(supabase: Cliente, id: string) {
  return supabase
    .from("comprobantes")
    .select(COLUMNAS)
    .eq("id", id)
    .order("numero", { referencedTable: "lineas" })
    .maybeSingle();
}

type Fila = NonNullable<Awaited<ReturnType<typeof consultar>>["data"]>;

export type EmisorDeLaFactura = Fila["emisor"];
export type ClienteDeLaFactura = Fila["cliente"];

export type LineaDelBorrador = LineaEnTexto & {
  numero: number;
  codigo_cabys: string;
  detalle: string;
  unidad_medida: string;
};

/** Un borrador se muestra y se emite con los datos de hoy de su emisor y su cliente. */
export type BorradorGuardado = {
  estado: "borrador";
  id: string;
  emisor_id: string;
  emisor: EmisorDeLaFactura;
  cliente: ClienteDeLaFactura;
  lineas: LineaDelBorrador[];
};

/** Una factura emitida, con los datos que quedaron congelados al emitir (decisión 0019). */
export type FacturaEmitida = {
  estado: Exclude<EstadoDelComprobante, "borrador">;
  id: string;
  emisor_id: string;
  /** Por qué está en `rechazado` o en `error`. Puede traer texto de Hacienda. */
  mensaje: string | null;
  /** Nula hasta que se firma. */
  clave: string | null;
  consecutivo: string;
  fecha_emision: string;
  ambiente: Ambiente;
  tipo_cambio: string;
  total_comprobante: string;
  emisor: {
    nombre: string;
    tipo_identificacion: string;
    numero_identificacion: string;
    actividad_economica: string;
    correo: string;
  };
  cliente: {
    nombre: string;
    numero_identificacion: string;
    correo: string;
    otras_senas: string | null;
  };
  lineas: (LineaDelBorrador & { monto_total_linea: string })[];
};

export type LecturaDeLaFactura =
  /** `null` si no existe para quien la pide. */
  | { ok: true; factura: BorradorGuardado | FacturaEmitida | null }
  | { ok: false };

function emitida(fila: Fila): FacturaEmitida {
  const congelada = {
    ...fila,
    emisor: {
      nombre: fila.emisor_nombre,
      tipo_identificacion: fila.emisor_tipo_identificacion,
      numero_identificacion: fila.emisor_numero_identificacion,
      actividad_economica: fila.emisor_actividad_economica,
      correo: fila.emisor_correo,
    },
    cliente: {
      nombre: fila.receptor_nombre,
      numero_identificacion: fila.receptor_numero_identificacion,
      correo: fila.receptor_correo,
      otras_senas: fila.receptor_otras_senas,
    },
  };
  // Fuera de `borrador`, `emitir_comprobante` y las restricciones de las tablas no dejan
  // ninguno de estos datos vacío.
  return congelada as FacturaEmitida;
}

/** Un borrador o una factura emitida del emisor de la sesión. */
export async function leerFactura(
  supabase: Cliente,
  id: string,
): Promise<LecturaDeLaFactura> {
  const { data, error, status } = await consultar(supabase, id);
  if (error) {
    registrarError("No se pudo leer la factura", {
      codigo: codigoDeLectura(error, status),
    });
    return { ok: false };
  }
  if (!data) {
    return { ok: true, factura: null };
  }
  return {
    ok: true,
    factura:
      data.estado === "borrador"
        ? {
            estado: "borrador",
            id: data.id,
            emisor_id: data.emisor_id,
            emisor: data.emisor,
            cliente: data.cliente,
            lineas: data.lineas,
          }
        : emitida(data),
  };
}
