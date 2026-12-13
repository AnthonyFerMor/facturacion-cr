import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { desdeTexto, type Monto } from "@/dominio/montos";

import type { Database } from "../supabase/tipos";
import { guardarManual, tipoDeCambioDelDia } from "./tipo-de-cambio";

// Hacienda bloquea la IP diez minutos si se pasa el límite, y en la nube la IP se
// comparte. Por eso importa cuándo se la consulta y cuándo no. Que la base guarde una
// sola fila por día lo prueba integracion/tipo-de-cambio.test.ts.

const dobles = vi.hoisted(() => ({
  consultar: vi.fn(),
  upsertDeServicio: vi.fn(),
}));

vi.mock("@/hacienda/api-publica", () => ({
  consultarTipoDeCambio: dobles.consultar,
}));
vi.mock("../supabase/servicio", () => ({
  crearClienteDeServicio: () => ({
    from: () => ({ upsert: dobles.upsertDeServicio }),
  }),
}));

const eq = vi.fn();
const upsert = vi.fn();
const supabase = {
  from: () => ({ select: () => ({ eq }), upsert }),
} as unknown as SupabaseClient<Database>;

const registro = vi.spyOn(console, "error").mockImplementation(() => {});

function monto(texto: string): Monto {
  const lectura = desdeTexto(texto);
  if (!lectura.ok) {
    throw new Error(lectura.motivo);
  }
  return lectura.monto;
}

const DIA = "2026-12-12";
const MEDIODIA = new Date("2026-12-12T18:00:00Z");
const DE_HACIENDA = {
  dia: DIA,
  venta: monto("445.67"),
  compra: monto("439.93"),
  fuente: "hacienda",
};
const FILA_DE_HACIENDA = {
  fuente: "hacienda",
  venta: "445.67000",
  compra: "439.93000",
};
const FILA_MANUAL = { fuente: "manual", venta: "446.10000", compra: null };

function haciendaContesta(dia: string) {
  dobles.consultar.mockResolvedValue({
    ok: true,
    dia,
    venta: DE_HACIENDA.venta,
    compra: DE_HACIENDA.compra,
  });
}

beforeEach(() => {
  registro.mockClear();
  dobles.consultar.mockReset();
  dobles.upsertDeServicio.mockReset().mockResolvedValue({ error: null });
  eq.mockReset().mockResolvedValue({ data: [], error: null, status: 200 });
  upsert.mockReset().mockResolvedValue({ error: null });
});
afterAll(() => {
  registro.mockRestore();
});

describe("tipoDeCambioDelDia", () => {
  it("si no hay ninguno lo consulta y lo guarda para todos", async () => {
    haciendaContesta(DIA);

    expect(await tipoDeCambioDelDia(supabase, MEDIODIA)).toEqual({
      ok: true,
      tipoDeCambio: DE_HACIENDA,
    });
    expect(dobles.upsertDeServicio).toHaveBeenCalledWith(
      {
        fecha: DIA,
        emisor_id: null,
        fuente: "hacienda",
        venta: 445.67,
        compra: 439.93,
      },
      { onConflict: "fecha,emisor_id", ignoreDuplicates: true },
    );
  });

  it("si ya está guardado no consulta a Hacienda", async () => {
    eq.mockResolvedValue({ data: [FILA_DE_HACIENDA], error: null });

    expect(await tipoDeCambioDelDia(supabase, MEDIODIA)).toEqual({
      ok: true,
      tipoDeCambio: DE_HACIENDA,
    });
    expect(dobles.consultar).not.toHaveBeenCalled();
  });

  // Entre las 6 de la tarde y la medianoche de Costa Rica, en UTC ya es el día siguiente.
  it.each([
    ["las 23:59", "2026-12-13T05:59:59Z", "2026-12-12"],
    ["la medianoche", "2026-12-13T06:00:00Z", "2026-12-13"],
  ])("a %s busca el día de Costa Rica", async (_caso, instante, dia) => {
    haciendaContesta(dia);

    const resultado = await tipoDeCambioDelDia(supabase, new Date(instante));

    expect(eq).toHaveBeenCalledWith("fecha", dia);
    expect(resultado.ok && resultado.tipoDeCambio.dia).toBe(dia);
  });

  it("si Hacienda contesta el de otro día no lo usa ni lo guarda", async () => {
    haciendaContesta("2026-12-11");

    expect(await tipoDeCambioDelDia(supabase, MEDIODIA)).toEqual({
      ok: false,
      motivo: "sin-respuesta",
    });
    expect(dobles.upsertDeServicio).not.toHaveBeenCalled();
    expect(registro).toHaveBeenCalledWith(expect.stringContaining("otro-dia"));
  });

  it("si Hacienda no responde lo dice y no guarda nada", async () => {
    dobles.consultar.mockResolvedValue({ ok: false, motivo: "sin-respuesta" });

    expect(await tipoDeCambioDelDia(supabase, MEDIODIA)).toEqual({
      ok: false,
      motivo: "sin-respuesta",
    });
    expect(dobles.upsertDeServicio).not.toHaveBeenCalled();
  });

  // Con Hacienda caída, volver a consultar haría esperar cinco segundos cada vez.
  it("con uno escrito a mano lo devuelve marcado y no consulta", async () => {
    eq.mockResolvedValue({ data: [FILA_MANUAL], error: null });

    expect(await tipoDeCambioDelDia(supabase, MEDIODIA)).toEqual({
      ok: true,
      tipoDeCambio: {
        dia: DIA,
        venta: monto("446.10"),
        compra: null,
        fuente: "manual",
      },
    });
    expect(dobles.consultar).not.toHaveBeenCalled();
  });

  it.each([
    ["primero", [FILA_DE_HACIENDA, FILA_MANUAL]],
    ["último", [FILA_MANUAL, FILA_DE_HACIENDA]],
  ])(
    "entre el manual y el de Hacienda usa el de Hacienda, aunque venga %s",
    async (_orden, data) => {
      eq.mockResolvedValue({ data, error: null });

      expect(await tipoDeCambioDelDia(supabase, MEDIODIA)).toEqual({
        ok: true,
        tipoDeCambio: DE_HACIENDA,
      });
    },
  );

  it("si la base no contesta no gasta una consulta a Hacienda", async () => {
    eq.mockResolvedValue({ data: null, error: { code: "" }, status: 0 });

    expect(await tipoDeCambioDelDia(supabase, MEDIODIA)).toEqual({
      ok: false,
      motivo: "error-de-lectura",
    });
    expect(dobles.consultar).not.toHaveBeenCalled();
    expect(registro).toHaveBeenCalledTimes(1);
  });

  it("si no se pudo guardar devuelve igual el de Hacienda y lo registra", async () => {
    haciendaContesta(DIA);
    dobles.upsertDeServicio.mockResolvedValue({ error: { code: "42501" } });

    expect(await tipoDeCambioDelDia(supabase, MEDIODIA)).toEqual({
      ok: true,
      tipoDeCambio: DE_HACIENDA,
    });
    expect(registro).toHaveBeenCalledWith(expect.stringContaining("42501"));
  });

  it("con una fecha inválida no llega a la base", async () => {
    expect(await tipoDeCambioDelDia(supabase, new Date(NaN))).toEqual({
      ok: false,
      motivo: "fecha-invalida",
    });
    expect(eq).not.toHaveBeenCalled();
  });
});

describe("guardarManual", () => {
  // La fila va sin emisor: la base pone el de la sesión.
  it("lo guarda como manual, sin compra ni emisor", async () => {
    expect(await guardarManual(supabase, DIA, monto("446.10"))).toEqual({
      ok: true,
    });
    expect(upsert).toHaveBeenCalledWith(
      { fecha: DIA, fuente: "manual", venta: 446.1 },
      { onConflict: "fecha,emisor_id" },
    );
    expect(dobles.upsertDeServicio).not.toHaveBeenCalled();
  });
});
