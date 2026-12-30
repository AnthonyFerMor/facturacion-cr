// Comprobantes emitidos para las pruebas, como los devuelve la base, con los montos que
// calcula el dominio. La app no usa este archivo.

import {
  calcularLinea,
  calcularResumen,
  type LineaCalculada,
  TARIFA_EXENTA,
} from "@/dominio/factura-de-exportacion";
import { aTexto, desdeTexto, type Monto } from "@/dominio/montos";

import type { ComprobanteEmitido } from "./armado";

export type LineaDePrueba = {
  cantidad: string;
  precio: string;
  detalle?: string;
  unidad?: string;
  cabys?: string;
};

function dato<T extends { ok: true } | { ok: false; motivo: string }>(
  resultado: T,
): Extract<T, { ok: true }> {
  if (!resultado.ok) {
    throw new Error(resultado.motivo);
  }
  return resultado as Extract<T, { ok: true }>;
}

/** Un monto como lo da la base: el cliente de Supabase lee `numeric` como number. */
const deLaBase = (monto: Monto) => Number(aTexto(monto));

/** Los montos que calcula el dominio para unas líneas. */
export function calcular(lineas: readonly LineaDePrueba[]) {
  const calculadas: LineaCalculada[] = lineas.map(
    ({ cantidad, precio }) =>
      dato(
        calcularLinea({
          cantidad: dato(desdeTexto(cantidad)).monto,
          precioUnitario: dato(desdeTexto(precio)).monto,
          codigoTarifa: TARIFA_EXENTA,
        }),
      ).linea,
  );
  return { calculadas, resumen: dato(calcularResumen(calculadas)).resumen };
}

/** Un comprobante emitido con esas líneas. Lo que no se cambia es de un caso común. */
export function comprobanteEmitido(
  lineas: readonly LineaDePrueba[] = [{ cantidad: "2", precio: "50" }],
  cambios: Partial<ComprobanteEmitido> = {},
): ComprobanteEmitido {
  const { calculadas, resumen } = calcular(lineas);
  const id = "c0000000-0000-4000-8000-000000000001";
  return {
    id,
    emisor_id: "e0000000-0000-4000-8000-000000000001",
    cliente_id: "d0000000-0000-4000-8000-000000000001",
    estado: "en_cola",
    tipo: "09",
    moneda: "USD",
    situacion: "1",
    referencia: null,
    creado_en: "2026-12-10T15:00:00+00:00",
    ambiente: "simulado",
    consecutivo: "00100001090000000001",
    fecha_emision: "2026-12-10T16:05:09.123456+00:00",
    codigo_seguridad: "12345678",
    tipo_cambio: 508.25,
    emisor_tipo_identificacion: "01",
    emisor_numero_identificacion: "100000042",
    emisor_nombre: "Mariana Solís Vargas",
    emisor_correo: "mariana@ejemplo.test",
    emisor_codigo_postal: "11501",
    emisor_otras_senas: "Calle inventada, casa 42",
    emisor_actividad_economica: "6201.0",
    receptor_tipo_identificacion: "05",
    receptor_numero_identificacion: "US000000042",
    receptor_nombre: "Northfield Ejemplo LLC",
    receptor_correo: "pagos@northfield-ejemplo.test",
    receptor_otras_senas: "500 Example Street, Austin, TX 78701",
    total_serv_exentos: deLaBase(resumen.totalServExentos),
    total_exento: deLaBase(resumen.totalExento),
    total_venta: deLaBase(resumen.totalVenta),
    total_venta_neta: deLaBase(resumen.totalVentaNeta),
    total_impuesto: deLaBase(resumen.totalImpuesto),
    total_comprobante: deLaBase(resumen.totalComprobante),
    clave: null,
    mensaje: null,
    lineas: calculadas.map((calculada, posicion) => ({
      comprobante_id: id,
      numero: posicion + 1,
      codigo_cabys: lineas[posicion].cabys ?? "8314300000000",
      detalle: lineas[posicion].detalle ?? "Desarrollo de software",
      unidad_medida: lineas[posicion].unidad ?? "h",
      cantidad: Number(lineas[posicion].cantidad),
      precio_unitario: Number(lineas[posicion].precio),
      codigo_tarifa: TARIFA_EXENTA,
      monto_total: deLaBase(calculada.montoTotal),
      sub_total: deLaBase(calculada.subTotal),
      tarifa: deLaBase(calculada.impuesto.tarifa),
      impuesto: deLaBase(calculada.impuesto.monto),
      monto_total_linea: deLaBase(calculada.montoTotalLinea),
    })),
    ...cambios,
  };
}
