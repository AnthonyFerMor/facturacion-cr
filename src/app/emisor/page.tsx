import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Aviso } from "@/componentes/aviso";
import { Pagina } from "@/componentes/pagina";
import { PorVisita } from "@/componentes/por-visita";
import { EMISOR_NUEVO, type ValoresDelEmisor } from "@/servidor/emisor/esquema";
import { codigoDeLectura, registrarError } from "@/servidor/registro";
import { crearClienteSupabase } from "@/servidor/supabase/cliente";

import estilos from "./emisor.module.css";
import { FormularioEmisor } from "./formulario";

export const metadata: Metadata = { title: "Emisor · Facturación CR" };

const COLUMNAS =
  "tipo_identificacion, numero_identificacion, nombre, correo, codigo_postal, otras_senas, actividad_economica, sucursal, terminal, ambiente";

export default function PaginaEmisor() {
  return (
    <Pagina
      titulo="Emisor"
      descripcion="Estos datos salen en cada factura que emita"
    >
      <Suspense fallback={<p className={estilos.texto}>Cargando el emisor…</p>}>
        <EmisorGuardado />
      </Suspense>
    </Pagina>
  );
}

// Lee el emisor en cada solicitud; por eso va dentro de <Suspense>.
async function EmisorGuardado() {
  const supabase = await crearClienteSupabase();
  const { data: sesion } = await supabase.auth.getClaims();
  if (!sesion) {
    redirect("/entrar");
  }

  // Las políticas RLS dejan ver solo el emisor propio: no hace falta filtrar.
  const {
    data: emisor,
    error,
    status,
  } = await supabase.from("emisores").select(COLUMNAS).maybeSingle();
  if (error) {
    registrarError("No se pudo leer el emisor", {
      codigo: codigoDeLectura(error, status),
    });
    return (
      <Aviso>
        No se pudo cargar el emisor. Recargue la página en un momento.
      </Aviso>
    );
  }

  // Quien todavía no tiene emisor empieza con el correo con el que entró.
  const inicial: ValoresDelEmisor = emisor
    ? {
        ...emisor,
        // Vacías en un emisor de antes de que la app pidiera la dirección.
        codigo_postal: emisor.codigo_postal ?? "",
        otras_senas: emisor.otras_senas ?? "",
      }
    : { ...EMISOR_NUEVO, correo: sesion.claims.email ?? "" };
  return (
    <PorVisita>
      <FormularioEmisor inicial={inicial} />
    </PorVisita>
  );
}
