import type { Metadata } from "next";
import { Suspense } from "react";

import { Pagina } from "@/componentes/pagina";
import { TARIFA_PROPUESTA } from "@/dominio/factura-de-exportacion";
import type { ValoresDelBorrador } from "@/servidor/comprobantes/esquema";
import { clienteConSesion } from "@/servidor/supabase/cliente";

import estilos from "../facturas.module.css";
import { LlenarFactura } from "../llenar";

export const metadata: Metadata = { title: "Nueva factura · Facturación CR" };

/** Una factura sin datos, con el lugar de su primera línea. */
const FACTURA_NUEVA: ValoresDelBorrador = {
  cliente_id: "",
  lineas: [
    {
      clave: "1",
      codigo_cabys: "",
      detalle: "",
      unidad_medida: "",
      cantidad: "",
      precio_unitario: "",
      codigo_tarifa: TARIFA_PROPUESTA,
    },
  ],
};

export default function PaginaNuevaFactura() {
  return (
    <Pagina
      titulo="Nueva factura"
      descripcion="Factura electrónica de exportación, en dólares"
      volver={{ href: "/facturas", texto: "Volver a facturas" }}
    >
      <Suspense fallback={<p className={estilos.texto}>Cargando…</p>}>
        <FormularioNuevo />
      </Suspense>
    </Pagina>
  );
}

// Lee lo que se puede elegir en cada solicitud; por eso va dentro de <Suspense>.
async function FormularioNuevo() {
  const { supabase } = await clienteConSesion();
  return <LlenarFactura supabase={supabase} inicial={FACTURA_NUEVA} />;
}
