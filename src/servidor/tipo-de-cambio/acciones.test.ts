import { revalidatePath } from "next/cache";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { desdeTexto } from "@/dominio/montos";

import { guardarTipoDeCambioManual } from "./acciones";

// Lo que pasa cuando la persona escribe el tipo de cambio porque Hacienda no respondió.

const dobles = vi.hoisted(() => ({
  clienteConSesion: vi.fn(),
  guardarManual: vi.fn(),
}));

vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
vi.mock("./tipo-de-cambio", () => ({ guardarManual: dobles.guardarManual }));
// Fuera de una solicitud de Next, revalidatePath falla.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const registro = vi.spyOn(console, "error").mockImplementation(() => {});
const supabase = { de: "la sesión" };

function formulario(venta: string) {
  const datos = new FormData();
  datos.set("venta", venta);
  return datos;
}

beforeEach(() => {
  // Las 9 de la noche del 12 en Costa Rica; en UTC ya es 13.
  vi.useFakeTimers({ now: new Date("2026-12-13T03:00:00Z") });
  registro.mockClear();
  dobles.clienteConSesion.mockReset().mockResolvedValue({ supabase });
  dobles.guardarManual.mockReset().mockResolvedValue({ ok: true });
});
afterEach(() => {
  vi.useRealTimers();
});
afterAll(() => {
  registro.mockRestore();
});

describe("guardarTipoDeCambioManual", () => {
  it("guarda la venta en el día de Costa Rica, con la sesión de la persona", async () => {
    expect(await guardarTipoDeCambioManual({}, formulario("508,25"))).toEqual({
      guardado: { dia: "2026-12-12" },
    });

    const venta = desdeTexto("508.25");
    expect(dobles.guardarManual).toHaveBeenCalledWith(
      supabase,
      "2026-12-12",
      venta.ok && venta.monto,
    );
    // Sin esto, la vista previa de una factura seguiría pidiéndolo.
    expect(revalidatePath).toHaveBeenCalledWith("/facturas", "layout");
  });

  it.each(["0", "-508,25", ""])("con «%s» no guarda nada", async (venta) => {
    const estado = await guardarTipoDeCambioManual({}, formulario(venta));

    expect(estado.errores?.venta).toBeTruthy();
    expect(dobles.guardarManual).not.toHaveBeenCalled();
  });

  it("sin sesión no guarda nada", async () => {
    dobles.clienteConSesion.mockRejectedValue(new Error("NEXT_REDIRECT"));

    await expect(
      guardarTipoDeCambioManual({}, formulario("508,25")),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(dobles.guardarManual).not.toHaveBeenCalled();
  });

  it("a quien no tiene emisor le pide completarlo", async () => {
    dobles.guardarManual.mockResolvedValue({ ok: false, codigo: "42501" });

    expect(await guardarTipoDeCambioManual({}, formulario("508,25"))).toEqual({
      error: expect.stringContaining("complete los datos del emisor"),
    });
    expect(registro).not.toHaveBeenCalled();
  });

  it("si la base falla lo dice y lo registra", async () => {
    dobles.guardarManual.mockResolvedValue({ ok: false, codigo: "57014" });

    expect(await guardarTipoDeCambioManual({}, formulario("508,25"))).toEqual({
      error: expect.stringContaining("Intente de nuevo"),
    });
    expect(registro).toHaveBeenCalledWith(expect.stringContaining("57014"));
  });
});
