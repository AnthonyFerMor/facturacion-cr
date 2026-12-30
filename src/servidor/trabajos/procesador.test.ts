import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  type Cierre,
  type Cola,
  procesarTrabajos,
  type Trabajo,
} from "./procesador";

const MAX_INTENTOS = 5;

/** Una cola en memoria que anota lo que el procesador hizo con cada trabajo. */
function colaDePrueba(pendientes: Trabajo[]) {
  const cerrados: string[] = [];
  const cierres: (Cierre | undefined)[] = [];
  const reprogramados: { id: string; error: string; espera: number }[] = [];
  const cola: Cola = {
    tomar: async () => pendientes.shift() ?? null,
    cerrar: async (trabajo, cierre) => {
      cerrados.push(trabajo.id);
      cierres.push(cierre);
    },
    reprogramar: async (trabajo, error, espera) => {
      reprogramados.push({ id: trabajo.id, error, espera });
      return trabajo.intento >= MAX_INTENTOS ? "fallido" : "pendiente";
    },
  };
  return { cola, cerrados, cierres, reprogramados };
}

function trabajo(id: string, cambios: Partial<Trabajo> = {}): Trabajo {
  return {
    id,
    tipo: "enviar",
    comprobanteId: null,
    paso: 0,
    intento: 1,
    ...cambios,
  };
}

const logs: unknown[] = [];

beforeEach(() => {
  logs.length = 0;
  const guardar = (linea: unknown) => {
    logs.push(JSON.parse(String(linea)));
  };
  vi.spyOn(console, "info").mockImplementation(guardar);
  vi.spyOn(console, "error").mockImplementation(guardar);
});

afterEach(() => {
  vi.restoreAllMocks();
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

  // El estado nuevo y el paso que sigue se guardan al cerrar: si el procesador no se los
  // pasara a la cola, el comprobante quedaría quieto y nadie lo notaría.
  it("cierra el trabajo con lo que dejó su paso", async () => {
    const { cola, cierres } = colaDePrueba([trabajo("a")]);
    const cierre: Cierre = {
      estado: "enviado",
      siguiente: { tipo: "consultar", paso: 0, esperaSegundos: 5 },
    };

    await procesarTrabajos(cola, { enviar: async () => cierre });

    expect(cierres).toEqual([cierre]);
  });

  // La base puede rechazar un cierre, por ejemplo por un cambio de estado que no va. El
  // motivo tiene que quedar a la vista y los demás trabajos tienen que seguir.
  it("reprograma el trabajo que la cola no pudo cerrar y sigue con el siguiente", async () => {
    const { cola, reprogramados } = colaDePrueba([trabajo("a"), trabajo("b")]);
    const cerrar = vi
      .spyOn(cola, "cerrar")
      .mockRejectedValueOnce(new Error("Un comprobante no pasa de a a b."));

    const resumen = await procesarTrabajos(cola, { enviar: async () => {} });

    expect(reprogramados).toEqual([
      { id: "a", error: "Un comprobante no pasa de a a b.", espera: 30 },
    ]);
    expect(cerrar).toHaveBeenCalledTimes(2);
    expect(resumen).toEqual({ hechos: 1, reprogramados: 1, fallidos: 0 });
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

// Con el id del trabajo se llega a su motivo, que está en la base (decisión 0008).
describe("los logs de cada trabajo", () => {
  const enviado = { comprobanteId: "c1", intento: 3 };

  it("dicen el comprobante, el trabajo y el intento del que terminó", async () => {
    const { cola } = colaDePrueba([trabajo("a", enviado)]);

    await procesarTrabajos(cola, { enviar: async () => {} });

    expect(logs).toEqual([
      {
        nivel: "info",
        mensaje: "Un trabajo terminó",
        comprobante: "c1",
        trabajo: "a",
        tipo: "enviar",
        intento: 3,
      },
    ]);
  });

  // Un error puede traer un dato del emisor adentro, y el log lo lee cualquiera con acceso
  // al panel.
  it("dicen lo mismo del que falló, sin el texto del error", async () => {
    const { cola } = colaDePrueba([trabajo("a", enviado)]);

    await procesarTrabajos(cola, {
      enviar: async () => {
        throw new Error("texto-del-error");
      },
    });

    expect(logs).toEqual([
      {
        nivel: "error",
        mensaje: "Un trabajo falló",
        comprobante: "c1",
        trabajo: "a",
        tipo: "enviar",
        intento: 3,
      },
    ]);
  });
});
