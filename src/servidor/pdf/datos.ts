// Pasa un comprobante emitido a los textos de su PDF. Solo da formato: cada monto sale de
// la base como lo dejó `emitir_comprobante`, sin ninguna cuenta.

import {
  NOMBRE_DE_LA_CONDICION_DE_VENTA,
  NOMBRE_DE_LA_TARIFA,
  NOMBRE_DEL_MEDIO_DE_PAGO,
} from "@/dominio/factura-de-exportacion";
import { fechaHoraDeCostaRica } from "@/dominio/fechas";
import {
  EXTRANJERO_NO_DOMICILIADO,
  tipoDeIdentificacion,
} from "@/dominio/identificacion";
import { unidadDeServicio } from "@/dominio/unidades-de-medida";
import type { ComprobanteEmitido } from "@/hacienda/armado";

import type { ComprobanteParaPdf } from "./documento";

// El formato de docs/diseno.md. Un monto con más de dos decimales los muestra todos, hasta
// los cinco que guarda la base: redondeado, ya no sería el del comprobante.
const MONTO = new Intl.NumberFormat("es-CR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 5,
});
const CANTIDAD = new Intl.NumberFormat("es-CR", { maximumFractionDigits: 3 });

/** «10/12/2026 10:05:09», en hora de Costa Rica como en el XML. */
function fechaDeEmision(instante: string): string {
  const local = fechaHoraDeCostaRica(new Date(instante));
  if (!local.ok) {
    throw new Error(`El PDF no se puede armar: ${local.motivo}`);
  }
  const [fecha, hora] = local.fechaHora.split("T");
  const [anio, mes, dia] = fecha.split("-");
  return `${dia}/${mes}/${anio} ${hora.slice(0, "HH:MM:SS".length)}`;
}

/** Los textos del PDF. Los códigos del Anexo van con su descripción. */
export function datosDelPdf(
  comprobante: ComprobanteEmitido,
  clave: string,
): ComprobanteParaPdf {
  const tipoDelEmisor = tipoDeIdentificacion(
    comprobante.emisor_tipo_identificacion,
  );
  return {
    simulado: comprobante.ambiente === "simulado",
    clave,
    consecutivo: comprobante.consecutivo,
    fecha: fechaDeEmision(comprobante.fecha_emision),
    emisor: {
      nombre: comprobante.emisor_nombre,
      tipoDeIdentificacion: tipoDelEmisor?.nombre ?? "Identificación",
      identificacion: comprobante.emisor_numero_identificacion,
      correo: comprobante.emisor_correo,
      direccion: comprobante.emisor_otras_senas,
      codigoPostal: comprobante.emisor_codigo_postal,
      actividad: comprobante.emisor_actividad_economica,
    },
    cliente: {
      nombre: comprobante.receptor_nombre,
      // La base solo admite el tipo 05.
      tipoDeIdentificacion: EXTRANJERO_NO_DOMICILIADO.nombre,
      identificacion: comprobante.receptor_numero_identificacion,
      correo: comprobante.receptor_correo,
      direccion: comprobante.receptor_otras_senas,
    },
    condicionDeVenta: NOMBRE_DE_LA_CONDICION_DE_VENTA,
    medioDePago: NOMBRE_DEL_MEDIO_DE_PAGO,
    moneda: comprobante.moneda,
    tipoDeCambio: `₡${MONTO.format(comprobante.tipo_cambio)}`,
    // La base solo admite la tarifa exenta (decisión 0016).
    tarifa: NOMBRE_DE_LA_TARIFA,
    lineas: comprobante.lineas.map((linea) => ({
      cabys: linea.codigo_cabys,
      detalle: linea.detalle,
      unidad:
        unidadDeServicio(linea.unidad_medida)?.nombre ?? linea.unidad_medida,
      cantidad: CANTIDAD.format(linea.cantidad),
      precio: MONTO.format(linea.precio_unitario),
      total: MONTO.format(linea.monto_total_linea),
    })),
    serviciosExentos: MONTO.format(comprobante.total_serv_exentos),
    venta: MONTO.format(comprobante.total_venta),
    ventaNeta: MONTO.format(comprobante.total_venta_neta),
    impuesto: MONTO.format(comprobante.total_impuesto),
    total: `${comprobante.moneda} ${MONTO.format(comprobante.total_comprobante)}`,
  };
}
