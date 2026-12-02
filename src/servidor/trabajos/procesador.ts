// El procesador de la cola de trabajos (decisión 0004). Toma un trabajo vencido, le
// pasa el paso a su ejecutor y lo cierra o lo reprograma, hasta que la cola queda
// vacía o se acaba el tiempo de la llamada.

export type Trabajo = {
  id: string;
  tipo: string;
  comprobanteId: string | null;
  /** El número de este intento, empezando en 1. */
  intento: number;
};

export type EstadoTrasFallo = "pendiente" | "fallido";

/** Lo que el procesador necesita de la cola. La implementación real llama a Postgres. */
export interface Cola {
  /** Toma el trabajo vencido más viejo, o null si no hay ninguno. */
  tomar(): Promise<Trabajo | null>;
  cerrar(trabajo: Trabajo): Promise<void>;
  /** Devuelve cómo quedó el trabajo, o null si otro procesador ya lo había tomado. */
  reprogramar(
    trabajo: Trabajo,
    error: string,
    esperaSegundos: number,
  ): Promise<EstadoTrasFallo | null>;
}

/**
 * Ejecuta un paso corto de un trabajo. Si lanza un error, el trabajo se reprograma.
 * La cola puede entregar el mismo trabajo más de una vez, así que el paso tiene que
 * dar el mismo resultado si se repite (decisión 0007).
 */
export type Ejecutor = (trabajo: Trabajo) => Promise<void>;

export type Resumen = {
  hechos: number;
  reprogramados: number;
  fallidos: number;
};

const ESPERA_INICIAL_SEGUNDOS = 30;
const FACTOR_DE_ESPERA = 4;
const ESPERA_MAXIMA_SEGUNDOS = 60 * 60;
// pg_net espera 30 segundos la respuesta del procesador: se deja de tomar trabajos
// antes, para que el último alcance a terminar.
const PRESUPUESTO_MS = 25_000;
const LARGO_MAXIMO_DEL_ERROR = 500;

/**
 * Cuánto se espera para reintentar después de que falló el intento `intento`:
 * 30 segundos, 2 minutos, 8 minutos, 32 minutos y, de ahí en adelante, una hora.
 */
export function esperaTrasFallo(intento: number): number {
  const espera = ESPERA_INICIAL_SEGUNDOS * FACTOR_DE_ESPERA ** (intento - 1);
  return Math.min(espera, ESPERA_MAXIMA_SEGUNDOS);
}

function textoDelError(error: unknown): string {
  const texto = error instanceof Error ? error.message : String(error);
  return texto.slice(0, LARGO_MAXIMO_DEL_ERROR);
}

async function ejecutar(
  trabajo: Trabajo,
  ejecutores: Readonly<Record<string, Ejecutor>>,
): Promise<void> {
  const ejecutor = ejecutores[trabajo.tipo];
  if (!ejecutor) {
    throw new Error(`No hay ejecutor para el tipo "${trabajo.tipo}".`);
  }
  await ejecutor(trabajo);
}

export async function procesarTrabajos(
  cola: Cola,
  ejecutores: Readonly<Record<string, Ejecutor>>,
  opciones: { presupuestoMs?: number; ahora?: () => number } = {},
): Promise<Resumen> {
  const { presupuestoMs = PRESUPUESTO_MS, ahora = Date.now } = opciones;
  const limite = ahora() + presupuestoMs;
  const resumen: Resumen = { hechos: 0, reprogramados: 0, fallidos: 0 };

  // Los trabajos se toman de a uno: el plazo de dos minutos de cada uno empieza a
  // correr cuando de verdad se lo va a ejecutar, no mientras espera detrás de otro.
  while (ahora() < limite) {
    const trabajo = await cola.tomar();
    if (!trabajo) {
      break;
    }
    try {
      await ejecutar(trabajo, ejecutores);
    } catch (error) {
      const estado = await cola.reprogramar(
        trabajo,
        textoDelError(error),
        esperaTrasFallo(trabajo.intento),
      );
      if (estado === "fallido") {
        resumen.fallidos += 1;
      } else if (estado === "pendiente") {
        resumen.reprogramados += 1;
      }
      continue;
    }
    await cola.cerrar(trabajo);
    resumen.hechos += 1;
  }
  return resumen;
}
