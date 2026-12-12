// El tipo de cambio del día (decisión 0017): se consulta en Hacienda una vez, se guarda
// y desde ahí sale de la base.

import type { SupabaseClient } from "@supabase/supabase-js";

import { diaDeCostaRica } from "@/dominio/fechas";
import { aTexto, type Monto } from "@/dominio/montos";
import {
  leerTipoDeCambio,
  type FuenteDelTipoDeCambio,
  type TipoDeCambio,
} from "@/dominio/tipo-de-cambio";
import { consultarTipoDeCambio } from "@/hacienda/api-publica";

import { codigoDeLectura, registrarError } from "../registro";
import { crearClienteDeServicio } from "../supabase/servicio";
import type { Database } from "../supabase/tipos";

type Cliente = SupabaseClient<Database>;

export type ResultadoDelTipoDeCambio =
  | { ok: true; tipoDeCambio: TipoDeCambio }
  | {
      ok: false;
      /** Con `sin-respuesta`, la persona lo escribe a mano. */
      motivo: "sin-respuesta" | "error-de-lectura" | "fecha-invalida";
    };

// Un día y un emisor tienen una sola fila.
const UNO_POR_DIA = "fecha,emisor_id";

// El monto pasa por un número de JavaScript solo al salir hacia la base. Es exacto: el
// módulo de montos no deja pasar más de las 15 cifras que un número guarda bien.
const paraLaBase = (monto: Monto) => Number(aTexto(monto));

type Guardado = { ok: true; tipoDeCambio: TipoDeCambio | null } | { ok: false };

/** El guardado para ese día: el de Hacienda si está y, si no, el escrito a mano. */
async function leerGuardado(supabase: Cliente, dia: string): Promise<Guardado> {
  // Los montos se piden como texto para no pasar por un número de JavaScript.
  const { data, error, status } = await supabase
    .from("tipos_cambio")
    .select("fuente, venta::text, compra::text")
    .eq("fecha", dia);
  if (error) {
    registrarError("No se pudo leer el tipo de cambio", {
      codigo: codigoDeLectura(error, status),
    });
    return { ok: false };
  }

  const fila = data.find(({ fuente }) => fuente === "hacienda") ?? data[0];
  if (!fila) {
    return { ok: true, tipoDeCambio: null };
  }
  const venta = leerTipoDeCambio(fila.venta);
  const compra = fila.compra === null ? null : leerTipoDeCambio(fila.compra);
  // Las restricciones de la tabla no dejan guardar un valor que no se pueda leer.
  if (!venta.ok || compra?.ok === false) {
    registrarError("El tipo de cambio guardado no se puede leer");
    return { ok: false };
  }
  return {
    ok: true,
    tipoDeCambio: {
      dia,
      venta: venta.monto,
      compra: compra?.monto ?? null,
      fuente: fila.fuente as FuenteDelTipoDeCambio,
    },
  };
}

/**
 * El tipo de cambio del día de Costa Rica en que cae `instante`. Lo busca primero en la
 * base, con la sesión de la persona; si no hay ninguno, lo consulta en Hacienda y lo
 * guarda para todos. Quien emite pasa el mismo instante que usa como fecha de emisión:
 * con dos relojes, cerca de la medianoche saldrían dos días distintos.
 */
export async function tipoDeCambioDelDia(
  supabase: Cliente,
  instante: Date,
): Promise<ResultadoDelTipoDeCambio> {
  const hoy = diaDeCostaRica(instante);
  if (!hoy.ok) {
    return hoy;
  }
  const guardado = await leerGuardado(supabase, hoy.dia);
  if (!guardado.ok) {
    // Sin la base no se sabe si ya se consultó: no se gasta otra solicitud a Hacienda.
    return { ok: false, motivo: "error-de-lectura" };
  }
  if (guardado.tipoDeCambio) {
    return { ok: true, tipoDeCambio: guardado.tipoDeCambio };
  }

  const consulta = await consultarTipoDeCambio();
  if (!consulta.ok) {
    return consulta;
  }
  const { dia, venta, compra } = consulta;
  // Hacienda dice de qué día es. Si todavía no publicó el de hoy, guardar el de ayer
  // como si fuera el de hoy lo dejaría mal para todos durante el resto del día.
  if (dia !== hoy.dia) {
    registrarError("Hacienda devolvió el tipo de cambio de otro día", {
      codigo: "otro-dia",
    });
    return { ok: false, motivo: "sin-respuesta" };
  }

  // Lo guarda la llave de servicio porque vale para todos: una sesión no puede escribir
  // esta fila. Si dos consultas llegan a la vez, queda la primera.
  const { error } = await crearClienteDeServicio()
    .from("tipos_cambio")
    .upsert(
      {
        fecha: dia,
        emisor_id: null,
        fuente: "hacienda",
        venta: paraLaBase(venta),
        compra: paraLaBase(compra),
      },
      { onConflict: UNO_POR_DIA, ignoreDuplicates: true },
    );
  if (error) {
    // El valor sirve aunque no se haya guardado: la próxima vez se consulta de nuevo.
    registrarError("No se pudo guardar el tipo de cambio de Hacienda", {
      codigo: error.code,
    });
  }
  return { ok: true, tipoDeCambio: { dia, venta, compra, fuente: "hacienda" } };
}

/**
 * Guarda el tipo de cambio escrito a mano para un día, marcado como manual. La base le
 * pone el emisor de la sesión. Si esa persona ya había escrito uno, lo reemplaza.
 */
export async function guardarManual(
  supabase: Cliente,
  dia: string,
  venta: Monto,
): Promise<{ ok: true } | { ok: false; codigo: string }> {
  const { error } = await supabase
    .from("tipos_cambio")
    .upsert(
      { fecha: dia, fuente: "manual", venta: paraLaBase(venta) },
      { onConflict: UNO_POR_DIA },
    );
  return error ? { ok: false, codigo: error.code } : { ok: true };
}
