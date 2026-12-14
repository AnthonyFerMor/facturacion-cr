import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { armarConsecutivo } from "@/dominio/clave";
import {
  calcularLinea,
  calcularResumen,
  TARIFA_PROPUESTA,
} from "@/dominio/factura-de-exportacion";
import { aTexto, desdeTexto, type Monto } from "@/dominio/montos";
import { SUPABASE_LLAVE_PUBLICA, SUPABASE_URL } from "@/servidor/entorno";
import { crearClienteDeServicio } from "@/servidor/supabase/servicio";
import type { Database } from "@/servidor/supabase/tipos";

// emitir_comprobante contra Postgres de verdad y con muchas llamadas a la vez. pgTAP corre
// en una sola sesión y no puede probar que dos emisiones no se llevan el mismo número.
// Cada corrida crea su persona, su emisor y su cliente, y al final borra la cuenta.

const servicio = crearClienteDeServicio();
const EMISIONES = 20;
const SUCURSAL = "001";
const TERMINAL = "00001";
// 1,5 × 33,33333 da 49,999995. Con HALF_UP sube a 50, y la base tiene que redondear igual.
const CANTIDAD = "1.5";
const PRECIO = "33.33333";

let sesion: SupabaseClient<Database>;
let usuarioId: string;
let emisorId: string;
let clienteId: string;

/** El dato de una respuesta de Supabase, o el error si la hubo. */
function dato<T>(respuesta: {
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

/** Crea borradores de una línea con la sesión de la persona, no con la del servidor. */
async function crearBorradores(cantidad: number): Promise<string[]> {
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
  expect(error).toBeNull();
  return borradores.map(({ id }) => id);
}

/** Emite con los montos que calcula el dominio. */
function emitir(id: string, codigoDeSeguridad = "12345678") {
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
    p_fecha_emision: new Date().toISOString(),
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

async function ultimoNumero(): Promise<number> {
  const { data, error } = await servicio
    .from("consecutivos")
    .select("ultimo_numero")
    .eq("emisor_id", emisorId)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  return data?.ultimo_numero ?? 0;
}

/** Los consecutivos que siguen al número dado, armados por el dominio. */
function consecutivosDesde(anterior: number, cuantos: number): string[] {
  return Array.from({ length: cuantos }, (_, orden) => {
    const armado = armarConsecutivo({
      sucursal: SUCURSAL,
      terminal: TERMINAL,
      tipo: "09",
      numero: anterior + orden + 1,
    });
    if (!armado.ok) {
      throw new Error(armado.motivo);
    }
    return armado.consecutivo;
  });
}

beforeAll(async () => {
  const marca = Date.now();
  const enlace = await servicio.auth.admin.generateLink({
    type: "magiclink",
    email: `emision-${marca}@ejemplo.test`,
  });
  if (enlace.error) {
    throw new Error(enlace.error.message);
  }
  usuarioId = enlace.data.user.id;
  sesion = createClient<Database>(SUPABASE_URL, SUPABASE_LLAVE_PUBLICA, {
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
        actividad_economica: "6201.0",
        sucursal: SUCURSAL,
        terminal: TERMINAL,
      })
      .select("id")
      .single(),
  );
  emisorId = emisor.id;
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
  clienteId = cliente.id;
});

afterAll(async () => {
  const { error } = await servicio.auth.admin.deleteUser(usuarioId);
  expect(error).toBeNull();
});

describe("veinte emisiones a la vez", () => {
  it("toman veinte números seguidos, sin repetir ninguno ni dejar huecos", async () => {
    const ids = await crearBorradores(EMISIONES);
    const anterior = await ultimoNumero();

    const respuestas = await Promise.all(ids.map((id) => emitir(id)));

    expect(
      respuestas.map((respuesta) => dato(respuesta).consecutivo).sort(),
    ).toEqual(consecutivosDesde(anterior, EMISIONES));
  });

  // Las que fallan ya habían reservado un número: el código de seguridad se revisa al
  // guardar el comprobante. Si ese número no volviera atrás, quedaría un hueco.
  it("las que fallan en el medio no dejan huecos", async () => {
    const ids = await crearBorradores(EMISIONES);
    const anterior = await ultimoNumero();
    const falla = (orden: number) => orden % 4 === 0;

    const respuestas = await Promise.all(
      ids.map((id, orden) => emitir(id, falla(orden) ? "corto" : undefined)),
    );

    const fallidas = respuestas.filter((_, orden) => falla(orden));
    expect(fallidas.map(({ error }) => error?.code)).toEqual(
      fallidas.map(() => "23514"),
    );
    const emitidas = respuestas.filter((_, orden) => !falla(orden));
    expect(
      emitidas.map((respuesta) => dato(respuesta).consecutivo).sort(),
    ).toEqual(consecutivosDesde(anterior, emitidas.length));
  });
});

describe("el mismo borrador emitido diez veces a la vez", () => {
  it("sale una sola vez y todas las llamadas devuelven el mismo", async () => {
    const [id] = await crearBorradores(1);
    const anterior = await ultimoNumero();

    const respuestas = await Promise.all(
      Array.from({ length: 10 }, () => emitir(id)),
    );

    const [consecutivo] = consecutivosDesde(anterior, 1);
    for (const respuesta of respuestas) {
      expect(dato(respuesta)).toMatchObject({ id, consecutivo });
    }
    expect(await ultimoNumero()).toBe(anterior + 1);
  });
});
