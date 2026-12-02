import { describe, expect, it } from "vitest";

import {
  type Cola,
  esperaTrasFallo,
  procesarTrabajos,
  type Trabajo,
} from "./procesador";

const MAX_INTENTOS = 5;

/** Una cola en memoria que anota lo que el procesador hizo con cada trabajo. */
function colaDePrueba(pendientes: Trabajo[]) {
  const cerrados: string[] = [];
  const reprogramados: { id: string; error: string; espera: number }[] = [];
  const cola: Cola = {
    tomar: async () => pendientes.shift() ?? null,
    cerrar: async (trabajo) => {
      cerrados.push(trabajo.id);
    },
    reprogramar: async (trabajo, error, espera) => {
      reprogramados.push({ id: trabajo.id, error, espera });
      return trabajo.intento >= MAX_INTENTOS ? "fallido" : "pendiente";
    },
  };
  return { cola, cerrados, reprogramados };
}

function trabajo(id: string, cambios: Partial<Trabajo> = {}): Trabajo {
  return { id, tipo: "enviar", comprobanteId: null, intento: 1, ...cambios };
}

// Hacienda puede estar caída minutos u horas. Si los reintentos fueran seguidos, la
// cola gastaría todos los intentos de un comprobante antes de que Hacienda vuelva.
describe("esperaTrasFallo", () => {
  it("espera cada vez más: 30 segundos, 2, 8 y 32 minutos", () => {
    expect([1, 2, 3, 4].map(esperaTrasFallo)).toEqual([30, 120, 480, 1920]);
  });

  it("nunca espera más de una hora", () => {
    expect(esperaTrasFallo(5)).toBe(3600);
    expect(esperaTrasFallo(40)).toBe(3600);
  });
});

describe("procesarTrabajos", () => {
  it("cierra el trabajo cuando su ejecutor termina bien", async () => {
    const { cola, cerrados, reprogramados } = colaDePrueba([trabajo("a")]);
    const vistos: string[] = [];

    const resumen = await procesarTrabajos(cola, {
      enviar: async (t) => {
        vistos.push(t.id);
      },
    });

    expect(vistos).toEqual(["a"]);
    expect(cerrados).toEqual(["a"]);
    expect(reprogramados).toEqual([]);
    expect(resumen).toEqual({ hechos: 1, reprogramados: 0, fallidos: 0 });
  });

  // Un trabajo que falla no puede frenar a los que vienen detrás ni perderse:
  // vuelve a la cola con el motivo y la espera que le toca a ese intento.
  it("reprograma el que falla con su error y sigue con el siguiente", async () => {
    const { cola, cerrados, reprogramados } = colaDePrueba([
      trabajo("a", { intento: 2 }),
      trabajo("b"),
    ]);

    const resumen = await procesarTrabajos(cola, {
      enviar: async (t) => {
        if (t.id === "a") {
          throw new Error("Hacienda no respondió.");
        }
      },
    });

    expect(reprogramados).toEqual([
      { id: "a", error: "Hacienda no respondió.", espera: 120 },
    ]);
    expect(cerrados).toEqual(["b"]);
    expect(resumen).toEqual({ hechos: 1, reprogramados: 1, fallidos: 0 });
  });

  it("cuenta como fallido el que agotó sus intentos", async () => {
    const { cola } = colaDePrueba([trabajo("a", { intento: MAX_INTENTOS })]);

    const resumen = await procesarTrabajos(cola, {
      enviar: async () => {
        throw new Error("Sigue sin responder.");
      },
    });

    expect(resumen).toEqual({ hechos: 0, reprogramados: 0, fallidos: 1 });
  });

  // Un tipo sin ejecutor es un error de programación. El trabajo no se cierra como
  // hecho: queda con el motivo a la vista en la pantalla de trabajos.
  it("trata como falla un tipo que no tiene ejecutor", async () => {
    const { cola, cerrados, reprogramados } = colaDePrueba([
      trabajo("a", { tipo: "desconocido" }),
    ]);

    await procesarTrabajos(cola, {});

    expect(cerrados).toEqual([]);
    expect(reprogramados[0]?.error).toBe(
      'No hay ejecutor para el tipo "desconocido".',
    );
  });

  // El error se guarda en la base y se muestra en una pantalla: una respuesta entera
  // de un servicio externo no entra ahí.
  it("recorta un error largo antes de guardarlo", async () => {
    const { cola, reprogramados } = colaDePrueba([trabajo("a")]);

    await procesarTrabajos(cola, {
      enviar: async () => {
        throw new Error("x".repeat(2000));
      },
    });

    expect(reprogramados[0]?.error).toHaveLength(500);
  });

  // Quien llama al procesador corta la conexión a los 30 segundos. Pasado el
  // presupuesto no se toma otro trabajo: lo que queda espera a la llamada siguiente.
  it("deja de tomar trabajos cuando se le acaba el tiempo", async () => {
    const { cola, cerrados } = colaDePrueba([trabajo("a"), trabajo("b")]);
    let reloj = 0;

    const resumen = await procesarTrabajos(
      cola,
      {
        enviar: async () => {
          reloj += 600;
        },
      },
      { presupuestoMs: 500, ahora: () => reloj },
    );

    expect(cerrados).toEqual(["a"]);
    expect(resumen.hechos).toBe(1);
  });
});
