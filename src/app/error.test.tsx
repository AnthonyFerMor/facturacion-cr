import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import PantallaDeError from "./error";

// Un error del servidor puede traer en el mensaje detalles internos: una consulta,
// una tabla, un dato de otra persona. La pantalla de error no lo muestra nunca.
const MENSAJE_INTERNO = "fila 42 de emisores: duplicate key value";

describe("pantalla de error", () => {
  it("muestra un mensaje general y no el mensaje del error", () => {
    const html = renderToStaticMarkup(
      <PantallaDeError
        error={Object.assign(new Error(MENSAJE_INTERNO), { digest: "123" })}
        retry={() => {}}
      />,
    );

    expect(html).toContain("No se pudo mostrar esta pantalla");
    expect(html).toContain("Volver a intentar");
    expect(html).not.toContain(MENSAJE_INTERNO);
  });
});
