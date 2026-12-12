import { redirect } from "next/navigation";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";

// El PDF es lo que el cliente guarda y compara con el XML: los montos y la clave tienen
// que salir tal cual, y en texto que se pueda copiar y buscar. Los valores esperados van
// escritos acá y no se leen de los datos de prueba.

const dobles = vi.hoisted(() => ({ clienteConSesion: vi.fn() }));

vi.mock("@/servidor/supabase/cliente", () => ({
  clienteConSesion: dobles.clienteConSesion,
}));

/** Las páginas del PDF, cada una con sus textos en el orden en que se leen. */
async function textosPorPagina(respuesta: Response): Promise<string[][]> {
  const tarea = getDocument({
    data: new Uint8Array(await respuesta.arrayBuffer()),
  });
  const documento = await tarea.promise;
  const paginas: string[][] = [];
  for (let numero = 1; numero <= documento.numPages; numero++) {
    const { items } = await (await documento.getPage(numero)).getTextContent();
    paginas.push(items.flatMap((item) => ("str" in item ? [item.str] : [])));
  }
  await tarea.destroy();
  return paginas;
}

describe("GET /api/pdf/prueba", () => {
  beforeEach(() => {
    dobles.clienteConSesion.mockReset().mockResolvedValue({});
  });

  it("responde un PDF de una página que ninguna caché guarda", async () => {
    const respuesta = await GET();

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("content-type")).toBe("application/pdf");
    expect(respuesta.headers.get("cache-control")).toBe("private, no-store");
    expect(await textosPorPagina(respuesta)).toHaveLength(1);
  });

  it("muestra la clave, los montos, las tildes, la eñe y el signo de colón", async () => {
    const [pagina] = await textosPorPagina(await GET());

    expect(pagina).toEqual(
      expect.arrayContaining([
        "Factura electrónica de exportación",
        "Clave: 50611122600010000004200100001090000000001148210357",
        "Mariana Solís Vargas",
        "Northfield Ejemplo LLC",
        "Desarrollo de software",
        "45,00",
        "1 800,00",
        "Diseño de la página de atención al público",
        "38,40",
        "480,00",
        "Total: USD 2 280,00",
        "Tipo de cambio: ₡508,25",
        "Total en colones: ₡1 158 810,00",
      ]),
    );
  });

  it("sin sesión manda a entrar y no arma el PDF", async () => {
    dobles.clienteConSesion.mockImplementation(async () => redirect("/entrar"));

    await expect(GET()).rejects.toThrow("NEXT_REDIRECT");
  });
});
