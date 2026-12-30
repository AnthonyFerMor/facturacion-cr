import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PaginaEditarFactura from "./page";

// Una factura emitida no se edita: la pantalla lo dice en vez de abrir un formulario que la
// base va a rechazar. Y un borrador abre con lo guardado, escrito como lo escribe la persona.

const ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const BORRADOR = {
  estado: "borrador",
  id: ID,
  cliente: { id: "2e4a6c8b-0d1f-4e3a-8b5c-6d7e8f9a0b1c" },
  lineas: [
    {
      numero: 1,
      codigo_cabys: "8314300000000",
      detalle: "Desarrollo de software",
      unidad_medida: "h",
      cantidad: "1234.500",
      precio_unitario: "1045.00000",
      codigo_tarifa: "10",
    },
  ],
};

const dobles = vi.hoisted(() => ({
  clienteConSesion: vi.fn(),
  leerFactura: vi.fn(),
  LlenarFactura: vi.fn<(props: unknown) => null>(() => null),
}));

vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));
vi.mock("@/servidor/comprobantes/factura", () => ({
  leerFactura: dobles.leerFactura,
}));
// El formulario se prueba por los valores con que abre.
vi.mock("../../llenar", () => ({ LlenarFactura: dobles.LlenarFactura }));
// El marco de la página tiene sus propias consultas y no es lo que se prueba acá.
vi.mock("@/componentes/pagina", () => ({
  Pagina: ({ children }: { children: ReactNode }) => children,
}));

async function renderizar(id: string, lectura: unknown) {
  dobles.leerFactura.mockResolvedValue(lectura);
  const { prelude } = await prerender(
    <PaginaEditarFactura
      params={Promise.resolve({ id })}
      searchParams={Promise.resolve({})}
    />,
  );
  return new Response(prelude).text();
}

describe("pantalla de editar una factura", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dobles.clienteConSesion.mockResolvedValue({ supabase: "la sesión" });
  });

  it("un borrador abre con la cantidad y el precio con coma y sin separador de miles", async () => {
    await renderizar(ID, { ok: true, factura: BORRADOR });

    expect(dobles.leerFactura).toHaveBeenCalledExactlyOnceWith("la sesión", ID);
    expect(dobles.LlenarFactura.mock.lastCall?.[0]).toEqual({
      supabase: "la sesión",
      id: ID,
      inicial: {
        cliente_id: BORRADOR.cliente.id,
        lineas: [
          {
            clave: "1",
            codigo_cabys: "8314300000000",
            detalle: "Desarrollo de software",
            unidad_medida: "h",
            cantidad: "1234,5",
            precio_unitario: "1045,00",
            codigo_tarifa: "10",
          },
        ],
      },
    });
  });

  it("una factura emitida no abre el formulario y lleva a verla", async () => {
    const html = await renderizar(ID, {
      ok: true,
      factura: { ...BORRADOR, estado: "en_cola" },
    });

    expect(html).toContain("ya se emitió y no se puede cambiar");
    expect(html).toContain(`href="/facturas/${ID}"`);
    expect(dobles.LlenarFactura).not.toHaveBeenCalled();
  });

  it("una que no existe para quien la pide no abre el formulario", async () => {
    expect(await renderizar(ID, { ok: true, factura: null })).toContain(
      "Esa factura no existe",
    );
    expect(dobles.LlenarFactura).not.toHaveBeenCalled();
  });

  it("con un id que no es un UUID no consulta la base", async () => {
    expect(await renderizar("no-es-un-id", null)).toContain(
      "Esa factura no existe",
    );
    expect(dobles.leerFactura).not.toHaveBeenCalled();
  });

  it("si la lectura falla no dice que no existe", async () => {
    const html = await renderizar(ID, { ok: false });

    expect(html).toContain("No se pudo cargar el borrador");
    expect(html).not.toContain("no existe");
  });
});
