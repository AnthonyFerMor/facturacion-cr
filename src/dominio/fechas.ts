// Un instante no tiene día: el día depende de la zona horaria. El servidor corre en
// UTC, y entre las 6 de la tarde y la medianoche de Costa Rica en UTC ya es el día
// siguiente. Todo «día» de un comprobante sale de este archivo.

const MILISEGUNDOS_POR_HORA = 60 * 60 * 1000;

// Costa Rica está en UTC-6 todo el año desde 1993.
const HORAS_DETRAS_DE_UTC = 6;

// La clave lleva el año con dos dígitos, así que solo sirven los años de este siglo.
const PRIMER_ANIO = 2000;
const ULTIMO_ANIO = 2099;

type FechaInvalida = { ok: false; motivo: "fecha-invalida" };

/** La fecha y la hora de Costa Rica en ISO 8601. La «Z» del final sobra: no es UTC. */
function enHoraDeCostaRica(
  instante: Date,
): { ok: true; texto: string } | FechaInvalida {
  // Con seis horas menos, la parte UTC de la fecha es la de Costa Rica. Solo se lee
  // en UTC: getDate() y los demás métodos locales usan la zona de la máquina.
  const corrido = new Date(
    instante.getTime() - HORAS_DETRAS_DE_UTC * MILISEGUNDOS_POR_HORA,
  );
  const anio = corrido.getUTCFullYear();
  // El año de una fecha inválida es NaN, que no cumple ninguna comparación.
  if (!(anio >= PRIMER_ANIO && anio <= ULTIMO_ANIO)) {
    return { ok: false, motivo: "fecha-invalida" };
  }
  return { ok: true, texto: corrido.toISOString() };
}

export type ResultadoDia = { ok: true; dia: string } | FechaInvalida;

/**
 * El día de Costa Rica en que cae un instante, como «2026-12-10», la forma de una
 * columna `date` de Postgres.
 */
export function diaDeCostaRica(instante: Date): ResultadoDia {
  const local = enHoraDeCostaRica(instante);
  return local.ok
    ? { ok: true, dia: local.texto.slice(0, "AAAA-MM-DD".length) }
    : local;
}

export type ResultadoFechaHora =
  { ok: true; fechaHora: string } | FechaInvalida;

/**
 * Un instante como va en `FechaEmision`, hasta el segundo y con la zona de Costa Rica:
 * «2026-12-10T23:30:00-06:00».
 */
export function fechaHoraDeCostaRica(instante: Date): ResultadoFechaHora {
  const local = enHoraDeCostaRica(instante);
  return local.ok
    ? {
        ok: true,
        fechaHora: `${local.texto.slice(0, "AAAA-MM-DDTHH:MM:SS".length)}-06:00`,
      }
    : local;
}
