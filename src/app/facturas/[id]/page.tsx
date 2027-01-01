import type { Metadata } from "next";
import { Suspense } from "react";

import { Aviso } from "@/componentes/aviso";
import { Cabeza, Pagina } from "@/componentes/pagina";
import { PorVisita } from "@/componentes/por-visita";
import { leerFactura } from "@/servidor/comprobantes/factura";
import { esId } from "@/servidor/formulario";
import { clienteConSesion } from "@/servidor/supabase/cliente";

import { FocoAlEmitir } from "../emision";
import estilos from "../facturas.module.css";
import { Emitida } from "./emitida";
import { Revision } from "./revision";

export const metadata: Metadata = { title: "Factura · Facturación CR" };

export default function PaginaFactura({ params }: PageProps<"/facturas/[id]">) {
  return (
    <Pagina>
      <Suspense
        fallback={<p className={estilos.texto}>Cargando la factura…</p>}
      >
        <FacturaGuardada params={params} />
      </Suspense>
    </Pagina>
  );
}

/**
 * Un borrador se muestra como vista previa, que es desde donde se emite; una factura
 * emitida, con su clave y su archivo. Lee la base en cada solicitud; por eso va dentro de
 * <Suspense>.
 */
async function FacturaGuardada({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase } = await clienteConSesion();
  const lectura = esId(id) ? await leerFactura(supabase, id) : null;
  if (lectura?.ok === false) {
    return (
      <SinFactura>
        No se pudo cargar la factura. Recargue la página en un momento.
      </SinFactura>
    );
  }
  // Las políticas RLS esconden las facturas de otro emisor: para quien pregunta, no existen.
  const factura = lectura?.factura;
  if (!factura) {
    return (
      <SinFactura>
        Esa factura no existe. Vuelva a la lista de facturas.
      </SinFactura>
    );
  }

  return (
    <PorVisita>
      <FocoAlEmitir emitida={factura.estado !== "borrador"}>
        {factura.estado === "borrador" ? (
          <Revision supabase={supabase} borrador={factura} />
        ) : (
          <Emitida supabase={supabase} factura={factura} />
        )}
      </FocoAlEmitir>
    </PorVisita>
  );
}

function SinFactura({ children }: { children: string }) {
  return (
    <>
      <Cabeza
        titulo="Factura"
        volver={{ href: "/facturas", texto: "Volver a facturas" }}
      />
      <Aviso>{children}</Aviso>
    </>
  );
}
