import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { Seleccion } from "./seleccion";

// Un error que devolvió el servidor tiene que quedar junto a la lista y asociado a
// ella: si no, quien usa un lector de pantalla no sabe qué campo corregir.

const ERROR = "Elija un ambiente de la lista";

function renderizar(error?: string) {
  return renderToStaticMarkup(
    <Seleccion
      etiqueta="Ambiente"
      ayuda="Ayuda de prueba"
      opciones={[{ valor: "simulado", texto: "Modo simulado" }]}
      error={error}
    />,
  );
}

it("con un error, marca la lista y la describe con la ayuda y el error", () => {
  const html = renderizar(ERROR);

  const descritoPor = html.match(/<select[^>]*aria-describedby="([^"]+)"/)?.[1];
  const ids = [...html.matchAll(/<p id="([^"]+)"/g)].map(([, id]) => id);
  expect(ids).toHaveLength(2);
  expect(descritoPor?.split(" ")).toEqual(ids);
  expect(html).toMatch(/<select[^>]*aria-invalid="true"/);
  expect(html).toContain(ERROR);
});

it("sin error, no marca la lista", () => {
  expect(renderizar()).not.toContain("aria-invalid");
});
