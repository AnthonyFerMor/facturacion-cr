import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Aviso } from "@/componentes/aviso";
import { Pagina } from "@/componentes/pagina";
import { leerFactura } from "@/servidor/comprobantes/factura";
import { esId } from "@/servidor/formulario";
import { clienteConSesion } from "@/servidor/supabase/cliente";

import { precioParaEditar } from "../../../servicios/precio";
import { cantidadEnTexto } from "../../cifras";
import estilos from "../../facturas.module.css";
import { LlenarFactura } from "../../llenar";

export const metadata: Metadata = { title: "Editar factura · Facturación CR" };

export default function PaginaEditarFactura({
  params,
}: PageProps<"/facturas/[id]/editar">) {
  return (
    <Pagina
      titulo="Editar factura"
      descripcion="Factura electrónica de exportación, en dólares"
      volver={{ href: "/facturas", texto: "Volver a facturas" }}
    >
      <Suspense
        fallback={<p className={estilos.texto}>Cargando el borrador…</p>}
      >
        <BorradorParaEditar params={params} />
      </Suspense>
    </Pagina>
  );
}

// Lee el borrador en cada solicitud; por eso va dentro de <Suspense>.
async function BorradorParaEditar({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase } = await clienteConSesion();
  const lectura = esId(id) ? await leerFactura(supabase, id) : null;
  if (lectura?.ok === false) {
    return (
      <Aviso>
        No se pudo cargar el borrador. Recargue la página en un momento.
      </Aviso>
    );
  }
  const factura = lectura?.factura;
  if (!factura) {
    return <Aviso>Esa factura no existe. Vuelva a la lista de facturas.</Aviso>;
  }
  if (factura.estado !== "borrador") {
    return (
      <p className={estilos.texto}>
        Esta factura ya se emitió y no se puede cambiar.{" "}
        <Link href={`/facturas/${id}`}>Ver la factura</Link>
      </p>
    );
  }

  return (
    <LlenarFactura
      supabase={supabase}
      id={id}
      inicial={{
        cliente_id: factura.cliente.id,
        lineas: factura.lineas.map(({ numero, ...linea }) => ({
          ...linea,
          clave: String(numero),
          cantidad: cantidadEnTexto(linea.cantidad, false),
          precio_unitario: precioParaEditar(Number(linea.precio_unitario)),
        })),
      }}
    />
  );
}
