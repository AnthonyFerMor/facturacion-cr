import { beforeEach, describe, expect, it, vi } from "vitest";

import { vigenciaDeLaLlave } from "./vigencia";

// Emitir sin una llave vigente gasta un número y deja la factura sin XML. Esto lo mira
// antes, sin abrir la llave.

const dobles = vi.hoisted(() => ({ select: vi.fn(), maybeSingle: vi.fn() }));

vi.mock("../supabase/servicio", () => ({
  crearClienteDeServicio: () => ({
    from: () => ({ select: dobles.select }),
  }),
}));

const EMISOR = { id: "emisor-de-prueba", ambiente: "simulado" } as const;
const AHORA = new Date("2026-12-29T21:00:00Z");

describe("vigencia de la llave", () => {
  beforeEach(() => {
    const filtro = { eq: () => filtro, maybeSingle: dobles.maybeSingle };
    dobles.select.mockReset().mockReturnValue(filtro);
  });

  it.each([
    [
      "vence después",
      { certificado_vence_en: "2026-12-29T21:00:01+00:00" },
      "vigente",
    ],
    [
      "vence en ese instante",
      { certificado_vence_en: "2026-12-29T21:00:00+00:00" },
      "llave-vencida",
    ],
    [
      "venció antes",
      { certificado_vence_en: "2025-01-01T00:00:00+00:00" },
      "llave-vencida",
    ],
    ["no hay ninguna", null, "sin-llave"],
  ])("si %s, es «%s»", async (_caso, data, esperada) => {
    dobles.maybeSingle.mockResolvedValue({ data, error: null });

    expect(await vigenciaDeLaLlave(EMISOR, AHORA)).toBe(esperada);
    // Solo la fecha: ni la llave ni el PIN salen de la base.
    expect(dobles.select).toHaveBeenCalledWith("certificado_vence_en");
  });

  it("si la base falla, lanza un error sin el detalle", async () => {
    dobles.maybeSingle.mockResolvedValue({
      data: null,
      error: { code: "08006", message: "Detalle interno" },
    });

    await expect(vigenciaDeLaLlave(EMISOR, AHORA)).rejects.toThrow(
      "No se pudo leer la vigencia de la llave: 08006",
    );
  });
});
