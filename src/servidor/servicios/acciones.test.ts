import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BusquedaEnCabys, CodigoCabys } from "@/hacienda/api-publica";

import { buscarCabys } from "./acciones";

// La acción le pasa a la API pública de Hacienda lo que escribe la persona, y
// Hacienda bloquea la IP diez minutos si se pasa el límite de solicitudes. Por eso
// solo busca, y solo para quien tiene sesión, un texto de 3 a 100 caracteres.

const dobles = vi.hoisted(() => ({
  clienteConSesion: vi.fn(),
  buscarEnCabys: vi.fn(),
}));

// Dobles de la sesión y de Hacienda: las pruebas no tocan la base ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
vi.mock("@/hacienda/api-publica", () => ({
  buscarEnCabys: dobles.buscarEnCabys,
}));

/** Un código CAByS inventado de 13 dígitos que empieza con `primerDigito`. */
function codigo(primerDigito: number, orden: number): CodigoCabys {
  return {
    codigo: `${primerDigito}${String(orden).padStart(12, "0")}`,
    descripcion: `Código ${primerDigito}-${orden}`,
  };
}

function hacienda(resultados: CodigoCabys[]) {
  dobles.buscarEnCabys.mockResolvedValue({ ok: true, resultados });
}

const SIN_RESULTADOS = { ok: true, resultados: [], total: 0 };

describe("buscarCabys", () => {
  beforeEach(() => {
    dobles.clienteConSesion.mockReset().mockResolvedValue({
      supabase: {},
      usuario: "usuario-de-prueba",
    });
    dobles.buscarEnCabys.mockReset();
    hacienda([codigo(8, 1)]);
  });

  it.each([
    ["2 caracteres", "ab"],
    ["2 caracteres entre espacios", "   ab   "],
    ["101 caracteres", "x".repeat(101)],
  ])(
    "con %s devuelve la lista vacía sin buscar en Hacienda",
    async (_caso, texto) => {
      expect(await buscarCabys(texto)).toEqual(SIN_RESULTADOS);
      expect(dobles.buscarEnCabys).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["3 caracteres", "abc", "abc"],
    ["100 caracteres", "x".repeat(100), "x".repeat(100)],
    ["100 caracteres entre espacios", ` ${"x".repeat(100)} `, "x".repeat(100)],
  ])(
    "con %s busca en Hacienda sin los espacios",
    async (_caso, texto, enviado) => {
      await buscarCabys(texto);

      expect(dobles.buscarEnCabys).toHaveBeenCalledExactlyOnceWith(enviado);
    },
  );

  // Los códigos de bienes no se pueden guardar en un servicio (decisión 0013).
  it("deja fuera los códigos de bienes, los que empiezan con 0 a 4", async () => {
    const porPrimerDigito = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((digito) =>
      codigo(digito, 1),
    );
    hacienda(porPrimerDigito);

    expect(await buscarCabys("software")).toEqual({
      ok: true,
      resultados: porPrimerDigito.slice(5),
      total: 5,
    });
  });

  it("devuelve los primeros 10 servicios y en el total cuenta todos", async () => {
    const servicios = Array.from({ length: 12 }, (_, orden) =>
      codigo(8, orden),
    );
    hacienda([codigo(4, 1), ...servicios, codigo(2, 1)]);

    expect(await buscarCabys("software")).toEqual({
      ok: true,
      resultados: servicios.slice(0, 10),
      total: 12,
    });
  });

  it("si Hacienda no contesta, devuelve esa respuesta", async () => {
    const sinRespuesta: BusquedaEnCabys = {
      ok: false,
      motivo: "sin-respuesta",
    };
    dobles.buscarEnCabys.mockResolvedValue(sinRespuesta);

    expect(await buscarCabys("software")).toEqual(sinRespuesta);
  });

  it("sin sesión manda a entrar y no busca en Hacienda", async () => {
    dobles.clienteConSesion.mockImplementation(async () => redirect("/entrar"));

    await expect(buscarCabys("software")).rejects.toThrow("NEXT_REDIRECT");
    expect(dobles.buscarEnCabys).not.toHaveBeenCalled();
  });
});
