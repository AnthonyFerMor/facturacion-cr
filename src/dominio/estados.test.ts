import { describe, expect, it } from "vitest";

import { ESTADOS, transicionPermitida } from "./estados";

// Escritas a mano con el flujo de docs/arquitectura.md y la decisión 0007. La prueba de
// la base, supabase/tests/transiciones.test.sql, tiene la misma lista.
const PERMITIDAS = [
  "borrador a en_cola",
  "en_cola a enviado",
  "en_cola a error",
  "enviado a aceptado",
  "enviado a rechazado",
  "enviado a error",
  "error a en_cola",
];

const TODAS = ESTADOS.flatMap((desde) =>
  ESTADOS.map((hacia) => ({ desde, hacia, nombre: `${desde} a ${hacia}` })),
);

describe("transiciones de un comprobante", () => {
  it.each(TODAS.filter(({ nombre }) => PERMITIDAS.includes(nombre)))(
    "permite de $nombre",
    ({ desde, hacia }) => {
      expect(transicionPermitida(desde, hacia)).toBe(true);
    },
  );

  it.each(TODAS.filter(({ nombre }) => !PERMITIDAS.includes(nombre)))(
    "no permite de $nombre",
    ({ desde, hacia }) => {
      expect(transicionPermitida(desde, hacia)).toBe(false);
    },
  );
});
