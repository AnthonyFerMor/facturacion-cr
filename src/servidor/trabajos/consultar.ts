// El trabajo `consultar`: pide el estado de un comprobante que Hacienda recibió, cada vez
// con más espera, hasta que llega la respuesta (decisión 0007).

import { guardarArchivo, rutaDelArchivo } from "../comprobantes/archivos";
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

function consultarMasTarde(paso: number): Cierre {
  const siguiente = pasoDe("consultar", paso + 1);
  return siguiente
    ? { siguiente }
    : conError(
        "Hacienda recibió el comprobante y no respondió en un día. Reintente para volver a consultar.",
      );
}

export async function consultar(trabajo: Trabajo): Promise<Cierre> {
  const supabase = crearClienteDeServicio();
  const comprobante = await leerComprobante(supabase, trabajo);
  // Un trabajo de más no cambia uno que ya tiene su respuesta.
  if (comprobante.estado !== "enviado") {
    return {};
  }
  const pasarela = await abrirPasarela(supabase, comprobante);
  if (!pasarela) {
    return conError(FALTAN_CREDENCIALES);
  }

  const clave = claveDe(comprobante);
  const consulta = await pasarela.consultar(clave);
  if (!consulta.ok) {
    return consulta.motivo === "credenciales-rechazadas"
      ? conError(CREDENCIALES_RECHAZADAS)
      : consultarMasTarde(trabajo.paso);
  }

  const { estado, respuestaXml, motivoDelRechazo } = consulta;
  if (estado === "error") {
    return conError(
      "Hacienda tuvo un error al procesar el comprobante. Reintente más tarde.",
    );
  }
  // Los dos estados son finales: sin el archivo, no habría otra ocasión de guardarlo.
  if ((estado === "aceptado" || estado === "rechazado") && respuestaXml) {
    await guardarArchivo(
      supabase,
      rutaDelArchivo(comprobante, `${clave}_respuesta.xml`),
      { contenido: Buffer.from(respuestaXml, "utf8"), tipo: "application/xml" },
    );
    return { estado, mensaje: motivoDelRechazo };
  }
  return consultarMasTarde(trabajo.paso);
}
