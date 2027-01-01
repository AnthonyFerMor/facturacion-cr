import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { FormularioCredenciales } from "./formulario";

// Las credenciales de un ambiente no sirven en el otro. La pantalla dice para cuál se
// guardan y manda ese mismo dato, para que el servidor frene si ya no es el del emisor.

// La acción corre en el servidor y esta prueba no la llama.
vi.mock("@/servidor/credenciales/acciones", () => ({
  guardarCredenciales: vi.fn(),
  probarConexion: vi.fn(),
}));

it.each([
  ["simulado", "Modo simulado"],
  ["pruebas", "Ambiente de pruebas de Hacienda"],
])("con el emisor en «%s», dice «%s» y lo manda", (ambiente, nombre) => {
  const html = renderToStaticMarkup(
    <FormularioCredenciales ambiente={ambiente} />,
  );

  expect(html).toContain(nombre);
  expect(html).toContain(
    `<input type="hidden" name="ambiente" value="${ambiente}"/>`,
  );
});
