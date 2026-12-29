import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  SERVICIO_NUEVO,
  type ValoresDelServicio,
} from "@/servidor/servicios/esquema";

import { FormularioServicio } from "./formulario";

// El precio que se guarda es el que sale en las facturas. Si la vista muestra otra cosa que
// lo que se va a guardar, un «1,200» por mil doscientos se descubre cuando ya se cobró.

// Las acciones corren en el servidor y estas pruebas no las llaman.
vi.mock("@/servidor/servicios/acciones", () => ({
  buscarCabys: vi.fn(),
  guardarServicio: vi.fn(),
}));

const SERVICIO: ValoresDelServicio = {
  ...SERVICIO_NUEVO,
  codigo_cabys: "8314300000000",
  descripcion_cabys: "Servicios de diseño y desarrollo de software originales",
  detalle: "Desarrollo de software",
  unidad_medida: "h",
  moneda: "USD",
};

/** El campo del precio con sus textos, y el papel que muestra cómo sale. */
function renderizar(precio_unitario: string) {
  const html = renderToStaticMarkup(
    <FormularioServicio inicial={{ ...SERVICIO, precio_unitario }} />,
  ).replace(/\s/g, " ");
  const campo = /<input[^>]*name="precio_unitario"[^>]*>/.exec(html)?.[0] ?? "";
  const papel = html.split("</form>")[1];
  return { html, campo, papel };
}

/** El texto del aviso, si el campo dice cuál es. */
function avisoDe({ html, campo }: ReturnType<typeof renderizar>) {
  const id = /aria-describedby="[^"]*?([^" ]+-aviso)[^"]*"/.exec(campo)?.[1];
  const aviso = html.split(`id="${id}"`)[1]?.split("</p>")[0];
  return aviso?.replace(/<[^>]+>/g, "").replace(/^[^>]*>/, "");
}

describe("precio en el formulario de un servicio", () => {
  it.each([
    ["1,200", "USD 1,20"],
    ["1.200", "USD 1,20"],
    ["1200", "USD 1 200,00"],
    ["45,5", "USD 45,50"],
    ["45,125", "USD 45,125"],
  ])("con «%s» el papel muestra %s, que es lo que se guarda", (...caso) => {
    const [escrito, guardado] = caso;

    expect(renderizar(escrito).papel).toContain(guardado);
  });

  it("mientras el precio no se pueda guardar, el papel no muestra ninguno", () => {
    expect(renderizar("1.200,00").papel).not.toContain("USD");
  });

  it.each([
    [
      "1,200",
      "Se va a guardar como USD 1,20. Si quiso decir 1 200, escriba 1200.",
    ],
    [
      "45,125",
      "Se va a guardar como USD 45,125. Si quiso decir 45 125, escriba 45125.",
    ],
  ])("con «%s» el campo lleva el aviso y no un error", (escrito, texto) => {
    const vista = renderizar(escrito);

    expect(avisoDe(vista)).toBe(texto);
    expect(vista.campo).not.toContain("aria-invalid");
  });

  // El lugar del aviso está desde el principio: un lector de pantalla anuncia lo que cambia
  // en un lugar que ya existía.
  it.each(["1200", "45,5"])("con «%s» no hay aviso", (escrito) => {
    const vista = renderizar(escrito);

    expect(vista.html).not.toContain("Se va a guardar como");
    expect(vista.campo).not.toContain("-aviso");
    expect(vista.html).toMatch(/id="[^"]*-aviso"[^>]*role="status"/);
  });
});
