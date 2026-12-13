import { describe, expect, it } from "vitest";

import { LADO, roseta } from "./roseta";

// El sello sirve para reconocer a alguien de un vistazo. Si cambiara entre una pantalla
// y otra, o si dos clientes compartieran el suyo, confundiría en vez de ayudar.
describe("roseta", () => {
  it("una misma identificación da siempre el mismo sello", () => {
    expect(roseta("100000042")).toEqual(roseta("100000042"));
  });

  it("identificaciones seguidas dan sellos distintos", () => {
    const CUANTAS = 200;
    for (const detalle of ["fino", "medio", "simple"] as const) {
      const sellos = Array.from({ length: CUANTAS }, (_, i) =>
        JSON.stringify(roseta(String(100_000_000 + i), detalle)),
      );
      expect(new Set(sellos).size).toBeGreaterThan(CUANTAS * 0.95);
    }
  });

  it("el dibujo no se sale del lienzo, que lo cortaría", () => {
    for (const semilla of ["", "100000042", "US000000042", "Ñandú ✓"]) {
      for (const { trazo } of roseta(semilla)) {
        const coordenadas = trazo.match(/-?\d+/g)?.map(Number) ?? [];
        expect(coordenadas.length).toBeGreaterThan(0);
        expect(Math.min(...coordenadas)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...coordenadas)).toBeLessThanOrEqual(LADO);
      }
    }
  });
});
