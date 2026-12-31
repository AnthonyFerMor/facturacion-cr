// Arma con el SDK el XML de una factura de exportación o de una nota de crédito, a partir
// del comprobante emitido (decisión 0002). No calcula nada: los montos salen de la base como
// quedaron al emitirlo. La base los da como number, que guarda exactas las quince cifras que
// admite la app (decisión 0003), y con ese number no se hace ninguna cuenta.

import {
  buildFacturaExportacionXml,
  buildNotaCreditoXml,
} from "@dojocoding/hacienda-sdk";

import { armarClave, TIPO_NOTA_DE_CREDITO } from "@/dominio/clave";
import type { EstadoDelComprobante } from "@/dominio/estados";
import {
  CONDICION_DE_VENTA,
  IVA,
  MEDIO_DE_PAGO,
  TARIFA_EXENTA,
} from "@/dominio/factura-de-exportacion";
import { fechaHoraDeCostaRica } from "@/dominio/fechas";
import type { TipoDeIdentificacion } from "@/dominio/identificacion";
import {
  type Referencia,
  referenciaParaAnular,
  referenciaParaReemitir,
} from "@/dominio/referencia";
import type { Tables } from "@/servidor/supabase/tipos";

import type { ComprobanteFirmado } from "./pasarela";

type SinNulos<T> = { [Campo in keyof T]: NonNullable<T[Campo]> };

type FilaDeComprobante = Tables<"comprobantes">;
type PuedeFaltar = "clave" | "mensaje" | "receptor_otras_senas";

/** Un comprobante que ya no es borrador: la base garantiza los datos que no son nulos. */
export type ComprobanteEmitido = SinNulos<
  Omit<FilaDeComprobante, PuedeFaltar | "referencia_id">
> &
  Pick<FilaDeComprobante, PuedeFaltar> & {
    /** En el orden en que van en la factura. */
    lineas: SinNulos<Tables<"lineas_comprobante">>[];
    /** El que anula, si es una nota de crédito, o el rechazado que reemplaza. */
    referencia: SinNulos<
      Pick<FilaDeComprobante, "tipo" | "estado" | "clave" | "fecha_emision">
    > | null;
  };

/** Lo mismo que un comprobante firmado, con el XML todavía sin firma. */
export type ComprobanteArmado = Omit<ComprobanteFirmado, "xml"> & {
  xmlSinFirma: string;
};

type FacturaDelSdk = Parameters<typeof buildFacturaExportacionXml>[0];
type LineaDelSdk = FacturaDelSdk["detalleServicio"][number];
type ImpuestoDelSdk = LineaDelSdk["impuesto"][number];

// Provincia (1 dígito), cantón (2) y distrito (2). La base revisa que tenga esa forma.
const CODIGO_POSTAL = /^(\d)(\d{2})(\d{2})$/;

/** El dato de un resultado del dominio. Con un comprobante emitido no falla nunca. */
function sinFalla<T extends { ok: true } | { ok: false; motivo: string }>(
  resultado: T,
): Extract<T, { ok: true }> {
  if (!resultado.ok) {
    throw new Error(`El comprobante no se puede armar: ${resultado.motivo}`);
  }
  return resultado as Extract<T, { ok: true }>;
}

function ubicacion(comprobante: ComprobanteEmitido) {
  const partes = CODIGO_POSTAL.exec(comprobante.emisor_codigo_postal);
  if (!partes) {
    throw new Error("El comprobante no se puede armar: codigo-postal-invalido");
  }
  const [, provincia, canton, distrito] = partes;
  return {
    provincia,
    canton,
    distrito,
    otrasSenas: comprobante.emisor_otras_senas,
  };
}

/** Una como mucho: la app no emite un comprobante que se refiera a dos. */
function referencias({ tipo, referencia }: ComprobanteEmitido): Referencia[] {
  if (!referencia) {
    return [];
  }
  const referir =
    tipo === TIPO_NOTA_DE_CREDITO
      ? referenciaParaAnular
      : referenciaParaReemitir;
  const resultado = referir({
    tipo: referencia.tipo,
    estado: referencia.estado as EstadoDelComprobante,
    clave: referencia.clave,
    emision: new Date(referencia.fecha_emision),
  });
  return [sinFalla(resultado).referencia];
}

function linea(datos: ComprobanteEmitido["lineas"][number]): LineaDelSdk {
  return {
    numeroLinea: datos.numero,
    codigoCabys: datos.codigo_cabys,
    cantidad: datos.cantidad,
    unidadMedida: datos.unidad_medida as LineaDelSdk["unidadMedida"],
    detalle: datos.detalle,
    precioUnitario: datos.precio_unitario,
    montoTotal: datos.monto_total,
    subTotal: datos.sub_total,
    impuesto: [
      {
        codigo: IVA,
        codigoTarifaIVA:
          datos.codigo_tarifa as ImpuestoDelSdk["codigoTarifaIVA"],
        tarifa: datos.tarifa,
        monto: datos.impuesto,
      },
    ],
    montoTotalLinea: datos.monto_total_linea,
  };
}

/** Lo que Hacienda pide al lado del XML. Sale de los datos guardados, sin armar nada. */
export function datosDelEnvio(
  comprobante: ComprobanteEmitido,
): Omit<ComprobanteFirmado, "xml"> {
  const emision = new Date(comprobante.fecha_emision);
  const { clave } = sinFalla(
    armarClave({
      emision,
      identificacionEmisor: comprobante.emisor_numero_identificacion,
      consecutivo: comprobante.consecutivo,
      situacion: comprobante.situacion,
      codigoDeSeguridad: comprobante.codigo_seguridad,
    }),
  );
  const { fechaHora: fechaEmision } = sinFalla(fechaHoraDeCostaRica(emision));
  return {
    clave,
    fechaEmision,
    emisor: {
      tipo: comprobante.emisor_tipo_identificacion as TipoDeIdentificacion,
      numero: comprobante.emisor_numero_identificacion,
    },
  };
}

/**
 * El XML sin firmar, con los datos que Hacienda pide a su lado. El mismo comprobante da
 * siempre el mismo XML. Un comprobante emitido se puede armar siempre: si no, lanza.
 */
export function armarXml(comprobante: ComprobanteEmitido): ComprobanteArmado {
  const datos = datosDelEnvio(comprobante);
  const { clave, fechaEmision, emisor } = datos;

  const armar =
    comprobante.tipo === TIPO_NOTA_DE_CREDITO
      ? buildNotaCreditoXml
      : buildFacturaExportacionXml;
  const xmlSinFirma = armar({
    clave,
    // En un sistema de uso propio, el Anexo pide la identificación del mismo emisor.
    proveedorSistemas: emisor.numero,
    codigoActividadEmisor: comprobante.emisor_actividad_economica,
    numeroConsecutivo: comprobante.consecutivo,
    fechaEmision,
    emisor: {
      nombre: comprobante.emisor_nombre,
      identificacion: emisor,
      ubicacion: ubicacion(comprobante),
      correoElectronico: comprobante.emisor_correo,
    },
    receptor: {
      nombre: comprobante.receptor_nombre,
      identificacion: {
        // Una exportación solo admite el 05, «Extranjero No Domiciliado»: la base lo exige.
        tipo: comprobante.receptor_tipo_identificacion as "05",
        numero: comprobante.receptor_numero_identificacion,
      },
      otrasSenasExtranjero: comprobante.receptor_otras_senas ?? undefined,
      correoElectronico: comprobante.receptor_correo,
    },
    condicionVenta: CONDICION_DE_VENTA,
    detalleServicio: comprobante.lineas.map(linea),
    resumenFactura: {
      codigoTipoMoneda: {
        // La base solo admite dólares.
        codigoMoneda: comprobante.moneda as "USD",
        tipoCambio: comprobante.tipo_cambio,
      },
      totalServExentos: comprobante.total_serv_exentos,
      totalExento: comprobante.total_exento,
      totalVenta: comprobante.total_venta,
      totalVentaNeta: comprobante.total_venta_neta,
      // Un renglón por código de tarifa. Hay uno solo: el 10 (decisión 0016).
      totalDesgloseImpuesto: [
        {
          codigo: IVA,
          codigoTarifaIVA: TARIFA_EXENTA,
          totalMontoImpuesto: comprobante.total_impuesto,
        },
      ],
      totalImpuesto: comprobante.total_impuesto,
      medioPago: [
        {
          tipoMedioPago: MEDIO_DE_PAGO,
          totalMedioPago: comprobante.total_comprobante,
        },
      ],
      totalComprobante: comprobante.total_comprobante,
    },
    informacionReferencia: referencias(comprobante),
  });
  return { ...datos, xmlSinFirma };
}
