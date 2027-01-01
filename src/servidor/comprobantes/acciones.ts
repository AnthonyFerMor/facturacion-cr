"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";

import { esId } from "../formulario";
import { registrarError } from "../registro";
import { clienteConSesion } from "../supabase/cliente";
import { procesarAlTerminar } from "../trabajos/procesar-cola";
import {
  emitirBorrador,
  firmarEmitida,
  type MotivoDeNoEmitir,
  type MotivoDeNoFirmar,
} from "./emision";
import {
  type ErroresDelBorrador,
  revisarBorrador,
  valoresDelFormulario,
} from "./esquema";
import { leerFactura } from "./factura";
import { reintentarComprobante } from "./reintentar";

type FallaDelBorrador = {
  /** Errores que van junto a su control. */
  errores?: ErroresDelBorrador;
  /** Un error que no es de ningún control. */
  error?: string;
};

export type EstadoDelBorrador = FallaDelBorrador & {
  /** El último guardado desde el formulario abierto. El siguiente cambia ese borrador. */
  guardado?: { id: string; instante: string };
};

/** Por qué no se pudo emitir o firmar y, si se arregla en otra pantalla, cuál es. */
export type EstadoDeLaFactura = {
  error?: string;
  enlace?: { href: string; texto: string };
};

const LISTA = "/facturas";

// Códigos de Postgres: una política RLS no dejó pasar la fila, el cliente no existe o es
// de otro emisor, y el trigger que protege una factura emitida.
const SIN_PERMISO = "42501";
const SIN_CLIENTE = "23503";
const YA_EMITIDA = "23001";

const NO_SE_GUARDO =
  "No se pudo guardar el borrador. Intente de nuevo en un momento.";
const NO_SE_BORRO =
  "No se pudo borrar el borrador. Intente de nuevo en un momento.";
const YA_NO_EXISTE =
  "Ese borrador ya no existe. Vuelva a la lista de facturas.";

const ERRORES_AL_GUARDAR: Readonly<Record<string, FallaDelBorrador>> = {
  // La política solo frena a quien todavía no tiene emisor.
  [SIN_PERMISO]: {
    error: "Antes de guardar una factura, complete los datos del emisor.",
  },
  [SIN_CLIENTE]: {
    errores: { cliente_id: "Ese cliente ya no existe. Elija otro" },
  },
  [YA_EMITIDA]: { error: "Esa factura ya se emitió y no se puede cambiar." },
};

/** Las pantallas que muestran facturas se vuelven a pedir: el navegador guarda las visitadas. */
function refrescar() {
  revalidatePath(LISTA, "layout");
}

/**
 * Guarda un borrador nuevo o, si llega un `id`, reemplaza ese. «Revisar y emitir» lleva
 * después a su vista previa; «Guardar borrador» deja a la persona donde está.
 */
export async function guardarBorrador(
  id: string | null,
  { guardado }: EstadoDelBorrador,
  datos: FormData,
): Promise<EstadoDelBorrador> {
  // Una factura nueva ya guardada una vez es ese borrador: sin esto, cada guardado crea otro.
  const resultado = await guardar(guardado?.id ?? id, datos);
  if (!resultado.ok) {
    return { ...resultado.falla, guardado };
  }

  refrescar();
  if (datos.get("siguiente") === "revisar") {
    // Reemplaza al formulario en el historial: si «Atrás» volviera al de una factura
    // nueva, guardarlo otra vez dejaría dos borradores.
    redirect(`${LISTA}/${resultado.id}`, RedirectType.replace);
  }
  return {
    guardado: { id: resultado.id, instante: new Date().toISOString() },
  };
}

async function guardar(
  id: string | null,
  datos: FormData,
): Promise<{ ok: true; id: string } | { ok: false; falla: FallaDelBorrador }> {
  const revision = revisarBorrador(valoresDelFormulario(datos));
  if (!revision.ok) {
    return { ok: false, falla: { errores: revision.errores } };
  }

  const { supabase } = await clienteConSesion();
  if (id !== null && !esId(id)) {
    return { ok: false, falla: { error: YA_NO_EXISTE } };
  }
  const { cliente_id, lineas } = revision.borrador;
  const { data: guardada, error } = await supabase.rpc("guardar_borrador", {
    p_cliente_id: cliente_id,
    p_lineas: lineas,
    p_comprobante_id: id ?? undefined,
  });
  if (error) {
    const conocido = ERRORES_AL_GUARDAR[error.code];
    if (!conocido) {
      registrarError("No se pudo guardar el borrador", { codigo: error.code });
    }
    return { ok: false, falla: conocido ?? { error: NO_SE_GUARDO } };
  }
  // La función devuelve nulo si el borrador se borró o es de otro emisor.
  return guardada
    ? { ok: true, id: guardada }
    : { ok: false, falla: { error: YA_NO_EXISTE } };
}

/** Borra un borrador con sus líneas. Una factura emitida no se borra. */
export async function borrarBorrador(id: string): Promise<EstadoDelBorrador> {
  const { supabase } = await clienteConSesion();
  if (!esId(id)) {
    return { error: YA_NO_EXISTE };
  }
  // Las políticas RLS esconden los borradores de otro emisor: no se borra ninguna fila.
  const { data, error } = await supabase
    .from("comprobantes")
    .delete()
    .eq("id", id)
    .select("id");
  if (error?.code === YA_EMITIDA) {
    return { error: "Esa factura ya se emitió y no se puede borrar." };
  }
  if (error) {
    registrarError("No se pudo borrar el borrador", { codigo: error.code });
    return { error: NO_SE_BORRO };
  }
  if (data.length === 0) {
    return { error: YA_NO_EXISTE };
  }

  refrescar();
  redirect(LISTA, RedirectType.replace);
}

const EMISOR = { href: "/emisor", texto: "Completar los datos del emisor" };
const CREDENCIALES = {
  href: "/credenciales",
  texto: "Cargar las credenciales",
};

const NO_SE_EMITIO = {
  error: "No se pudo emitir la factura. Intente de nuevo en un momento.",
};

const POR_QUE_NO_SE_EMITIO: Record<MotivoDeNoEmitir, EstadoDeLaFactura> = {
  direccion: { error: "Al emisor le falta la dirección.", enlace: EMISOR },
  emisor: {
    error: "Los datos del emisor no sirven para emitir. Revíselos.",
    enlace: EMISOR,
  },
  cliente: {
    error: "Los datos del cliente no sirven para emitir. Revíselos.",
    enlace: { href: "/clientes", texto: "Ver los clientes" },
  },
  lineas: {
    error:
      "Este borrador tiene una línea que no se puede facturar. Edítelo y guárdelo de nuevo.",
  },
  "tipo-de-cambio": {
    error: "Falta el tipo de cambio de hoy. Escríbalo para poder emitir.",
  },
  "sin-llave": {
    error:
      "Falta la llave con que se firma la factura. Cárguela antes de emitir.",
    enlace: CREDENCIALES,
  },
  "llave-vencida": {
    error:
      "El certificado de su llave está vencido. Cargue una llave vigente antes de emitir.",
    enlace: CREDENCIALES,
  },
  "no-existe": { error: YA_NO_EXISTE },
  cambio: {
    error:
      "Algo cambió desde que abrió esta pantalla. Esta es la factura como saldría ahora: revísela y vuelva a emitir.",
  },
  lectura: NO_SE_EMITIO,
  falla: NO_SE_EMITIO,
};

/**
 * Emite un borrador. `huella` resume lo que mostró la vista previa: si lo guardado ya no
 * es eso, no emite y la pantalla muestra lo nuevo. Un segundo clic encuentra la factura
 * emitida y no hace nada.
 */
export async function emitirFactura(
  id: string,
  huella: string,
): Promise<EstadoDeLaFactura> {
  const { supabase } = await clienteConSesion();
  if (!esId(id)) {
    return POR_QUE_NO_SE_EMITIO["no-existe"];
  }
  const emision = await emitirBorrador(supabase, id, huella);
  if (emision.ok) {
    // La firma y el envío son del trabajo `enviar`: sale apenas termina la respuesta.
    procesarAlTerminar();
  }
  // También cuando no se emitió: la pantalla tiene que mostrar lo que falta o lo que cambió.
  refrescar();
  return emision.ok ? {} : POR_QUE_NO_SE_EMITIO[emision.motivo];
}

const NO_SE_FIRMO = {
  error: "No se pudo firmar la factura. Intente de nuevo en un momento.",
};

const POR_QUE_NO_SE_FIRMO: Record<MotivoDeNoFirmar, EstadoDeLaFactura> = {
  "sin-llave": {
    error: "Falta la llave con que se firma la factura. Cárguela.",
    enlace: CREDENCIALES,
  },
  "llave-invalida": {
    error: "Su llave ya no sirve para firmar. Cargue una llave vigente.",
    enlace: CREDENCIALES,
  },
  "xml-invalido": {
    error:
      "El XML de esta factura no cumple el formato de Hacienda y no se firmó.",
  },
  "validador-ocupado": NO_SE_FIRMO,
  falla: NO_SE_FIRMO,
};

/** Firma una factura emitida que quedó sin firmar. */
export async function firmarFactura(id: string): Promise<EstadoDeLaFactura> {
  const { supabase } = await clienteConSesion();
  // Esta lectura es la comprobación de que la factura es de quien la pide.
  const lectura = esId(id) ? await leerFactura(supabase, id) : null;
  if (!lectura?.ok) {
    return NO_SE_FIRMO;
  }
  if (!lectura.factura || lectura.factura.estado === "borrador") {
    return { error: "Esa factura no existe o todavía no se emitió." };
  }
  const firma = await firmarEmitida(id);
  refrescar();
  return firma.ok ? {} : POR_QUE_NO_SE_FIRMO[firma.motivo];
}

const NO_SE_REINTENTO = {
  error: "No se pudo reintentar. Intente de nuevo en un momento.",
};

/** Devuelve a la cola una factura en `error`: se manda la misma, con la misma clave. */
export async function reintentarFactura(
  id: string,
): Promise<EstadoDeLaFactura> {
  const { supabase } = await clienteConSesion();
  // Esta lectura es la comprobación de que la factura es de quien la pide.
  const lectura = esId(id) ? await leerFactura(supabase, id) : null;
  if (!lectura?.ok) {
    return NO_SE_REINTENTO;
  }
  if (!lectura.factura || lectura.factura.estado === "borrador") {
    return { error: "Esa factura no existe o todavía no se emitió." };
  }
  try {
    if (await reintentarComprobante(lectura.factura.emisor_id, id)) {
      procesarAlTerminar();
    }
  } catch {
    // El mensaje puede traer detalles del servidor: el registro guarda un texto fijo.
    registrarError("No se pudo reintentar la factura");
    return NO_SE_REINTENTO;
  }
  // Si ya no estaba en `error`, la pantalla muestra dónde está.
  refrescar();
  return {};
}
