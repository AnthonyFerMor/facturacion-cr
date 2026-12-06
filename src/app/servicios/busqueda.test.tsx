import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ResultadosDeCabys, type Respuesta } from "./busqueda";

// Una respuesta de Hacienda vale solo para la consulta que la pidió. Si la pantalla
// mostrara la de otra mientras llega la nueva, se podría elegir un código que no
// corresponde a lo escrito y guardarlo en el servicio.

// La acción corre en el servidor y estas pruebas no la llaman.
vi.mock("@/servidor/servicios/acciones", () => ({ buscarCabys: vi.fn() }));

const CODIGO = "8313100000100";
const DESCRIPCION = "Servicios de consultoría en software";
const BUSCANDO = "Buscando en el catálogo de Hacienda…";
const UN_RESULTADO = "Un código de servicio. Elíjalo para llenar los campos.";
const SIN_RESPUESTA =
  "Hacienda no respondió. Escriba el código y su descripción a mano.";

const DE_CONSULTORIA: Respuesta = {
  consulta: "consultoría",
  busqueda: {
    ok: true,
    resultados: [{ codigo: CODIGO, descripcion: DESCRIPCION }],
    total: 1,
  },
};

function renderizar(
  consulta: string,
  respuesta: Respuesta | null,
  buscando = false,
) {
  return renderToStaticMarkup(
    <ResultadosDeCabys
      consulta={consulta}
      respuesta={respuesta}
      buscando={buscando}
      elegido=""
      alElegir={() => {}}
    />,
  );
}

describe("resultados de la búsqueda CAByS", () => {
  // `buscando` es falso durante la espera antes de buscar y verdadero mientras
  // corre la búsqueda nueva: en ninguno de los dos vale la respuesta anterior.
  it.each([false, true])(
    "con la respuesta de otra consulta, espera la suya y no muestra resultados (buscando: %s)",
    (buscando) => {
      const html = renderizar("diseño", DE_CONSULTORIA, buscando);

      expect(html).toContain(BUSCANDO);
      expect(html).not.toContain(UN_RESULTADO);
      expect(html).not.toContain(DESCRIPCION);
      expect(html).not.toContain("<button");
    },
  );

  it("con la respuesta del texto escrito, muestra su mensaje y sus resultados", () => {
    const html = renderizar("consultoría", DE_CONSULTORIA);

    expect(html).toContain(UN_RESULTADO);
    expect(html).toContain(DESCRIPCION);
    expect(html).toContain(CODIGO);
    expect(html).not.toContain(BUSCANDO);
  });

  it("si Hacienda no respondió a la consulta escrita, lo dice y no muestra resultados", () => {
    const html = renderizar("diseño", {
      consulta: "diseño",
      busqueda: { ok: false, motivo: "sin-respuesta" },
    });

    expect(html).toContain(SIN_RESPUESTA);
    expect(html).not.toContain("<button");
  });
});
