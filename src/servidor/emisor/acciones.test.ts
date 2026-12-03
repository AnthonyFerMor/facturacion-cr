import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ConsultaDeActividades } from "@/hacienda/api-publica";

import { buscarActividades } from "./acciones";

// La acción le pasa a la API pública de Hacienda lo que escribe la persona, y
// Hacienda bloquea la IP diez minutos si se pasa el límite de solicitudes. Por eso
// solo consulta, y solo a quien tiene sesión, un número con el formato de su tipo.

const dobles = vi.hoisted(() => ({
  clienteConSesion: vi.fn(),
  consultarActividades: vi.fn(),
}));

// Dobles de la sesión y de Hacienda: las pruebas no tocan la base ni la red.
vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
vi.mock("@/hacienda/api-publica", () => ({
  consultarActividades: dobles.consultarActividades,
}));

const RESPUESTA_DE_HACIENDA: ConsultaDeActividades = {
  ok: true,
  nombre: "MARIANA SOLIS VARGAS",
  actividades: [
    { codigo: "6201.0", descripcion: "Programación", principal: true },
  ],
};

describe("buscarActividades", () => {
  beforeEach(() => {
    dobles.clienteConSesion.mockReset().mockResolvedValue({
      supabase: {},
      usuario: "usuario-de-prueba",
    });
    dobles.consultarActividades
      .mockReset()
      .mockResolvedValue(RESPUESTA_DE_HACIENDA);
  });

  it.each([
    ["cédula física con 8 dígitos", "01", "12345678"],
    ["cédula física con cero al inicio", "01", "012345678"],
    ["cédula jurídica con 11 dígitos", "02", "12345678901"],
    ["un texto cualquiera", "01", "' OR 1=1 --"],
    ["un tipo que no existe", "09", "123456789"],
  ])(
    "con %s responde no inscrita sin consultar a Hacienda",
    async (_caso, tipo, numero) => {
      expect(await buscarActividades(tipo, numero)).toEqual({
        ok: false,
        motivo: "no-inscrita",
      });
      expect(dobles.consultarActividades).not.toHaveBeenCalled();
    },
  );

  it("con un número válido devuelve lo que contesta Hacienda", async () => {
    const consulta = await buscarActividades("01", "112345678");

    expect(dobles.consultarActividades).toHaveBeenCalledExactlyOnceWith(
      "112345678",
    );
    expect(consulta).toBe(RESPUESTA_DE_HACIENDA);
  });

  it("sin sesión manda a entrar y no consulta a Hacienda", async () => {
    dobles.clienteConSesion.mockImplementation(async () => redirect("/entrar"));

    await expect(buscarActividades("01", "112345678")).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    expect(dobles.consultarActividades).not.toHaveBeenCalled();
  });
});
