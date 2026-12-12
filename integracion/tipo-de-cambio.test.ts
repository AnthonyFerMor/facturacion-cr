import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { aTexto, desdeTexto, type Monto } from "@/dominio/montos";
import { SUPABASE_LLAVE_PUBLICA, SUPABASE_URL } from "@/servidor/entorno";
import { crearClienteDeServicio } from "@/servidor/supabase/servicio";
import type { Database } from "@/servidor/supabase/tipos";
import {
  guardarManual,
  tipoDeCambioDelDia,
} from "@/servidor/tipo-de-cambio/tipo-de-cambio";

// El tipo de cambio contra Postgres de verdad, con la sesión de la persona del seed y
// Hacienda simulada: se consulta una vez, queda una sola fila y el manual no necesita
// decir de quién es.

const servicio = crearClienteDeServicio();
const PERSONA_DEL_SEED = "mariana@ejemplo.test";
const RUTA = "/indicadores/tc/dolar";
const MILISEGUNDOS_POR_DIA = 24 * 60 * 60 * 1000;
const DESDE = Date.UTC(2040, 0, 1);
const CUANTOS_DIAS = 20_000;

let sesion: SupabaseClient<Database>;
let instante: Date;
let dia: string;

/** Deja pasar las llamadas a la base y contesta las que van a Hacienda. */
function simularHacienda(responder: () => Response) {
  const consultas = vi.fn(responder);
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", async (...argumentos: Parameters<typeof fetch>) => {
    const [destino] = argumentos;
    const url = destino instanceof Request ? destino.url : String(destino);
    return url.endsWith(RUTA) ? consultas() : real(...argumentos);
  });
  return consultas;
}

const publicado = () =>
  Response.json({
    venta: { fecha: dia, valor: 445.67 },
    compra: { fecha: dia, valor: 439.93 },
  });

function monto(texto: string): Monto {
  const lectura = desdeTexto(texto);
  if (!lectura.ok) {
    throw new Error(lectura.motivo);
  }
  return lectura.monto;
}

async function leer() {
  const resultado = await tipoDeCambioDelDia(sesion, instante);
  if (!resultado.ok) {
    return resultado.motivo;
  }
  const { venta, fuente } = resultado.tipoDeCambio;
  return { venta: aTexto(venta), fuente };
}

async function filasDelDia() {
  const { data, error } = await servicio
    .from("tipos_cambio")
    .select("fuente, venta")
    .eq("fecha", dia);
  if (error) {
    throw new Error(error.message);
  }
  return data;
}

beforeAll(async () => {
  const { data, error } = await servicio.auth.admin.generateLink({
    type: "magiclink",
    email: PERSONA_DEL_SEED,
  });
  if (error) {
    throw new Error(error.message);
  }
  sesion = createClient<Database>(SUPABASE_URL, SUPABASE_LLAVE_PUBLICA, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const entrada = await sesion.auth.verifyOtp({
    type: "email",
    token_hash: data.properties.hashed_token,
  });
  if (entrada.error) {
    throw new Error(entrada.error.message);
  }
});

beforeEach(() => {
  // Nadie puede borrar ni cambiar el de Hacienda, tampoco esta prueba. Un día al azar
  // deja correrla otra vez sobre la misma base.
  const orden = Math.floor(Math.random() * CUANTOS_DIAS);
  const medianoche = DESDE + orden * MILISEGUNDOS_POR_DIA;
  dia = new Date(medianoche).toISOString().slice(0, "AAAA-MM-DD".length);
  // Las 11 de la noche de ese día en Costa Rica: en UTC ya es el siguiente.
  instante = new Date(medianoche + 29 * 60 * 60 * 1000);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("tipo de cambio del día", () => {
  it("se consulta en Hacienda una vez y después sale de la base", async () => {
    const consultas = simularHacienda(publicado);

    const esperado = { venta: "445.67000", fuente: "hacienda" };
    expect(await leer()).toEqual(esperado);
    expect(await leer()).toEqual(esperado);

    expect(consultas).toHaveBeenCalledTimes(1);
    expect(await filasDelDia()).toEqual([
      { fuente: "hacienda", venta: 445.67 },
    ]);
  });

  it("dos consultas a la vez dejan una sola fila", async () => {
    simularHacienda(publicado);

    await Promise.all([leer(), leer(), leer()]);

    expect(await filasDelDia()).toHaveLength(1);
  });

  it("con Hacienda caída vale el escrito a mano, marcado así", async () => {
    const consultas = simularHacienda(() =>
      Response.json({ code: 503 }, { status: 503 }),
    );
    expect(await leer()).toBe("sin-respuesta");
    expect(await filasDelDia()).toEqual([]);

    expect(await guardarManual(sesion, dia, monto("446.1"))).toEqual({
      ok: true,
    });
    expect(await leer()).toEqual({ venta: "446.10000", fuente: "manual" });

    // Volver a escribirlo lo corrige: sigue habiendo uno.
    expect(await guardarManual(sesion, dia, monto("446.2"))).toEqual({
      ok: true,
    });
    expect(await leer()).toEqual({ venta: "446.20000", fuente: "manual" });
    expect(await filasDelDia()).toHaveLength(1);
    expect(consultas).toHaveBeenCalledTimes(1);
  });
});
