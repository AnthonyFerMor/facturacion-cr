// Lo que comparten las pruebas que emiten: una persona con su emisor y su cliente, y la
// emisión de un borrador con los montos que calcula el dominio. Lo usan las de integración,
// con Vitest, y un recorrido de Playwright, así que no importa nada de ninguno de los dos.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import {
  calcularLinea,
  calcularResumen,
  TARIFA_PROPUESTA,
} from "@/dominio/factura-de-exportacion";
import { aTexto, desdeTexto, type Monto } from "@/dominio/montos";
import { SUPABASE_LLAVE_PUBLICA, SUPABASE_URL } from "@/servidor/entorno";
import { crearClienteDeServicio } from "@/servidor/supabase/servicio";
import type { Database } from "@/servidor/supabase/tipos";

export const SUCURSAL = "001";
export const TERMINAL = "00001";
// 1,5 × 33,33333 da 49,999995. Con HALF_UP sube a 50, y la base tiene que redondear igual.
const CANTIDAD = "1.5";
const PRECIO = "33.33333";

const servicio = crearClienteDeServicio();

export type Persona = {
  usuarioId: string;
  emisorId: string;
  clienteId: string;
  /** Un cliente de Supabase con su sesión, que pasa por RLS. */
  sesion: SupabaseClient<Database>;
};

/** El dato de una respuesta de Supabase, o el error si la hubo. */
export function dato<T>(respuesta: {
  data: T;
  error: { message: string } | null;
}): NonNullable<T> {
  if (respuesta.error || !respuesta.data) {
    throw new Error(respuesta.error?.message ?? "La respuesta vino vacía.");
  }
  return respuesta.data;
}

function monto(texto: string): Monto {
  const lectura = desdeTexto(texto);
  if (!lectura.ok) {
    throw new Error(lectura.motivo);
  }
  return lectura.monto;
}

/** Crea una cuenta con su emisor y un cliente. Quien la crea la borra al terminar. */
export async function crearPersona(): Promise<Persona> {
  const marca = Date.now();
  const enlace = await servicio.auth.admin.generateLink({
    type: "magiclink",
    email: `emision-${marca}@ejemplo.test`,
  });
  if (enlace.error) {
    throw new Error(enlace.error.message);
  }
  const usuarioId = enlace.data.user.id;
  const sesion = createClient<Database>(SUPABASE_URL, SUPABASE_LLAVE_PUBLICA, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const entrada = await sesion.auth.verifyOtp({
    type: "email",
    token_hash: enlace.data.properties.hashed_token,
  });
  if (entrada.error) {
    throw new Error(entrada.error.message);
  }

  const emisor = dato(
    await sesion
      .from("emisores")
      .insert({
        usuario_id: usuarioId,
        // Cédula jurídica inventada, con la hora adentro: la identificación es única.
        tipo_identificacion: "02",
        numero_identificacion: `3${String(marca).slice(-9)}`,
        nombre: "Emisor de Prueba",
        correo: "emisor@ejemplo.test",
        codigo_postal: "10101",
        otras_senas: "Dirección inventada",
        actividad_economica: "6201.0",
        sucursal: SUCURSAL,
        terminal: TERMINAL,
      })
      .select("id")
      .single(),
  );
  const cliente = dato(
    await sesion
      .from("clientes")
      .insert({
        numero_identificacion: "US000000099",
        nombre: "Cliente de Prueba LLC",
        correo: "cliente@ejemplo.test",
      })
      .select("id")
      .single(),
  );
  return { usuarioId, emisorId: emisor.id, clienteId: cliente.id, sesion };
}

/** Crea borradores de una línea con la sesión de la persona, no con la del servidor. */
export async function crearBorradores(
  { sesion, clienteId }: Persona,
  cantidad: number,
): Promise<string[]> {
  const borradores = dato(
    await sesion
      .from("comprobantes")
      .insert(
        Array.from({ length: cantidad }, () => ({ cliente_id: clienteId })),
      )
      .select("id"),
  );
  const { error } = await sesion.from("lineas_comprobante").insert(
    borradores.map(({ id }) => ({
      comprobante_id: id,
      numero: 1,
      codigo_cabys: "8314300000000",
      detalle: "Desarrollo de software",
      unidad_medida: "h",
      cantidad: Number(CANTIDAD),
      precio_unitario: Number(PRECIO),
    })),
  );
  if (error) {
    throw new Error(error.message);
  }
  return borradores.map(({ id }) => id);
}

/** Emite con los montos que calcula el dominio. */
export function emitir(
  { emisorId }: Persona,
  id: string,
  {
    codigoDeSeguridad = "12345678",
    emision = new Date(),
  }: { codigoDeSeguridad?: string; emision?: Date } = {},
) {
  const calculo = calcularLinea({
    cantidad: monto(CANTIDAD),
    precioUnitario: monto(PRECIO),
    codigoTarifa: TARIFA_PROPUESTA,
  });
  if (!calculo.ok) {
    throw new Error(calculo.motivo);
  }
  const { linea } = calculo;
  const total = calcularResumen([linea]);
  if (!total.ok) {
    throw new Error(total.motivo);
  }
  const { resumen } = total;
  const numero = (valor: Monto) => Number(aTexto(valor));
  return servicio.rpc("emitir_comprobante", {
    p_comprobante_id: id,
    p_emisor_id: emisorId,
    p_fecha_emision: emision.toISOString(),
    p_tipo_cambio: 445.67,
    p_codigo_seguridad: codigoDeSeguridad,
    p_lineas: [
      {
        numero: 1,
        monto_total: aTexto(linea.montoTotal),
        sub_total: aTexto(linea.subTotal),
        tarifa: aTexto(linea.impuesto.tarifa),
        impuesto: aTexto(linea.impuesto.monto),
        monto_total_linea: aTexto(linea.montoTotalLinea),
      },
    ],
    p_total_serv_exentos: numero(resumen.totalServExentos),
    p_total_exento: numero(resumen.totalExento),
    p_total_venta: numero(resumen.totalVenta),
    p_total_venta_neta: numero(resumen.totalVentaNeta),
    p_total_impuesto: numero(resumen.totalImpuesto),
    p_total_comprobante: numero(resumen.totalComprobante),
  });
}

/** Pasa una factura a `aceptado`, como lo haría la respuesta de Hacienda. */
export async function aceptar(id: string): Promise<void> {
  for (const estado of ["enviado", "aceptado"]) {
    const { error } = await servicio
      .from("comprobantes")
      .update({ estado })
      .eq("id", id);
    if (error) {
      throw new Error(error.message);
    }
  }
}

/** Anula una factura aceptada con su nota de crédito. */
export function anular(
  { emisorId }: Persona,
  facturaId: string,
  {
    codigoDeSeguridad = "87654321",
    emision = new Date(),
  }: { codigoDeSeguridad?: string; emision?: Date } = {},
) {
  return servicio.rpc("emitir_nota_de_credito", {
    p_factura_id: facturaId,
    p_emisor_id: emisorId,
    p_fecha_emision: emision.toISOString(),
    p_codigo_seguridad: codigoDeSeguridad,
  });
}
