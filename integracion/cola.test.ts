import { beforeEach, describe, expect, it } from "vitest";

import { crearClienteDeServicio } from "@/servidor/supabase/servicio";
import { crearCola } from "@/servidor/trabajos/cola";
import { procesarTrabajos } from "@/servidor/trabajos/procesador";

// La cola contra Postgres de verdad. pgTAP corre en una sola sesión y no puede probar
// que dos procesadores a la vez se reparten los trabajos; esto sí.
// Corre contra la base local y vacía la tabla `trabajos` antes de cada prueba.

const supabase = crearClienteDeServicio();
const cola = crearCola(supabase);
const TIPO = "de-prueba";
const HACE_UN_MINUTO = () => new Date(Date.now() - 60_000).toISOString();

async function crearTrabajos(cantidad: number, maxIntentos = 5) {
  const filas = Array.from({ length: cantidad }, () => ({
    tipo: TIPO,
    max_intentos: maxIntentos,
  }));
  const { data, error } = await supabase
    .from("trabajos")
    .insert(filas)
    .select("id");
  if (error) {
    throw new Error(error.message);
  }
  return data.map((fila) => fila.id);
}

async function leer(id: string) {
  const { data, error } = await supabase
    .from("trabajos")
    .select("*")
    .eq("id", id)
    .single();
  if (error) {
    throw new Error(error.message);
  }
  return data;
}

async function cambiar(
  id: string,
  cambios: { proximo_intento?: string; tomado_hasta?: string },
) {
  const { error } = await supabase
    .from("trabajos")
    .update(cambios)
    .eq("id", id);
  if (error) {
    throw new Error(error.message);
  }
}

function segundosDesdeAhora(fecha: string | null): number {
  return (new Date(fecha ?? 0).getTime() - Date.now()) / 1000;
}

beforeEach(async () => {
  const { error } = await supabase
    .from("trabajos")
    .delete()
    .not("id", "is", null);
  if (error) {
    throw new Error(error.message);
  }
});

describe("dos procesadores a la vez", () => {
  // Si dos llamadas tomaran el mismo trabajo, un comprobante se enviaría dos veces.
  it("ocho llamadas simultáneas a tomar_trabajos no repiten ninguno", async () => {
    await crearTrabajos(40);

    const respuestas = await Promise.all(
      Array.from({ length: 8 }, () =>
        supabase.rpc("tomar_trabajos", { p_limite: 10 }),
      ),
    );

    const tomados = respuestas.flatMap((respuesta) => {
      expect(respuesta.error).toBeNull();
      return respuesta.data ?? [];
    });
    expect(tomados.length).toBeGreaterThan(0);
    expect(new Set(tomados.map((t) => t.id)).size).toBe(tomados.length);
    expect(tomados.every((t) => t.intentos === 1)).toBe(true);
  });

  it("dos procesadores vacían la cola y cada trabajo corre una sola vez", async () => {
    const ids = await crearTrabajos(30);
    const ejecutados: string[] = [];
    const ejecutores = {
      [TIPO]: async (trabajo: { id: string }) => {
        ejecutados.push(trabajo.id);
        // Una pausa corta para que los dos procesadores se intercalen.
        await new Promise((resolver) => setTimeout(resolver, 5));
      },
    };

    const [uno, otro] = await Promise.all([
      procesarTrabajos(cola, ejecutores),
      procesarTrabajos(cola, ejecutores),
    ]);

    expect([...ejecutados].sort()).toEqual([...ids].sort());
    expect(uno.hechos + otro.hechos).toBe(ids.length);
    const { count } = await supabase
      .from("trabajos")
      .select("*", { count: "exact", head: true })
      .eq("estado", "hecho");
    expect(count).toBe(ids.length);
  });
});

describe("un trabajo que falla", () => {
  const ejecutorQueFalla = {
    [TIPO]: async () => {
      throw new Error("Hacienda no respondió.");
    },
  };

  // Hacienda puede tardar en volver: el trabajo no se pierde ni se reintenta enseguida.
  it("vuelve a la cola para más tarde, con su error", async () => {
    const [id] = await crearTrabajos(1);

    const resumen = await procesarTrabajos(cola, ejecutorQueFalla);

    expect(resumen).toEqual({ hechos: 0, reprogramados: 1, fallidos: 0 });
    const fila = await leer(id);
    expect(fila.estado).toBe("pendiente");
    expect(fila.intentos).toBe(1);
    expect(fila.ultimo_error).toBe("Hacienda no respondió.");
    expect(fila.tomado_hasta).toBeNull();
    // Después del primer intento la espera es de 30 segundos.
    const espera = segundosDesdeAhora(fila.proximo_intento);
    expect(espera).toBeGreaterThan(20);
    expect(espera).toBeLessThan(40);
  });

  // Sin un tope, un trabajo imposible quedaría reintentando para siempre y nadie
  // se enteraría: al agotar los intentos queda como fallido, con el último motivo.
  it("queda como fallido cuando agota sus intentos", async () => {
    const [id] = await crearTrabajos(1, 2);

    await procesarTrabajos(cola, ejecutorQueFalla);
    await cambiar(id, { proximo_intento: HACE_UN_MINUTO() });
    const resumen = await procesarTrabajos(cola, ejecutorQueFalla);

    expect(resumen).toEqual({ hechos: 0, reprogramados: 0, fallidos: 1 });
    const fila = await leer(id);
    expect(fila.estado).toBe("fallido");
    expect(fila.intentos).toBe(2);
    expect(fila.ultimo_error).toBe("Hacienda no respondió.");
    expect(await cola.tomar()).toBeNull();
  });
});

describe("un procesador que muere a la mitad", () => {
  // Una función de Vercel se puede cortar en cualquier momento. El trabajo que tenía
  // tomado no puede quedar tomado para siempre.
  it("deja el trabajo tomado dos minutos y después otro lo retoma", async () => {
    const [id] = await crearTrabajos(1);

    // El primer procesador lo toma y muere: nunca lo cierra.
    const primero = await cola.tomar();
    expect(primero?.id).toBe(id);
    const plazo = segundosDesdeAhora((await leer(id)).tomado_hasta);
    expect(plazo).toBeGreaterThan(110);
    expect(plazo).toBeLessThanOrEqual(120);

    // Mientras el plazo corre, nadie más lo toma.
    expect(await cola.tomar()).toBeNull();

    // Pasan los dos minutos.
    await cambiar(id, { tomado_hasta: HACE_UN_MINUTO() });
    const segundo = await cola.tomar();
    expect(segundo).toMatchObject({ id, intento: 2 });
  });

  // Si el primer procesador no murió sino que tardó de más, cuando por fin termine
  // no puede pisar lo que hizo el que retomó el trabajo.
  it("no deja que el intento vencido cierre el trabajo", async () => {
    const [id] = await crearTrabajos(1);
    const primero = await cola.tomar();
    await cambiar(id, { tomado_hasta: HACE_UN_MINUTO() });
    const segundo = await cola.tomar();
    if (!primero || !segundo) {
      throw new Error("La cola no entregó el trabajo.");
    }

    await cola.cerrar(primero);
    expect((await leer(id)).estado).toBe("pendiente");
    expect(await cola.reprogramar(primero, "llegó tarde", 30)).toBeNull();
    expect((await leer(id)).ultimo_error).toBeNull();

    await cola.cerrar(segundo);
    expect((await leer(id)).estado).toBe("hecho");
  });
});
