import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  borrarBorrador,
  emitirFactura,
  firmarFactura,
  guardarBorrador,
  reintentarFactura,
} from "./acciones";

// Una acción se puede llamar sin pasar por la pantalla. Lo que la pantalla no ofrece,
// como cambiar una factura emitida o firmar la de otro emisor, la acción lo rechaza.

const dobles = vi.hoisted(() => ({
  clienteConSesion: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  eq: vi.fn(),
  borradas: vi.fn(),
  emitirBorrador: vi.fn(),
  firmarEmitida: vi.fn(),
  leerFactura: vi.fn(),
  procesarAlTerminar: vi.fn(),
  reintentarComprobante: vi.fn(),
}));

vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
vi.mock("./emision", () => ({
  emitirBorrador: dobles.emitirBorrador,
  firmarEmitida: dobles.firmarEmitida,
}));
vi.mock("./factura", () => ({ leerFactura: dobles.leerFactura }));
vi.mock("./reintentar", () => ({
  reintentarComprobante: dobles.reintentarComprobante,
}));
vi.mock("../trabajos/procesar-cola", () => ({
  procesarAlTerminar: dobles.procesarAlTerminar,
}));
// Fuera de una solicitud de Next, revalidatePath falla.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// redirect sigue cortando la acción con su error; el doble anota a dónde manda.
vi.mock(import("next/navigation"), async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, redirect: vi.fn(original.redirect) };
});

const ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const CLIENTE = "bbbbbbbb-0000-4000-8000-000000000001";
const SUPABASE = { rpc: dobles.rpc, from: dobles.from };

function formulario(cambios: Record<string, string> = {}) {
  const datos = new FormData();
  const campos = {
    cliente_id: CLIENTE,
    codigo_tarifa: "10",
    linea: "1",
    "codigo_cabys-1": "8314300000000",
    "detalle-1": "Desarrollo de software",
    "unidad_medida-1": "h",
    "cantidad-1": "1,5",
    "precio_unitario-1": "45,50",
    ...cambios,
  };
  for (const [nombre, valor] of Object.entries(campos)) {
    datos.append(nombre, valor);
  }
  return datos;
}

const guardar = (
  id: string | null = null,
  cambios?: Record<string, string>,
  estado: Parameters<typeof guardarBorrador>[1] = {},
) => guardarBorrador(id, estado, formulario(cambios));

/** Lo que contesta la acción cuando guardó y la persona sigue en el formulario. */
const GUARDADO = {
  guardado: {
    id: ID,
    instante: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
  },
};

let registro: ReturnType<typeof vi.spyOn>;
const registrados = () =>
  registro.mock.calls.map(([linea]: unknown[]) => JSON.parse(String(linea)));

beforeEach(() => {
  vi.clearAllMocks();
  registro = vi.spyOn(console, "error").mockImplementation(() => {});
  dobles.clienteConSesion.mockResolvedValue({ supabase: SUPABASE });
  dobles.rpc.mockResolvedValue({ data: ID, error: null });
  dobles.borradas.mockResolvedValue({ data: [{ id: ID }], error: null });
  dobles.eq.mockReturnValue({ select: dobles.borradas });
  dobles.from.mockReturnValue({ delete: () => ({ eq: dobles.eq }) });
});

afterEach(() => registro.mockRestore());

describe("guardar un borrador", () => {
  it("manda el cliente y todas las líneas en una sola llamada", async () => {
    expect(await guardar()).toEqual(GUARDADO);

    expect(dobles.rpc).toHaveBeenCalledExactlyOnceWith("guardar_borrador", {
      p_cliente_id: CLIENTE,
      p_lineas: [
        {
          codigo_cabys: "8314300000000",
          detalle: "Desarrollo de software",
          unidad_medida: "h",
          cantidad: "1.5",
          precio_unitario: "45.50",
          codigo_tarifa: "10",
        },
      ],
      p_comprobante_id: undefined,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/facturas", "layout");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("con un id reemplaza ese borrador", async () => {
    await guardar(ID);

    expect(dobles.rpc.mock.lastCall?.[1]).toMatchObject({
      p_comprobante_id: ID,
    });
  });

  // «Guardar borrador» no saca de la pantalla. Si la acción no recordara cuál guardó, cada
  // clic en una factura nueva dejaría otro borrador en la lista.
  it("una factura nueva guardada dos veces es un solo borrador", async () => {
    const estado = await guardar();
    await guardar(null, {}, estado);

    expect(dobles.rpc.mock.lastCall?.[1]).toMatchObject({
      p_comprobante_id: ID,
    });
  });

  it("una falla no olvida el borrador ya guardado", async () => {
    const estado = await guardar();
    dobles.rpc.mockResolvedValueOnce({ data: null, error: { code: "08006" } });

    const conFalla = await guardar(null, {}, estado);
    expect(conFalla).toEqual({
      error: "No se pudo guardar el borrador. Intente de nuevo en un momento.",
      guardado: estado.guardado,
    });

    const conError = await guardar(null, { "cantidad-1": "" }, conFalla);
    expect(conError).toMatchObject({ guardado: estado.guardado });

    await guardar(null, {}, conError);
    expect(dobles.rpc.mock.lastCall?.[1]).toMatchObject({
      p_comprobante_id: ID,
    });
  });

  // Con «push», «Atrás» volvería al formulario de una factura nueva ya guardada, y
  // guardarlo otra vez dejaría dos borradores.
  it("«Revisar y emitir» guarda y lleva a la vista previa en lugar del formulario", async () => {
    await expect(guardar(null, { siguiente: "revisar" })).rejects.toThrow(
      "NEXT_REDIRECT",
    );

    expect(dobles.rpc).toHaveBeenCalledTimes(1);
    expect(revalidatePath).toHaveBeenCalledWith("/facturas", "layout");
    expect(redirect).toHaveBeenCalledExactlyOnceWith(
      `/facturas/${ID}`,
      RedirectType.replace,
    );
  });

  it("con un dato que no sirve, devuelve el error y no llega a la base", async () => {
    expect(await guardar(null, { "cantidad-1": "0" })).toEqual({
      errores: { "cantidad-1": "La cantidad tiene que ser mayor que cero" },
    });
    expect(dobles.clienteConSesion).not.toHaveBeenCalled();
  });

  it.each([
    [
      "42501",
      { error: "Antes de guardar una factura, complete los datos del emisor." },
    ],
    [
      "23503",
      { errores: { cliente_id: "Ese cliente ya no existe. Elija otro" } },
    ],
    ["23001", { error: "Esa factura ya se emitió y no se puede cambiar." }],
  ])("si la base contesta %s, dice por qué", async (code, estado) => {
    dobles.rpc.mockResolvedValue({ data: null, error: { code } });

    expect(await guardar(ID)).toEqual(estado);
    expect(redirect).not.toHaveBeenCalled();
    expect(registrados()).toEqual([]);
  });

  it("si la base falla, lo registra sin el detalle y pide intentar de nuevo", async () => {
    dobles.rpc.mockResolvedValue({
      data: null,
      error: { code: "08006", message: "Detalle interno" },
    });

    expect(await guardar()).toEqual({
      error: "No se pudo guardar el borrador. Intente de nuevo en un momento.",
    });
    expect(registrados()).toEqual([
      {
        nivel: "error",
        mensaje: "No se pudo guardar el borrador",
        codigo: "08006",
      },
    ]);
  });

  it("si el borrador ya no existe, lo dice", async () => {
    dobles.rpc.mockResolvedValue({ data: null, error: null });
    const estado = {
      error: "Ese borrador ya no existe. Vuelva a la lista de facturas.",
    };

    expect(await guardar(ID)).toEqual(estado);

    dobles.rpc.mockClear();
    expect(await guardar("no-es-un-id")).toEqual(estado);
    expect(dobles.rpc).not.toHaveBeenCalled();
  });
});

describe("borrar un borrador", () => {
  it("lo borra y vuelve a la lista", async () => {
    await expect(borrarBorrador(ID)).rejects.toThrow("NEXT_REDIRECT");

    expect(dobles.from).toHaveBeenCalledWith("comprobantes");
    expect(dobles.eq).toHaveBeenCalledWith("id", ID);
    expect(revalidatePath).toHaveBeenCalledWith("/facturas", "layout");
    expect(redirect).toHaveBeenCalledExactlyOnceWith(
      "/facturas",
      RedirectType.replace,
    );
  });

  it.each([
    [
      "ya se emitió",
      { data: null, error: { code: "23001" } },
      "Esa factura ya se emitió y no se puede borrar.",
    ],
    [
      "ya no existe",
      { data: [], error: null },
      "Ese borrador ya no existe. Vuelva a la lista de facturas.",
    ],
    [
      "la base falla",
      { data: null, error: { code: "08006" } },
      "No se pudo borrar el borrador. Intente de nuevo en un momento.",
    ],
  ])(
    "si %s, lo dice y no se va de la pantalla",
    async (_caso, respuesta, error) => {
      dobles.borradas.mockResolvedValue(respuesta);

      expect(await borrarBorrador(ID)).toEqual({ error });
      expect(redirect).not.toHaveBeenCalled();
    },
  );

  it("con un id que no es un UUID no le pregunta a la base", async () => {
    expect(await borrarBorrador("no-es-un-id")).toMatchObject({
      error: expect.any(String),
    });
    expect(dobles.from).not.toHaveBeenCalled();
  });
});

describe("emitir una factura", () => {
  it("emite con la sesión de la persona y refresca la pantalla", async () => {
    dobles.emitirBorrador.mockResolvedValue({ ok: true });

    expect(await emitirFactura(ID, "huella")).toEqual({});
    expect(dobles.emitirBorrador).toHaveBeenCalledExactlyOnceWith(
      SUPABASE,
      ID,
      "huella",
    );
    expect(revalidatePath).toHaveBeenCalledWith("/facturas", "layout");
    // Sin esto, la factura espera sin firmar ni enviar al minuto siguiente de pg_cron.
    expect(dobles.procesarAlTerminar).toHaveBeenCalledTimes(1);
  });

  // Lo que se arregla en otra pantalla lleva su enlace.
  it.each([
    ["direccion", "Al emisor le falta la dirección.", "/emisor"],
    [
      "sin-llave",
      "Falta la llave con que se firma la factura. Cárguela antes de emitir.",
      "/credenciales",
    ],
    [
      "llave-vencida",
      "El certificado de su llave está vencido. Cargue una llave vigente antes de emitir.",
      "/credenciales",
    ],
  ])(
    "con «%s» dice qué falta y dónde se completa",
    async (motivo, error, href) => {
      dobles.emitirBorrador.mockResolvedValue({ ok: false, motivo });

      expect(await emitirFactura(ID, "huella")).toMatchObject({
        error,
        enlace: { href },
      });
    },
  );

  // Sin refrescar, la pantalla seguiría mostrando lo viejo y nunca se podría emitir.
  it("si algo cambió, pide revisarla y refresca la pantalla", async () => {
    dobles.emitirBorrador.mockResolvedValue({ ok: false, motivo: "cambio" });

    expect(await emitirFactura(ID, "huella")).toEqual({
      error:
        "Algo cambió desde que abrió esta pantalla. Esta es la factura como saldría ahora: revísela y vuelva a emitir.",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/facturas", "layout");
    expect(dobles.procesarAlTerminar).not.toHaveBeenCalled();
  });

  it("con un id que no es un UUID no intenta emitir", async () => {
    expect(await emitirFactura("no-es-un-id", "huella")).toEqual({
      error: "Ese borrador ya no existe. Vuelva a la lista de facturas.",
    });
    expect(dobles.emitirBorrador).not.toHaveBeenCalled();
  });
});

// `firmarEmitida` usa la llave de servicio y no comprueba de quién es la factura: si la
// acción no lo hace, cualquiera con sesión podría firmar la de otro emisor.
describe("firmar una factura emitida", () => {
  const lectura = (factura: unknown) =>
    dobles.leerFactura.mockResolvedValue({ ok: true, factura });

  it("la firma si es de quien la pide", async () => {
    lectura({ id: ID, estado: "en_cola" });
    dobles.firmarEmitida.mockResolvedValue({ ok: true });

    expect(await firmarFactura(ID)).toEqual({});
    expect(dobles.leerFactura).toHaveBeenCalledWith(SUPABASE, ID);
    expect(dobles.firmarEmitida).toHaveBeenCalledExactlyOnceWith(ID);
  });

  it.each([
    ["es de otro emisor", null],
    ["sigue en borrador", { id: ID, estado: "borrador" }],
  ])("no firma si %s", async (_caso, factura) => {
    lectura(factura);

    expect(await firmarFactura(ID)).toEqual({
      error: "Esa factura no existe o todavía no se emitió.",
    });
    expect(dobles.firmarEmitida).not.toHaveBeenCalled();
  });

  it("no firma si no se pudo leer", async () => {
    dobles.leerFactura.mockResolvedValue({ ok: false });

    expect(await firmarFactura(ID)).toMatchObject({
      error: expect.any(String),
    });
    expect(await firmarFactura("no-es-un-id")).toMatchObject({
      error: expect.any(String),
    });
    expect(dobles.firmarEmitida).not.toHaveBeenCalled();
  });

  it("si la llave ya no sirve, manda a cargar otra", async () => {
    lectura({ id: ID, estado: "en_cola" });
    dobles.firmarEmitida.mockResolvedValue({
      ok: false,
      motivo: "llave-invalida",
    });

    expect(await firmarFactura(ID)).toMatchObject({
      error: "Su llave ya no sirve para firmar. Cargue una llave vigente.",
      enlace: { href: "/credenciales" },
    });
  });
});

// `reintentarComprobante` usa la llave de servicio: el emisor tiene que salir de una
// lectura hecha con la sesión.
describe("reintentar una factura en error", () => {
  const FACTURA = { id: ID, estado: "error", emisor_id: "el emisor" };
  const lectura = (factura: unknown) =>
    dobles.leerFactura.mockResolvedValue({ ok: true, factura });

  it("la devuelve a la cola de su emisor y la procesa enseguida", async () => {
    lectura(FACTURA);
    dobles.reintentarComprobante.mockResolvedValue(true);

    expect(await reintentarFactura(ID)).toEqual({});
    expect(dobles.reintentarComprobante).toHaveBeenCalledExactlyOnceWith(
      "el emisor",
      ID,
    );
    expect(dobles.procesarAlTerminar).toHaveBeenCalledOnce();
  });

  it("si es de otro emisor, no la toca", async () => {
    lectura(null);

    expect(await reintentarFactura(ID)).toMatchObject({
      error: expect.any(String),
    });
    expect(dobles.reintentarComprobante).not.toHaveBeenCalled();
  });

  it("si falla, lo dice sin detalles del servidor", async () => {
    lectura(FACTURA);
    dobles.reintentarComprobante.mockRejectedValue(new Error("secreto"));

    const respuesta = await reintentarFactura(ID);
    expect(respuesta.error).toContain("No se pudo reintentar");
    expect(JSON.stringify([respuesta, registrados()])).not.toContain("secreto");
    expect(dobles.procesarAlTerminar).not.toHaveBeenCalled();
  });
});
