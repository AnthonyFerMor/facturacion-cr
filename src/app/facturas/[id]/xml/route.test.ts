import { redirect } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";

// El archivo se lee con la llave de servicio, que no pasa por RLS. Si la ruta no comprueba
// antes de quién es la factura, cualquiera con sesión baja la de otro emisor.

const ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const CLAVE = "50629122600010000004200100001090000000007143298765";
const XML = '<?xml version="1.0" encoding="utf-8"?><FacturaElectronica/>';

const dobles = vi.hoisted(() => ({
  clienteConSesion: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
  obtenerXmlFirmado: vi.fn(),
}));

vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
vi.mock("@/servidor/comprobantes/xml-firmado", () => ({
  obtenerXmlFirmado: dobles.obtenerXmlFirmado,
}));

const pedir = (id = ID) =>
  GET(new Request(`http://localhost/facturas/${id}/xml`), {
    params: Promise.resolve({ id }),
  });

let registro: ReturnType<typeof vi.spyOn>;
const registrados = () =>
  registro.mock.calls.map(([linea]: unknown[]) => JSON.parse(String(linea)));

beforeEach(() => {
  vi.clearAllMocks();
  registro = vi.spyOn(console, "error").mockImplementation(() => {});
  dobles.eq.mockReturnValue({ maybeSingle: dobles.maybeSingle });
  dobles.clienteConSesion.mockResolvedValue({
    supabase: { from: () => ({ select: () => ({ eq: dobles.eq }) }) },
  });
  dobles.maybeSingle.mockResolvedValue({ data: { clave: CLAVE }, error: null });
  dobles.obtenerXmlFirmado.mockResolvedValue({
    ok: true,
    firmado: { clave: CLAVE, xml: XML },
  });
});

afterEach(() => registro.mockRestore());

describe("descarga del XML firmado", () => {
  it("baja el archivo tal como se firmó, con la clave de nombre", async () => {
    const respuesta = await pedir();

    expect(respuesta.status).toBe(200);
    expect(await respuesta.text()).toBe(XML);
    expect(respuesta.headers.get("content-disposition")).toBe(
      `attachment; filename="${CLAVE}.xml"`,
    );
    expect(respuesta.headers.get("content-type")).toBe(
      "application/xml; charset=utf-8",
    );
    expect(dobles.eq).toHaveBeenCalledWith("id", ID);
  });

  // Es un documento fiscal: no puede quedar en una caché compartida.
  it("nadie más lo guarda", async () => {
    expect((await pedir()).headers.get("cache-control")).toBe(
      "private, no-store",
    );
  });

  it.each([
    ["es de otro emisor o no existe", { data: null, error: null }],
    ["todavía no se firmó", { data: { clave: null }, error: null }],
  ])("si %s contesta 404 sin leer el archivo", async (_caso, lectura) => {
    dobles.maybeSingle.mockResolvedValue(lectura);
    const respuesta = await pedir();

    expect(respuesta.status).toBe(404);
    expect(await respuesta.text()).toContain("no existe o todavía no tiene");
    expect(dobles.obtenerXmlFirmado).not.toHaveBeenCalled();
  });

  it("con un id que no es un UUID contesta 404 sin preguntarle a la base", async () => {
    expect((await pedir("no-es-un-id")).status).toBe(404);
    expect(dobles.maybeSingle).not.toHaveBeenCalled();
  });

  it("sin sesión manda a entrar", async () => {
    dobles.clienteConSesion.mockImplementation(async () => redirect("/entrar"));

    await expect(pedir()).rejects.toThrow("NEXT_REDIRECT");
    expect(dobles.obtenerXmlFirmado).not.toHaveBeenCalled();
  });

  it.each<[string, () => void, string]>([
    [
      "la base no contesta",
      () =>
        dobles.maybeSingle.mockResolvedValue({
          data: null,
          error: { code: "08006", message: "Detalle interno" },
          status: 503,
        }),
      "08006",
    ],
    [
      "el XML no se pudo armar",
      () =>
        dobles.obtenerXmlFirmado.mockResolvedValue({
          ok: false,
          motivo: "sin-llave",
        }),
      "sin-llave",
    ],
    [
      "el archivo no se pudo leer",
      () => dobles.obtenerXmlFirmado.mockRejectedValue(new Error("Storage")),
      "falla",
    ],
  ])(
    "si %s contesta 503, lo registra y pide intentar de nuevo",
    async (_caso, romper, codigo) => {
      romper();
      const respuesta = await pedir();

      expect(respuesta.status).toBe(503);
      expect(respuesta.headers.get("content-disposition")).toBeNull();
      expect(await respuesta.text()).toContain("intente de nuevo");
      expect(registrados()).toEqual([
        {
          nivel: "error",
          mensaje: "No se pudo descargar el XML firmado",
          codigo,
          comprobante: ID,
        },
      ]);
    },
  );
});
