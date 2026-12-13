import { randomUUID } from "node:crypto";

import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { type Firmante, firmarFactura } from "@/hacienda/apoyo-de-pruebas";
import { crearPasarelaSimulada } from "@/hacienda/pasarela-simulada";
import { crearRecepcionesSimuladas } from "@/servidor/hacienda/recepciones-simuladas";
import { crearClienteDeServicio } from "@/servidor/supabase/servicio";

import { generarLlaveDePrueba } from "../scripts/generar-llave.mjs";

// El simulador contra Postgres de verdad. Enviar y consultar corren en trabajos
// distintos: cada llamada usa una pasarela nueva, como si fuera otro proceso.
// Usa el emisor del seed y cada prueba envía una factura con su propia clave.

const IDENTIFICACION_DEL_SEED = "100000042";
let emisorId: string;
let firmante: Firmante;

const otroProceso = (emisor = emisorId) =>
  crearPasarelaSimulada(
    crearRecepcionesSimuladas(crearClienteDeServicio(), emisor),
  );

beforeAll(async () => {
  const { data, error } = await crearClienteDeServicio()
    .from("emisores")
    .select("id")
    .eq("numero_identificacion", IDENTIFICACION_DEL_SEED)
    .single();
  if (error) {
    throw new Error(error.message);
  }
  emisorId = data.id;
  firmante = {
    tipo: "01",
    numero: IDENTIFICACION_DEL_SEED,
    actividad: "620100",
    llave: generarLlaveDePrueba({ pin: "4821" }),
    pin: "4821",
  };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

it("lo que recibe un proceso lo encuentra otro, con su respuesta", async () => {
  const comprobante = await firmarFactura(firmante);
  const { clave } = comprobante;

  expect(await otroProceso().enviar(comprobante)).toEqual({ ok: true });
  expect(await otroProceso().consultar(clave)).toEqual({
    ok: true,
    estado: "recibido",
  });

  vi.setSystemTime(Date.now() + 8_000);
  expect(await otroProceso().consultar(clave)).toEqual({
    ok: true,
    estado: "aceptado",
    respuestaXml: expect.stringContaining("Persona Núñez de Ejemplo"),
  });
});

it("de dos envíos a la vez, uno se recibe y el otro es un duplicado", async () => {
  const comprobante = await firmarFactura(firmante);

  const resultados = await Promise.all([
    otroProceso().enviar(comprobante),
    otroProceso().enviar(comprobante),
  ]);

  expect(resultados).toContainEqual({ ok: true });
  expect(resultados).toContainEqual({
    ok: false,
    motivo: "envio-rechazado",
    codigo: 400,
    detalle: `El comprobante con la Clave [${comprobante.clave}] ya fue recibido.`,
  });
});

it("un emisor no encuentra el comprobante de otro", async () => {
  const comprobante = await firmarFactura(firmante);
  await otroProceso().enviar(comprobante);

  expect(await otroProceso(randomUUID()).consultar(comprobante.clave)).toEqual({
    ok: false,
    motivo: "no-encontrado",
  });
});

// Si una falla de la base pasara por un duplicado, el trabajo no se repetiría.
it("una falla de la base se lanza", async () => {
  const comprobante = await firmarFactura(firmante);

  await expect(otroProceso(randomUUID()).enviar(comprobante)).rejects.toThrow(
    "No se pudo guardar la recepción simulada",
  );
});
