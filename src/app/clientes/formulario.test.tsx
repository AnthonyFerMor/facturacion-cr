import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";

import { CLIENTE_NUEVO } from "@/servidor/clientes/esquema";

import { FormularioCliente } from "./formulario";

// El papel de la vista previa es el de una factura de exportación: junto a un cliente
// local le diría a la persona que le va a salir una factura que la app no le hace.

vi.mock("@/servidor/clientes/acciones", () => ({ guardarCliente: vi.fn() }));

async function html(tipo_identificacion: string) {
  const { prelude } = await prerender(
    <FormularioCliente inicial={{ ...CLIENTE_NUEVO, tipo_identificacion }} />,
  );
  return new Response(prelude).text();
}

describe("vista previa del formulario de un cliente", () => {
  it("la muestra para un cliente del exterior", async () => {
    expect(await html("05")).toContain("Factura electrónica de exportación");
  });

  it("no la muestra para un cliente local", async () => {
    expect(await html("01")).not.toContain(
      "Factura electrónica de exportación",
    );
  });
});
