import type { ComprobanteParaPdf } from "./documento";

/**
 * Un comprobante inventado para probar la librería de PDF. Los montos van escritos
 * como texto: nada de acá se calcula ni se redondea. El emisor y el cliente son los de
 * supabase/seed.sql.
 */
export const COMPROBANTE_DE_PRUEBA: ComprobanteParaPdf = {
  clave: "50611122600010000004200100001090000000001148210357",
  fecha: "11/12/2026",
  emisor: { nombre: "Mariana Solís Vargas", identificacion: "100000042" },
  cliente: {
    nombre: "Northfield Ejemplo LLC",
    identificacion: "US000000042",
  },
  lineas: [
    {
      detalle: "Desarrollo de software",
      cantidad: "40 h",
      precio: "45,00",
      total: "1 800,00",
    },
    {
      detalle: "Diseño de la página de atención al público",
      cantidad: "12,5 h",
      precio: "38,40",
      total: "480,00",
    },
  ],
  total: "USD 2 280,00",
  tipoDeCambio: "₡508,25",
  totalEnColones: "₡1 158 810,00",
};
