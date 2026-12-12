// Aritmética de montos con cinco decimales, los que admite el Anexo 4.4 y los que
// guarda la base en `numeric(18,5)` (decisión 0003). Un monto es un entero BigInt de
// cienmilésimas: 1,5 es 150000n. Ninguna cuenta pasa por un número de JavaScript.

const DECIMALES = 5;

// Cuántas cienmilésimas hay en una unidad.
const ESCALA = 10n ** 5n;

const CIEN = 100n;

// Diez mil millones, en cienmilésimas. El tope es de la app y no del Anexo: el SDK
// recibe los montos como números de JavaScript, que guardan exactas 15 cifras, o sea
// diez enteros y cinco decimales.
const TOPE = 10_000_000_000n * ESCALA;

/**
 * Un monto en cienmilésimas, dentro del tope. La marca existe solo para TypeScript:
 * impide pasar un bigint cualquiera donde va un monto que ya se comprobó. Dos montos
 * se comparan con `===`, `<` y `>`.
 */
export type Monto = bigint & { readonly marca: "Monto" };

export type ResultadoOperacion =
  { ok: true; monto: Monto } | { ok: false; motivo: "fuera-de-rango" };

export type ResultadoLectura =
  ResultadoOperacion | { ok: false; motivo: "formato-invalido" };

function comprobarTope(cienmilesimas: bigint): ResultadoOperacion {
  if (cienmilesimas <= -TOPE || cienmilesimas >= TOPE) {
    return { ok: false, motivo: "fuera-de-rango" };
  }
  return { ok: true, monto: cienmilesimas as Monto };
}

const valorAbsoluto = (valor: bigint) => (valor < 0n ? -valor : valor);

/**
 * Divide y redondea con HALF_UP: la mitad exacta se aleja del cero. La división de
 * BigInt corta los decimales, así que se suma medio divisor antes de dividir. Se
 * trabaja sin signo porque en un negativo esa suma acercaría la mitad al cero.
 */
function dividirRedondeando(numerador: bigint, divisor: bigint): bigint {
  const cociente = (valorAbsoluto(numerador) + divisor / 2n) / divisor;
  return numerador < 0n ? -cociente : cociente;
}

// Signo, enteros y decimales, como los escribe la base.
const FORMATO = /^(-?)(\d+)(?:\.(\d{1,5}))?$/;

/**
 * Lee un monto con punto decimal y hasta cinco decimales. Con más decimales lo
 * rechaza en vez de redondearlo: quien lo escribió tiene que enterarse.
 */
export function desdeTexto(texto: string): ResultadoLectura {
  const partes = FORMATO.exec(texto);
  if (!partes) {
    return { ok: false, motivo: "formato-invalido" };
  }
  const [, signo, enteros, decimales = ""] = partes;
  const cienmilesimas = BigInt(enteros + decimales.padEnd(DECIMALES, "0"));
  return comprobarTope(signo ? -cienmilesimas : cienmilesimas);
}

/** El monto con punto y siempre cinco decimales: «1500.00000». */
export function aTexto(monto: Monto): string {
  const signo = monto < 0n ? "-" : "";
  const absoluto = valorAbsoluto(monto);
  const decimales = String(absoluto % ESCALA).padStart(DECIMALES, "0");
  return `${signo}${absoluto / ESCALA}.${decimales}`;
}

export function sumar(a: Monto, b: Monto): ResultadoOperacion {
  return comprobarTope(a + b);
}

export function restar(a: Monto, b: Monto): ResultadoOperacion {
  return comprobarTope(a - b);
}

/**
 * Multiplica dos valores de hasta cinco decimales, como una cantidad por un precio o
 * un monto por el tipo de cambio.
 */
export function multiplicar(a: Monto, b: Monto): ResultadoOperacion {
  return comprobarTope(dividirRedondeando(a * b, ESCALA));
}

/**
 * El porcentaje de un monto: con una tarifa de 13, el 13 %. Divide una sola vez.
 * Redondear primero `monto × tarifa` y después el resultado entre cien puede dar una
 * cienmilésima de diferencia.
 */
export function porcentaje(monto: Monto, tarifa: Monto): ResultadoOperacion {
  return comprobarTope(dividirRedondeando(monto * tarifa, ESCALA * CIEN));
}
