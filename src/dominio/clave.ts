// Los dos números que identifican un comprobante, según la nota 3 del Anexo 4.4: el
// consecutivo de 20 dígitos y la clave de 50, que lo lleva adentro.

import { diaDeCostaRica } from "./fechas";

// El SDK rechaza una sucursal o una terminal en cero al validar el comprobante,
// aunque la tabla `emisores` las deja guardar.
const SUCURSAL = /^(?!000)\d{3}$/;
const TERMINAL = /^(?!00000)\d{5}$/;

// 09 es factura de exportación y 03, nota de crédito: los tipos que emite la app.
const TIPO_DE_COMPROBANTE = /^(09|03)$/;

/** El tipo de la factura de exportación, dentro del consecutivo. */
export const TIPO_EXPORTACION = "09";

/** El tipo de la nota de crédito. */
export const TIPO_NOTA_DE_CREDITO = "03";

const DIGITOS_DEL_NUMERO = 10;
const NUMERO_MAXIMO = 9_999_999_999;

/** El número del primer comprobante, como va en el consecutivo: se cuenta desde 1 (decisión 0006). */
export const PRIMER_NUMERO = "1".padStart(DIGITOS_DEL_NUMERO, "0");

export type ResultadoConsecutivo =
  | { ok: true; consecutivo: string }
  | {
      ok: false;
      motivo:
        | "sucursal-invalida"
        | "terminal-invalida"
        | "tipo-invalido"
        | "numero-fuera-de-rango";
    };

/** Arma el consecutivo: sucursal (3), terminal (5), tipo (2) y número (10). */
export function armarConsecutivo(datos: {
  sucursal: string;
  terminal: string;
  tipo: string;
  numero: number;
}): ResultadoConsecutivo {
  const { sucursal, terminal, tipo, numero } = datos;
  if (!SUCURSAL.test(sucursal)) {
    return { ok: false, motivo: "sucursal-invalida" };
  }
  if (!TERMINAL.test(terminal)) {
    return { ok: false, motivo: "terminal-invalida" };
  }
  if (!TIPO_DE_COMPROBANTE.test(tipo)) {
    return { ok: false, motivo: "tipo-invalido" };
  }
  if (!Number.isInteger(numero) || numero < 1 || numero > NUMERO_MAXIMO) {
    return { ok: false, motivo: "numero-fuera-de-rango" };
  }
  const relleno = String(numero).padStart(DIGITOS_DEL_NUMERO, "0");
  return { ok: true, consecutivo: `${sucursal}${terminal}${tipo}${relleno}` };
}

// Un grupo por parte: sucursal, terminal, tipo y número.
const PARTES_DEL_CONSECUTIVO = /^(\d{3})(\d{5})(\d{2})(\d{10})$/;

export type PartesDelConsecutivo = {
  sucursal: string;
  terminal: string;
  tipo: string;
  numero: string;
};

/** Separa un consecutivo en sus cuatro partes para mostrarlo, o `null` si no son 20 dígitos. */
export function partirConsecutivo(
  consecutivo: string,
): PartesDelConsecutivo | null {
  const grupos = PARTES_DEL_CONSECUTIVO.exec(consecutivo);
  if (!grupos) {
    return null;
  }
  const [, sucursal, terminal, tipo, numero] = grupos;
  return { sucursal, terminal, tipo, numero };
}

const PAIS = "506";

// El formato de cada tipo de cédula lo revisa `identificacion.ts`.
const IDENTIFICACION_DEL_EMISOR = /^\d{9,12}$/;
const DIGITOS_DEL_EMISOR = 12;

// Sus partes las revisa `armarConsecutivo`.
const CONSECUTIVO = /^\d{20}$/;

// 1 normal, 2 contingencia, 3 sin internet.
const SITUACION = /^[123]$/;

const CODIGO_DE_SEGURIDAD = /^\d{8}$/;

export type ResultadoClave =
  | { ok: true; clave: string }
  | {
      ok: false;
      motivo:
        | "fecha-invalida"
        | "identificacion-invalida"
        | "consecutivo-invalido"
        | "situacion-invalida"
        | "codigo-de-seguridad-invalido";
    };

/**
 * Arma la clave con datos que ya están guardados: los mismos datos dan siempre la
 * misma clave. El código de seguridad entra hecho porque, si se sorteara acá, un
 * reintento armaría otra.
 *
 * `emision` tiene que ser el mismo instante que va en FechaEmision del XML: el día
 * de la clave se compara con el de ese campo.
 */
export function armarClave(datos: {
  emision: Date;
  identificacionEmisor: string;
  consecutivo: string;
  situacion: string;
  codigoDeSeguridad: string;
}): ResultadoClave {
  const { identificacionEmisor, consecutivo, situacion, codigoDeSeguridad } =
    datos;
  const emision = diaDeCostaRica(datos.emision);
  if (!emision.ok) {
    return emision;
  }
  if (!IDENTIFICACION_DEL_EMISOR.test(identificacionEmisor)) {
    return { ok: false, motivo: "identificacion-invalida" };
  }
  if (!CONSECUTIVO.test(consecutivo)) {
    return { ok: false, motivo: "consecutivo-invalido" };
  }
  if (!SITUACION.test(situacion)) {
    return { ok: false, motivo: "situacion-invalida" };
  }
  if (!CODIGO_DE_SEGURIDAD.test(codigoDeSeguridad)) {
    return { ok: false, motivo: "codigo-de-seguridad-invalido" };
  }
  const [anio, mes, dia] = emision.dia.split("-");
  const fecha = `${dia}${mes}${anio.slice(-2)}`;
  const emisor = identificacionEmisor.padStart(DIGITOS_DEL_EMISOR, "0");
  return {
    ok: true,
    clave: `${PAIS}${fecha}${emisor}${consecutivo}${situacion}${codigoDeSeguridad}`,
  };
}

// Un grupo por parte, en el orden del Anexo: país, fecha, emisor, consecutivo,
// situación y código de seguridad.
const PARTES_DE_LA_CLAVE = /^(506)(\d{6})(\d{12})(\d{20})([123])(\d{8})$/;

export type PartesDeLaClave = {
  pais: string;
  /** Día, mes y año con dos dígitos cada uno: «101226». */
  fecha: string;
  /** Con los ceros que la completan a 12 dígitos. */
  emisor: string;
  consecutivo: string;
  situacion: string;
  codigoDeSeguridad: string;
};

export type ResultadoPartes =
  | { ok: true; partes: PartesDeLaClave }
  | { ok: false; motivo: "clave-invalida" };

/**
 * Separa una clave en sus seis partes para mostrarla. Comprueba la forma, no que la
 * fecha exista en el calendario.
 */
export function partirClave(clave: string): ResultadoPartes {
  const grupos = PARTES_DE_LA_CLAVE.exec(clave);
  if (!grupos) {
    return { ok: false, motivo: "clave-invalida" };
  }
  const [, pais, fecha, emisor, consecutivo, situacion, codigoDeSeguridad] =
    grupos;
  return {
    ok: true,
    partes: { pais, fecha, emisor, consecutivo, situacion, codigoDeSeguridad },
  };
}
