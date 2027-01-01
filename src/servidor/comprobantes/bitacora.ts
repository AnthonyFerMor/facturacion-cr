// La bitácora de un comprobante (decisión 0008). Los cambios de estado y la firma los anota
// la base; acá se anotan las llamadas a Hacienda, apenas vuelven.

import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  PasarelaHacienda,
  ResultadoDeConsulta,
  ResultadoDeEnvio,
} from "@/hacienda/pasarela";

import { codigoDeLectura, registrarError } from "../registro";
import type { Database } from "../supabase/tipos";

type Servicio = SupabaseClient<Database>;
type Llamada = "envio" | "consulta";

/** Las dos operaciones de la pasarela que actúan sobre un comprobante. */
export type PasarelaDeUnComprobante = Pick<
  PasarelaHacienda,
  "enviar" | "consultar"
>;

function detalleDe(
  resultado: ResultadoDeEnvio | ResultadoDeConsulta,
): string | undefined {
  if (resultado.ok) {
    return "estado" in resultado ? resultado.motivoDelRechazo : undefined;
  }
  if (resultado.motivo === "envio-rechazado" && resultado.detalle) {
    return resultado.detalle;
  }
  return "codigo" in resultado && resultado.codigo
    ? `Código HTTP ${resultado.codigo}`
    : undefined;
}

async function anotar(
  supabase: Servicio,
  comprobanteId: string,
  tipo: Llamada,
  resultado: string,
  detalle?: string,
): Promise<void> {
  const { error } = await supabase
    .from("eventos_comprobante")
    .insert({ comprobante_id: comprobanteId, tipo, resultado, detalle });
  if (error) {
    throw new Error(`No se pudo escribir en la bitácora: ${error.code}`);
  }
}

export type Evento = Pick<
  Database["public"]["Tables"]["eventos_comprobante"]["Row"],
  "id" | "tipo" | "resultado" | "detalle" | "creado_en"
>;

/**
 * Lo que le pasó a un comprobante, en orden. Va con la sesión de la persona: las políticas
 * RLS esconden la bitácora de otro emisor. `null` si no se pudo leer.
 */
export async function leerBitacora(
  supabase: SupabaseClient<Database>,
  comprobanteId: string,
): Promise<Evento[] | null> {
  const { data, error, status } = await supabase
    .from("eventos_comprobante")
    .select("id, tipo, resultado, detalle, creado_en")
    .eq("comprobante_id", comprobanteId)
    .order("id");
  if (error) {
    registrarError("No se pudo leer la bitácora", {
      codigo: codigoDeLectura(error, status),
    });
    return null;
  }
  return data;
}

/** Qué contestó Hacienda en la última llamada anotada. */
async function ultimoResultado(
  supabase: Servicio,
  comprobanteId: string,
): Promise<string | undefined> {
  const { data, error } = await supabase
    .from("eventos_comprobante")
    .select("resultado")
    .eq("comprobante_id", comprobanteId)
    .in("tipo", ["envio", "consulta"] satisfies Llamada[])
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    throw new Error(`No se pudo leer la bitácora: ${error.code}`);
  }
  return data?.resultado;
}

/**
 * La misma pasarela, que además anota lo que hace con un comprobante: cada envío, cada
 * consulta que falla y cada consulta que trae algo distinto de la llamada anterior.
 */
export function conBitacora(
  pasarela: PasarelaDeUnComprobante,
  supabase: Servicio,
  comprobanteId: string,
): PasarelaDeUnComprobante {
  return {
    async enviar(comprobante) {
      const resultado = await pasarela.enviar(comprobante);
      await anotar(
        supabase,
        comprobanteId,
        "envio",
        // El mismo nombre que le da Hacienda al consultarlo.
        resultado.ok ? "recibido" : resultado.motivo,
        detalleDe(resultado),
      );
      return resultado;
    },

    async consultar(clave) {
      const resultado = await pasarela.consultar(clave);
      const texto = resultado.ok ? resultado.estado : resultado.motivo;
      // Que Hacienda diga que no lo tiene es una respuesta, no una falla.
      const fallo = !resultado.ok && resultado.motivo !== "no-encontrado";
      if (fallo || texto !== (await ultimoResultado(supabase, comprobanteId))) {
        await anotar(
          supabase,
          comprobanteId,
          "consulta",
          texto,
          detalleDe(resultado),
        );
      }
      return resultado;
    },
  };
}
