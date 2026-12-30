/**
 * La factura inventada que se dibuja en la pantalla de entrar. Los montos van escritos
 * como texto: nada de acá se calcula ni se redondea. El emisor y el cliente son los de
 * supabase/seed.sql.
 */
export const FACTURA_DE_EJEMPLO = {
  emisor: { nombre: "Mariana Solís Vargas", identificacion: "100000042" },
  cliente: {
    nombre: "Northfield Ejemplo LLC",
    identificacion: "US000000042",
  },
  lineas: [
    {
      detalle: "Desarrollo de software",
      cantidad: "40 h",
      total: "1 800,00",
    },
    {
      detalle: "Diseño de la página de atención al público",
      cantidad: "12,5 h",
      total: "480,00",
    },
  ],
  total: "USD 2 280,00",
  tipoDeCambio: "₡508,25",
  totalEnColones: "₡1 158 810,00",
};
