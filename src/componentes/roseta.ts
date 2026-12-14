/**
 * El trazado de un sello de guilloché, como el de los billetes y los timbres: tres
 * bandas de curvas que se cruzan. La forma sale del texto que recibe, así que una
 * misma identificación da siempre el mismo sello y dos distintas, sellos distintos.
 * Es un adorno para reconocer de un vistazo: no es una firma ni comprueba nada.
 */

/** El lado del lienzo. Las coordenadas van sin decimales para que el trazo pese poco. */
export const LADO = 1000;
const CENTRO = LADO / 2;

/** La semilla del sello de la app, para una pantalla que no es de nadie en particular. */
export const SELLO_DE_LA_APP = "Facturación CR";

/**
 * Cuánto dibujo lleva: `fino` para un sello grande, `medio` para un timbre y `simple`
 * para uno del alto de una fila.
 */
export type Detalle = "fino" | "medio" | "simple";

/** Una curva cerrada y los giros, en grados, con que se repite alrededor del centro. */
export type Banda = { trazo: string; giros: number[] };

// Las copias de cada banda, de afuera hacia adentro. En chico, muchas curvas juntas se
// empastan y todos los sellos se parecen. En `fino` las decide la semilla.
const COPIAS = { medio: [3, 4, 2], simple: [2, 2, 1] } as const;

const PUNTOS_POR_LOBULO = 14;
const PUNTOS_MINIMOS = 180;

export function roseta(semilla: string, detalle: Detalle = "fino"): Banda[] {
  const entre = sorteo(semilla);
  const afuera = {
    radio: 400,
    amplitud: entre(50, 85),
    lobulos: entre(10, 22),
    copias: entre(5, 7),
    armonico: entre(0, 5) / 10,
  };
  const medio = {
    radio: 250,
    amplitud: entre(60, 110),
    lobulos: entre(5, 11),
    copias: entre(6, 9),
    armonico: entre(0, 4) / 10,
  };
  const adentro = {
    radio: 95,
    amplitud: entre(40, 62),
    lobulos: entre(6, 14),
    copias: entre(4, 6),
    armonico: 0,
  };
  const bandas = [afuera, medio, adentro];
  if (detalle === "fino") {
    return bandas.map(banda);
  }
  return bandas.map((medidas, i) =>
    banda({ ...medidas, copias: COPIAS[detalle][i] ?? medidas.copias }),
  );
}

function banda({
  radio,
  amplitud,
  lobulos,
  copias,
  armonico,
}: {
  radio: number;
  amplitud: number;
  lobulos: number;
  copias: number;
  armonico: number;
}): Banda {
  const total = Math.max(lobulos * PUNTOS_POR_LOBULO, PUNTOS_MINIMOS);
  const puntos = Array.from({ length: total }, (_, i) => {
    const angulo = (i / total) * 2 * Math.PI;
    const onda =
      (Math.cos(lobulos * angulo) + armonico * Math.cos(3 * lobulos * angulo)) /
      (1 + armonico);
    const distancia = radio + amplitud * onda;
    const x = Math.round(CENTRO + distancia * Math.cos(angulo));
    const y = Math.round(CENTRO + distancia * Math.sin(angulo));
    return `${x} ${y}`;
  });
  const paso = 360 / (lobulos * copias);
  return {
    trazo: `M${puntos.join("L")}Z`,
    giros: Array.from({ length: copias }, (_, i) =>
      Number((i * paso).toFixed(3)),
    ),
  };
}

/** Enteros al azar que dependen solo del texto: FNV-1a para empezar y xorshift para seguir. */
function sorteo(semilla: string) {
  let estado = 2166136261;
  for (const letra of semilla) {
    estado ^= letra.codePointAt(0) ?? 0;
    estado = Math.imul(estado, 16777619);
  }
  // xorshift se queda pegado en cero.
  estado ||= 1;
  return (minimo: number, maximo: number) => {
    estado ^= estado << 13;
    estado ^= estado >>> 17;
    estado ^= estado << 5;
    return minimo + ((estado >>> 0) % (maximo - minimo + 1));
  };
}
