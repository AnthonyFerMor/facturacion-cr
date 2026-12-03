import { describe, expect, it } from "vitest";

import { secretoValido } from "./secreto";

// La ruta del procesador es pública: lo único que separa a pg_cron de cualquiera
// que encuentre la dirección es este secreto.
describe("secretoValido", () => {
  const SECRETO = "secreto-de-prueba-0123456789";

  it("acepta el secreto exacto con el prefijo Bearer", () => {
    expect(secretoValido(`Bearer ${SECRETO}`, SECRETO)).toBe(true);
  });

  it.each([
    ["sin encabezado", null],
    ["vacío", ""],
    ["sin el prefijo", SECRETO],
    ["con otro esquema", `Basic ${SECRETO}`],
    ["con el prefijo solo", "Bearer "],
    ["con un secreto más corto", `Bearer ${SECRETO.slice(0, -1)}`],
    ["con un secreto más largo", `Bearer ${SECRETO}0`],
    [
      "con otro secreto del mismo largo",
      `Bearer ${"x".repeat(SECRETO.length)}`,
    ],
  ])("rechaza un encabezado %s", (_caso, encabezado) => {
    expect(secretoValido(encabezado, SECRETO)).toBe(false);
  });
});
