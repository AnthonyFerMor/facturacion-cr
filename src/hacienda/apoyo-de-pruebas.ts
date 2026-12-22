// Lo que comparten las pruebas de la pasarela: una factura firmada y un lugar en memoria
// para lo que recibe el simulador. La app no usa este archivo.

import { randomInt } from "node:crypto";

import { buildFacturaExportacionXml, signXml } from "@dojocoding/hacienda-sdk";

import { armarClave, armarConsecutivo } from "@/dominio/clave";
import type { TipoDeIdentificacion } from "@/dominio/identificacion";

import type { ComprobanteFirmado } from "./pasarela";
import type { Recepcion, RecepcionesSimuladas } from "./pasarela-simulada";

/** Quién emite y con qué llave firma. */
export type Firmante = {
  tipo: TipoDeIdentificacion;
  numero: string;
  actividad: string;
  llave: Buffer;
  pin: string;
};

const CLIENTE_COMUN = "US000000042";
const SEIS_HORAS_MS = 6 * 60 * 60 * 1000;

// Con credenciales, estas facturas llegan a Hacienda: la última sucursal y la última
// terminal no chocan con los consecutivos del emisor.
const SUCURSAL = "999";
const TERMINAL = "99999";
const NUMERO_MAXIMO = 9_999_999_999;

/** Una factura de exportación de una línea de cien dólares. Cada llamada da otra clave. */
export async function firmarFactura(
  firmante: Firmante,
  cliente: string = CLIENTE_COMUN,
): Promise<ComprobanteFirmado> {
  const emision = new Date();
  const resultadoConsecutivo = armarConsecutivo({
    sucursal: SUCURSAL,
    terminal: TERMINAL,
    tipo: "09",
    numero: randomInt(1, NUMERO_MAXIMO),
  });
  if (!resultadoConsecutivo.ok) {
    throw new Error(resultadoConsecutivo.motivo);
  }
  const { consecutivo } = resultadoConsecutivo;
  const resultadoClave = armarClave({
    emision,
    identificacionEmisor: firmante.numero,
    consecutivo,
    situacion: "1",
    codigoDeSeguridad: "12345678",
  });
  if (!resultadoClave.ok) {
    throw new Error(resultadoClave.motivo);
  }
  const { clave } = resultadoClave;

  const enCostaRica = new Date(emision.getTime() - SEIS_HORAS_MS).toISOString();
  const fechaEmision = `${enCostaRica.slice(0, "AAAA-MM-DDTHH:MM:SS".length)}-06:00`;
  const emisor = { tipo: firmante.tipo, numero: firmante.numero };
  const exenta = { codigo: "01", codigoTarifaIVA: "10" } as const;

  const xml = buildFacturaExportacionXml({
    clave,
    proveedorSistemas: firmante.numero,
    codigoActividadEmisor: firmante.actividad,
    numeroConsecutivo: consecutivo,
    fechaEmision,
    emisor: {
      nombre: "Persona Núñez de Ejemplo",
      identificacion: emisor,
      ubicacion: {
        provincia: "1",
        canton: "01",
        distrito: "01",
        otrasSenas: "Dirección inventada",
      },
      correoElectronico: "emisor@ejemplo.test",
    },
    receptor: {
      nombre: "Ejemplo & Sons <LLC>",
      identificacion: { tipo: "05", numero: cliente },
    },
    condicionVenta: "01",
    detalleServicio: [
      {
        numeroLinea: 1,
        codigoCabys: "8314300000000",
        cantidad: 1,
        unidadMedida: "h",
        detalle: "Diseño de software",
        precioUnitario: 100,
        montoTotal: 100,
        subTotal: 100,
        impuesto: [{ ...exenta, tarifa: 0, monto: 0 }],
        montoTotalLinea: 100,
      },
    ],
    resumenFactura: {
      codigoTipoMoneda: { codigoMoneda: "USD", tipoCambio: 508.25 },
      totalServExentos: 100,
      totalExento: 100,
      totalVenta: 100,
      totalVentaNeta: 100,
      totalDesgloseImpuesto: [{ ...exenta, totalMontoImpuesto: 0 }],
      totalImpuesto: 0,
      medioPago: [{ tipoMedioPago: "04", totalMedioPago: 100 }],
      totalComprobante: 100,
    },
  });
  return {
    clave,
    fechaEmision,
    emisor,
    xml: await signXml(xml, firmante.llave, firmante.pin),
  };
}

export function recepcionesEnMemoria(): RecepcionesSimuladas {
  const recibidas = new Map<string, Recepcion>();
  return {
    async guardar(recepcion) {
      if (recibidas.has(recepcion.clave)) {
        return false;
      }
      recibidas.set(recepcion.clave, recepcion);
      return true;
    },
    async buscar(clave) {
      return recibidas.get(clave) ?? null;
    },
  };
}
