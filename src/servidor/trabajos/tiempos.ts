// Los tiempos y la cantidad de reintentos del envío a Hacienda (decisiones 0004, 0007 y
// 0021). Los cinco intentos de un trabajo y los dos minutos en que queda tomado están en
// la migración de la cola.

const MINUTO = 60;
const HORA = 60 * MINUTO;

// Un trabajo que falla por la app: la base, Storage o el validador ocupado.
const ESPERA_INICIAL_SEGUNDOS = 30;
const FACTOR_DE_ESPERA = 4;
const ESPERA_MAXIMA_SEGUNDOS = HORA;

/**
 * Cuánto tiempo toma trabajos el procesador en una llamada. pg_net espera 30 segundos la
 * respuesta: se deja de tomar antes, para que el último alcance a terminar.
 */
export const PRESUPUESTO_MS = 25_000;

// Un envío sin respuesta: lo que se espera antes de cada consulta por la clave. Suman diez
// minutos. Si ninguna lo encuentra, se reenvía.
const ESPERAS_TRAS_UN_ENVIO_SEGUNDOS = [20, 40, 80, 160, 300];
const REENVIOS_MAXIMOS = 3;
const PASOS_POR_ENVIO = 1 + ESPERAS_TRAS_UN_ENVIO_SEGUNDOS.length;
const PASOS_DE_ENVIAR = PASOS_POR_ENVIO * (1 + REENVIOS_MAXIMOS);

// Un comprobante recibido. Hacienda tiene tres horas para responder.
const PRIMERA_CONSULTA_SEGUNDOS = 5;
const FACTOR_DE_CONSULTA = 2;
const CONSULTA_MAXIMA_SEGUNDOS = 10 * MINUTO;
const PLAZO_DE_HACIENDA_SEGUNDOS = 3 * HORA;
const CONSULTA_FUERA_DE_PLAZO_SEGUNDOS = HORA;
const FIN_DE_LAS_CONSULTAS_SEGUNDOS = 24 * HORA;

/**
 * Cuánto se espera para reintentar después de que falló el intento `intento`:
 * 30 segundos, 2 minutos, 8 minutos, 32 minutos y, de ahí en adelante, una hora.
 */
export function esperaTrasFallo(intento: number): number {
  const espera = ESPERA_INICIAL_SEGUNDOS * FACTOR_DE_ESPERA ** (intento - 1);
  return Math.min(espera, ESPERA_MAXIMA_SEGUNDOS);
}

/** Si a ese paso de `enviar` le toca mandar el XML. En los demás se consulta por la clave. */
export function tocaEnviar(paso: number): boolean {
  return paso % PASOS_POR_ENVIO === 0;
}

/** Los segundos que se esperan antes de un paso de `enviar`, o `undefined` si no hay más. */
export function esperaDeEnviar(paso: number): number | undefined {
  if (paso >= PASOS_DE_ENVIAR) {
    return undefined;
  }
  return tocaEnviar(paso)
    ? 0
    : ESPERAS_TRAS_UN_ENVIO_SEGUNDOS[(paso % PASOS_POR_ENVIO) - 1];
}

function planDeConsultas(): readonly number[] {
  const esperas: number[] = [];
  let transcurrido = 0;
  while (transcurrido < FIN_DE_LAS_CONSULTAS_SEGUNDOS) {
    const espera =
      transcurrido < PLAZO_DE_HACIENDA_SEGUNDOS
        ? Math.min(
            PRIMERA_CONSULTA_SEGUNDOS * FACTOR_DE_CONSULTA ** esperas.length,
            CONSULTA_MAXIMA_SEGUNDOS,
          )
        : CONSULTA_FUERA_DE_PLAZO_SEGUNDOS;
    esperas.push(espera);
    transcurrido += espera;
  }
  return esperas;
}

const ESPERAS_DE_CONSULTA_SEGUNDOS = planDeConsultas();

/** Los segundos que se esperan antes de un paso de `consultar`, o `undefined` si no hay más. */
export function esperaDeConsultar(paso: number): number | undefined {
  return ESPERAS_DE_CONSULTA_SEGUNDOS[paso];
}
