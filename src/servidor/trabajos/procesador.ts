// El procesador de la cola de trabajos (decisión 0004). Toma un trabajo vencido, le
// pasa el paso a su ejecutor y lo cierra o lo reprograma, hasta que la cola queda
// vacía o se acaba el tiempo de la llamada.

import type { EstadoDelComprobante } from "@/dominio/estados";

import { registrarError, registrarInfo } from "../registro";
import { esperaTrasFallo, PRESUPUESTO_MS } from "./tiempos";

export type Trabajo = {
  id: string;
  tipo: string;
  comprobanteId: string | null;
  /** Por cuál de sus pasos va, empezando en 0 (decisión 0021). */
  paso: number;
  /** El número de este intento, empezando en 1. */
  intento: number;
};

/** Lo que deja un paso. Se guarda en la misma transacción que cierra el trabajo. */
export type Cierre = {
  /** El estado al que pasa el comprobante. */
  estado?: EstadoDelComprobante;
  /** Por qué, escrito para la persona. */
  mensaje?: string;
  siguiente?: { tipo: string; paso: number; esperaSegundos: number };
};

export type EstadoTrasFallo = "pendiente" | "fallido";

/** Lo que el procesador necesita de la cola. La implementación real llama a Postgres. */
export interface Cola {
  /** Toma el trabajo vencido más viejo, o null si no hay ninguno. */
  tomar(): Promise<Trabajo | null>;
  /** Si otro procesador ya había tomado el trabajo, no guarda nada. */
  cerrar(trabajo: Trabajo, cierre?: Cierre): Promise<void>;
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
export type Ejecutor = (trabajo: Trabajo) => Promise<Cierre | void>;

export type Resumen = {
  hechos: number;
  reprogramados: number;
  fallidos: number;
};

const LARGO_MAXIMO_DEL_ERROR = 500;

function textoDelError(error: unknown): string {
  const texto = error instanceof Error ? error.message : String(error);
  return texto.slice(0, LARGO_MAXIMO_DEL_ERROR);
}

async function ejecutar(
  trabajo: Trabajo,
  ejecutores: Readonly<Record<string, Ejecutor>>,
): Promise<Cierre | void> {
  const ejecutor = ejecutores[trabajo.tipo];
  if (!ejecutor) {
    throw new Error(`No hay ejecutor para el tipo "${trabajo.tipo}".`);
  }
  return ejecutor(trabajo);
}

/** Lo que llevan los logs de un trabajo (decisión 0008). */
const datosDelLog = ({ id, tipo, comprobanteId, intento }: Trabajo) => ({
  comprobante: comprobanteId ?? undefined,
  trabajo: id,
  tipo,
  intento,
});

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
      const cierre = await ejecutar(trabajo, ejecutores);
      await cola.cerrar(trabajo, cierre || undefined);
    } catch (error) {
      // El motivo queda en el trabajo, no en el log.
      registrarError("Un trabajo falló", datosDelLog(trabajo));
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
    registrarInfo("Un trabajo terminó", datosDelLog(trabajo));
    resumen.hechos += 1;
  }
  return resumen;
}
