// La emisión de un borrador (decisión 0022). La vista previa y la acción de emitir pasan
// por `prepararEmision`: la persona ve lo mismo que después se emite.

import { createHash, randomInt } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Ambiente } from "@/dominio/ambientes";
import {
  calcularFactura,
  type LineaCalculada,
  type ResumenCalculado,
} from "@/dominio/factura-de-exportacion";
import { EXTRANJERO_NO_DOMICILIADO } from "@/dominio/identificacion";
import { aTexto, type Monto } from "@/dominio/montos";
import type { TipoDeCambio } from "@/dominio/tipo-de-cambio";
import type { ResultadoDeFirma } from "@/hacienda/firma";

import { revisarCliente } from "../clientes/esquema";
import {
  type VigenciaDeLaLlave,
  vigenciaDeLaLlave,
} from "../credenciales/vigencia";
import { revisarEmisor } from "../emisor/esquema";
import { registrarError } from "../registro";
import { crearClienteDeServicio } from "../supabase/servicio";
import type { Database } from "../supabase/tipos";
import {
  type ResultadoDelTipoDeCambio,
  tipoDeCambioDelDia,
} from "../tipo-de-cambio/tipo-de-cambio";
import { revisarBorrador } from "./esquema";
import { type BorradorGuardado, leerFactura } from "./factura";
import { obtenerXmlFirmado } from "./xml-firmado";

type Cliente = SupabaseClient<Database>;

export type Montos = { lineas: LineaCalculada[]; resumen: ResumenCalculado };

/** Lo que le falta a un borrador para poder emitirse. */
export type Falta =
  | "direccion"
  | "emisor"
  | "cliente"
  | "lineas"
  | "tipo-de-cambio"
  /** La base no contestó: no se sabe si hay un tipo de cambio guardado. */
  | "lectura";

export type Preparacion = {
  /** Vacío si las líneas no se pueden facturar. */
  montos: Montos | null;
  tipoDeCambio: TipoDeCambio | null;
} & (
  | {
      ok: true;
      montos: Montos;
      tipoDeCambio: TipoDeCambio;
      /** Cambia si cambia algo de lo que muestra la vista previa. */
      huella: string;
    }
  | { ok: false; falta: Falta }
);

/** Los datos de la dirección del emisor, que se agregaron después que los demás. */
const DIRECCION = ["codigo_postal", "otras_senas"] as const;

/** Lo primero que falta corregir, con las mismas reglas de los formularios. */
function queFalta(
  { emisor, cliente, lineas }: BorradorGuardado,
  cambio: ResultadoDelTipoDeCambio,
): Falta | null {
  const delEmisor = revisarEmisor({
    ...emisor,
    codigo_postal: emisor.codigo_postal ?? "",
    otras_senas: emisor.otras_senas ?? "",
  });
  if (!delEmisor.ok) {
    const { errores } = delEmisor;
    return DIRECCION.some((campo) => errores[campo]) ? "direccion" : "emisor";
  }
  const delCliente = revisarCliente({
    ...cliente,
    otras_senas: cliente.otras_senas ?? "",
  });
  // Un borrador puede quedar con un cliente que después pasó a ser local.
  if (
    !delCliente.ok ||
    cliente.tipo_identificacion !== EXTRANJERO_NO_DOMICILIADO.codigo
  ) {
    return "cliente";
  }
  const delBorrador = revisarBorrador({
    cliente_id: cliente.id,
    lineas: lineas.map((linea) => ({ ...linea, clave: String(linea.numero) })),
  });
  if (!delBorrador.ok) {
    return "lineas";
  }
  if (!cambio.ok) {
    return cambio.motivo === "sin-respuesta" ? "tipo-de-cambio" : "lectura";
  }
  return null;
}

/**
 * Revisa un borrador y calcula lo que saldría en la factura si se emitiera en `instante`.
 * El tipo de cambio es el del día de Costa Rica en que cae ese instante.
 */
export async function prepararEmision(
  supabase: Cliente,
  borrador: BorradorGuardado,
  instante: Date,
): Promise<Preparacion> {
  const calculo = calcularFactura(borrador.lineas);
  const montos = calculo.ok ? calculo : null;
  const cambio = await tipoDeCambioDelDia(supabase, instante);
  const tipoDeCambio = cambio.ok ? cambio.tipoDeCambio : null;

  const falta = queFalta(borrador, cambio);
  if (falta || !montos || !tipoDeCambio) {
    // Unas líneas que pasan la revisión siempre se pueden calcular.
    return { ok: false, falta: falta ?? "lineas", montos, tipoDeCambio };
  }
  return {
    ok: true,
    montos,
    tipoDeCambio,
    huella: huellaDe(borrador, tipoDeCambio),
  };
}

/**
 * Resume en un texto corto todo lo que decide la factura. Los montos no van porque salen
 * de las líneas; el día sí, porque es la fecha de emisión.
 */
function huellaDe(
  { emisor, cliente, lineas }: BorradorGuardado,
  { dia, venta, fuente }: TipoDeCambio,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify([emisor, cliente, lineas, dia, aTexto(venta), fuente]),
    )
    .digest("hex");
}

export type MotivoDeNoEmitir =
  | Falta
  | Exclude<VigenciaDeLaLlave, "vigente">
  | "no-existe"
  /** Lo guardado ya no es lo que mostraba la vista previa. */
  | "cambio"
  | "falla";

export type ResultadoDeEmision =
  { ok: true } | { ok: false; motivo: MotivoDeNoEmitir };

const DIGITOS_DEL_CODIGO = 8;

/** El código de seguridad de la clave: 8 dígitos al azar que nadie pueda adivinar. */
function codigoDeSeguridad(): string {
  return String(randomInt(10 ** DIGITOS_DEL_CODIGO)).padStart(
    DIGITOS_DEL_CODIGO,
    "0",
  );
}

// El monto pasa por un número de JavaScript solo al salir hacia la base. Es exacto: el
// módulo de montos no deja pasar más de las 15 cifras que un número guarda bien.
const paraLaBase = (monto: Monto) => Number(aTexto(monto));

// Códigos de Postgres con que `emitir_comprobante` dice que no.
const MOTIVO_POR_CODIGO: Readonly<Record<string, MotivoDeNoEmitir>> = {
  // no_data_found: se borró entre la lectura y la emisión.
  P0002: "no-existe",
  // check_violation: los montos ya no son los de las líneas, o el emisor quedó sin dirección.
  "23514": "cambio",
};

/** Reserva el número y congela la factura. La base no emite dos veces el mismo borrador. */
async function emitirEnLaBase(
  { id, emisor_id, lineas: guardadas }: BorradorGuardado,
  emision: Date,
  { lineas, resumen }: Montos,
  { venta }: TipoDeCambio,
): Promise<ResultadoDeEmision> {
  const { error } = await crearClienteDeServicio().rpc("emitir_comprobante", {
    p_comprobante_id: id,
    p_emisor_id: emisor_id,
    p_fecha_emision: emision.toISOString(),
    p_tipo_cambio: paraLaBase(venta),
    p_codigo_seguridad: codigoDeSeguridad(),
    p_lineas: lineas.map((linea, indice) => ({
      numero: guardadas[indice].numero,
      monto_total: aTexto(linea.montoTotal),
      sub_total: aTexto(linea.subTotal),
      tarifa: aTexto(linea.impuesto.tarifa),
      impuesto: aTexto(linea.impuesto.monto),
      monto_total_linea: aTexto(linea.montoTotalLinea),
    })),
    p_total_serv_exentos: paraLaBase(resumen.totalServExentos),
    p_total_exento: paraLaBase(resumen.totalExento),
    p_total_venta: paraLaBase(resumen.totalVenta),
    p_total_venta_neta: paraLaBase(resumen.totalVentaNeta),
    p_total_impuesto: paraLaBase(resumen.totalImpuesto),
    p_total_comprobante: paraLaBase(resumen.totalComprobante),
  });
  if (!error) {
    return { ok: true };
  }
  registrarError("No se pudo emitir el comprobante", {
    codigo: error.code,
    comprobante: id,
  });
  return { ok: false, motivo: MOTIVO_POR_CODIGO[error.code] ?? "falla" };
}

/**
 * Emite un borrador del emisor de la sesión. Todo sale de lo guardado: de la pantalla solo
 * llegan el `id` y la huella de lo que mostró. Emitir uno ya emitido no hace nada. Lo firma
 * y lo envía el trabajo `enviar`, que la base crea al emitirlo.
 */
export async function emitirBorrador(
  supabase: Cliente,
  id: string,
  huella: string,
): Promise<ResultadoDeEmision> {
  const lectura = await leerFactura(supabase, id);
  if (!lectura.ok) {
    return { ok: false, motivo: "falla" };
  }
  const { factura } = lectura;
  if (!factura) {
    return { ok: false, motivo: "no-existe" };
  }
  if (factura.estado !== "borrador") {
    return { ok: true };
  }

  try {
    // Un solo reloj: con dos, cerca de la medianoche el tipo de cambio y la fecha de
    // emisión saldrían de días distintos.
    const emision = new Date();
    const preparacion = await prepararEmision(supabase, factura, emision);
    if (!preparacion.ok) {
      return { ok: false, motivo: preparacion.falta };
    }
    if (preparacion.huella !== huella) {
      return { ok: false, motivo: "cambio" };
    }
    // Sin llave la factura quedaría emitida y sin XML: se mira antes de gastar el número.
    const llave = await vigenciaDeLaLlave(
      {
        id: factura.emisor_id,
        ambiente: factura.emisor.ambiente as Ambiente,
      },
      emision,
    );
    if (llave !== "vigente") {
      return { ok: false, motivo: llave };
    }
    const emitida = await emitirEnLaBase(
      factura,
      emision,
      preparacion.montos,
      preparacion.tipoDeCambio,
    );
    if (!emitida.ok) {
      return emitida;
    }
  } catch {
    // Lanzan si falta la llave de servicio o si la base no contesta.
    registrarError("No se pudo emitir el comprobante", {
      codigo: "sin-respuesta",
      comprobante: id,
    });
    return { ok: false, motivo: "falla" };
  }

  return { ok: true };
}

export type MotivoDeNoFirmar =
  Extract<ResultadoDeFirma, { ok: false }>["motivo"] | "falla";

export type ResultadoDeFirmar =
  { ok: true } | { ok: false; motivo: MotivoDeNoFirmar };

/**
 * Firma una factura emitida y guarda su XML. Repetirla no cambia el que ya está. No
 * comprueba de quién es: eso lo hace antes quien la llama.
 */
export async function firmarEmitida(id: string): Promise<ResultadoDeFirmar> {
  let motivo: MotivoDeNoFirmar = "falla";
  try {
    const resultado = await obtenerXmlFirmado(id);
    if (resultado.ok) {
      return { ok: true };
    }
    motivo = resultado.motivo;
  } catch {
    // La base o Storage no contestaron, o la llave guardada no se pudo descifrar.
  }
  registrarError("No se pudo firmar el comprobante", {
    codigo: motivo,
    comprobante: id,
  });
  return { ok: false, motivo };
}
