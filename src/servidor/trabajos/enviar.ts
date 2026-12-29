// El trabajo `enviar`: firma, guarda y manda el XML. Si Hacienda no contesta, averigua por
// la clave si le llegó antes de mandarlo otra vez. Las ramas son las filas de la tabla de la
// decisión 0007.

import type { ResultadoDeFirma } from "@/hacienda/firma";
import type { ResultadoDeConsulta } from "@/hacienda/pasarela";

import type { PasarelaDeUnComprobante } from "../comprobantes/bitacora";
import { obtenerXmlFirmado } from "../comprobantes/xml-firmado";
import { abrirPasarela } from "../hacienda/pasarela-del-comprobante";
import { crearClienteDeServicio } from "../supabase/servicio";
import {
  claveDe,
  conError,
  CREDENCIALES_RECHAZADAS,
  FALTAN_CREDENCIALES,
  leerComprobante,
  pasoDe,
} from "./comprobante";
import type { Cierre, Trabajo } from "./procesador";
import { tocaEnviar } from "./tiempos";

/** Hacienda lo tiene. La respuesta la trae `consultar`, aunque ya haya llegado. */
const RECIBIDO: Cierre = {
  estado: "enviado",
  siguiente: pasoDe("consultar", 0),
};

/** No se sabe si llegó: se consulta más tarde y, después de la última consulta, se reenvía. */
function averiguar(paso: number): Cierre {
  const siguiente = pasoDe("enviar", paso + 1);
  return siguiente
    ? { siguiente }
    : conError(
        "Hacienda no respondió después de varios envíos. Reintente más tarde.",
      );
}

/** Qué sigue después de preguntar por la clave de un comprobante que quizás llegó. */
function trasConsultar(consulta: ResultadoDeConsulta, paso: number): Cierre {
  if (consulta.ok) {
    return RECIBIDO;
  }
  return consulta.motivo === "credenciales-rechazadas"
    ? conError(CREDENCIALES_RECHAZADAS)
    : averiguar(paso);
}

/** Qué sigue si no hay un XML firmado para mandar. */
function sinFirma(resultado: Exclude<ResultadoDeFirma, { ok: true }>): Cierre {
  switch (resultado.motivo) {
    case "sin-llave":
      return conError(FALTAN_CREDENCIALES);
    case "llave-invalida":
      return conError(
        "La llave criptográfica venció o ya no se puede abrir. Cargue otra y reintente.",
      );
    case "xml-invalido":
      return conError(
        `El comprobante no cumple el formato de Hacienda. ${resultado.detalle}`,
      );
    case "validador-ocupado":
      // No dice nada del comprobante: la cola repite el trabajo.
      throw new Error("El validador del XSD está ocupado.");
  }
}

async function mandar(
  pasarela: PasarelaDeUnComprobante,
  comprobanteId: string,
  paso: number,
): Promise<Cierre> {
  const firma = await obtenerXmlFirmado(comprobanteId);
  if (!firma.ok) {
    return sinFirma(firma);
  }
  const envio = await pasarela.enviar(firma.firmado);
  if (envio.ok) {
    return RECIBIDO;
  }
  switch (envio.motivo) {
    case "credenciales-rechazadas":
      return conError(CREDENCIALES_RECHAZADAS);
    case "sin-respuesta":
      return averiguar(paso);
    case "envio-rechazado": {
      // O el XML está mal, o Hacienda ya lo tenía. Lo dice la consulta.
      const consulta = await pasarela.consultar(firma.firmado.clave);
      return !consulta.ok && consulta.motivo === "no-encontrado"
        ? conError(
            `Hacienda no recibió el comprobante. ${envio.detalle ?? `Contestó con el código ${envio.codigo}.`}`,
          )
        : trasConsultar(consulta, paso);
    }
  }
}

export async function enviar(trabajo: Trabajo): Promise<Cierre> {
  const supabase = crearClienteDeServicio();
  const comprobante = await leerComprobante(supabase, trabajo);
  // Un trabajo de más no vuelve a mandar uno que ya siguió su camino.
  if (comprobante.estado !== "en_cola") {
    return {};
  }
  const pasarela = await abrirPasarela(supabase, comprobante);
  if (!pasarela) {
    return conError(FALTAN_CREDENCIALES);
  }
  return tocaEnviar(trabajo.paso)
    ? mandar(pasarela, comprobante.id, trabajo.paso)
    : trasConsultar(
        await pasarela.consultar(claveDe(comprobante)),
        trabajo.paso,
      );
}
