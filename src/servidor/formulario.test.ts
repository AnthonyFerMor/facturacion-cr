import { describe, expect, it } from "vitest";

import { avisoDeMiles, conPunto, esId } from "./formulario";

// El `id` llega en la dirección de la pantalla. Si no tiene forma de `id`, no se
// le pregunta a la base: Postgres contestaría con un error y no con «no existe».
describe("forma del id de una fila", () => {
  it("acepta un UUID", () => {
    expect(esId("cccccccc-0000-4000-8000-000000000001")).toBe(true);
  });

  it.each(["nuevo", "", "1", "cccccccc-0000-4000-8000-00000000000"])(
    "rechaza «%s»",
    (texto) => {
      expect(esId(texto)).toBe(false);
    },
  );
});

// «1,200» es uno con veinte y casi todo el mundo lo escribe por mil doscientos. Guardarlo
// callado cobra mil veces menos. El aviso no frena: 45,125 es un precio que existe.
describe("un número que se puede leer de dos maneras", () => {
  const aviso = (texto: string) =>
    avisoDeMiles(texto, (numero) => `<${numero}>`).replace(/\s/g, " ");

  it.each([
    ["1,200", "<1.2>", "1 200", "1200"],
    ["1.200", "<1.2>", "1 200", "1200"],
    [" 1,200 ", "<1.2>", "1 200", "1200"],
    ["45,125", "<45.125>", "45 125", "45125"],
    ["999.000", "<999>", "999 000", "999000"],
  ])(
    "con «%s» dice cómo se guarda y cómo escribir los miles",
    (texto, comoSeGuarda, enMiles, sinSeparador) => {
      expect(aviso(texto)).toBe(
        `Se va a guardar como ${comoSeGuarda}. Si quiso decir ${enMiles}, escriba ${sinSeparador}.`,
      );
    },
  );

  it.each([
    "",
    "1200",
    "45",
    "45,5",
    "45,50",
    // Nadie escribe así los miles.
    "0,125",
    "012,500",
    "1200,125",
    "1,2000",
    // Estos no se guardan: los rechaza la revisión.
    "1.200,00",
    "1,200,000",
    "abc",
  ])("con «%s» no avisa", (texto) => {
    expect(aviso(texto)).toBe("");
  });

  // Si el aviso leyera el número distinto de como lo lee la revisión, diría una cosa y se
  // guardaría otra.
  it("dice el mismo número que se guarda", () => {
    avisoDeMiles("7,350", (numero) => {
      expect(numero).toBe(Number(conPunto("7,350")));
      return "";
    });
    expect.assertions(1);
  });
});
